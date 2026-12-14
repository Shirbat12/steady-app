'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import {
  parseImportFile,
  previewNotes,
  previewWeek,
  resolveWeekImport,
  type FileProblem,
  type ImportFile,
  type ImportNote,
  type WeekPreview,
} from '@steady/core';
import { loadWeek, ownerPlanLimits, reviewHistory, toCurrent } from '@/lib/data';
import { athleteId, db, must, today } from '@/lib/server';

const MAX_FILE_BYTES = 200_000;

export type PreviewResult =
  | { ok: false; errors: FileProblem[] }
  | {
      ok: true;
      importId: string;
      source: string;
      generatedAt: string;
      week: WeekPreview | null;
      summary: string | null;
      notes: { new: ImportNote[]; alreadyImported: ImportNote[] };
      warnings: FileProblem[];
    };

/** Everything the owner saw in a preview: if it differs at confirm time, the confirm is refused. */
function signature(week: WeekPreview | null, newNotes: ImportNote[]): string {
  return JSON.stringify({
    items: week?.items.map((i) => [i.key, i.kind, i.protection, i.changes.map((c) => [c.field, c.from, c.to])]) ?? null,
    notes: newNotes.map((n) => n.id),
  });
}

async function compute(file: ImportFile, fileHash: string) {
  const d = await db();
  let week: WeekPreview | null = null;
  if (file.week) {
    const current = await loadWeek(file.week.start);
    const last = must(
      await d.from('plan_imports').select('file_hash, generated_at').eq('athlete_id', athleteId()).eq('week_start', file.week.start)
        .eq('status', 'applied').order('applied_at', { ascending: false }).limit(1).maybeSingle(),
      'last import',
    );
    week = previewWeek(file.week, {
      today: today(),
      current: current.sessions.map(toCurrent),
      fileHash,
      generatedAt: file.generatedAt,
      lastApplied: last ? { fileHash: last.file_hash, generatedAt: last.generated_at } : null,
      history: await reviewHistory(file.week.start),
      limits: await ownerPlanLimits(),
    });
  }
  let notes = { new: [] as ImportNote[], alreadyImported: [] as ImportNote[] };
  if (file.notes.length) {
    const existing = must(
      await d.from('coach_notes').select('external_id').eq('athlete_id', athleteId()).in('external_id', file.notes.map((n) => n.id)),
      'existing notes',
    ) as { external_id: string }[];
    notes = previewNotes(file.notes, existing.map((e) => e.external_id));
  }
  return { week, notes };
}

export async function previewImport(text: string): Promise<PreviewResult> {
  if (new TextEncoder().encode(text).length > MAX_FILE_BYTES) {
    return { ok: false, errors: [{ path: '(file)', message: `is too big (max ${MAX_FILE_BYTES / 1000} KB)` }] };
  }
  const parsed = parseImportFile(text);
  if (!parsed.ok) return parsed;
  const file = parsed.file;
  const fileHash = createHash('sha256').update(text).digest('hex');
  const { week, notes } = await compute(file, fileHash);

  const d = await db();
  const row = must(
    await d.from('plan_imports').insert({
      athlete_id: athleteId(),
      file_hash: fileHash,
      source: file.source,
      generated_at: file.generatedAt,
      week_start: file.week?.start ?? null,
      raw: JSON.parse(text),
      preview: { signature: signature(week, notes.new) },
    }).select('id').single(),
    'save preview',
  );
  return {
    ok: true,
    importId: row!.id,
    source: file.source,
    generatedAt: file.generatedAt,
    week,
    summary: file.week?.summary ?? null,
    notes,
    warnings: parsed.warnings,
  };
}

export type ConfirmResult = { ok: true; inserted: number; updated: number; removed: number; kept: number; notesAdded: number } | { ok: false; message: string };

export async function confirmImport(importId: string, overrides: string[]): Promise<ConfirmResult> {
  const d = await db();
  const row = must(
    await d.from('plan_imports').select('raw, file_hash, preview, status').eq('id', importId).eq('athlete_id', athleteId()).maybeSingle(),
    'import',
  );
  if (!row || row.status !== 'previewed') return { ok: false, message: 'This import was already applied or cancelled.' };

  const parsed = parseImportFile(row.raw);
  if (!parsed.ok) return { ok: false, message: 'The stored file no longer passes the checks.' };
  const { week, notes } = await compute(parsed.file, row.file_hash);
  if (signature(week, notes.new) !== row.preview?.signature) {
    return { ok: false, message: 'Your plan changed since this preview (something was logged or edited). Nothing was applied: preview the file again.' };
  }

  const resolution = week ? resolveWeekImport(week, new Set(overrides)) : null;
  const order = new Map(parsed.file.week?.sessions.map((s, i) => [s.id, i]) ?? []);
  const withPos = <T extends { id: string }>(s: T) => ({ ...s, position: order.get(s.id) ?? 0 });
  const result = {
    inserted: resolution?.insert.length ?? 0,
    updated: resolution?.update.length ?? 0,
    removed: resolution?.remove.length ?? 0,
    kept: resolution?.kept.length ?? 0,
  };

  const applied = await d.rpc('steady_apply_import', {
    p_athlete: athleteId(),
    p_import: importId,
    p_week: week && resolution
      ? {
          start: week.weekStart,
          summary: parsed.file.week?.summary ?? null,
          insert: resolution.insert.map(withPos),
          update: resolution.update.map((u) => ({ dbId: u.dbId, session: withPos(u.session) })),
          remove: resolution.remove,
          link: resolution.link,
        }
      : null,
    p_notes: notes.new,
    p_result: { ...result, kept_keys: resolution?.kept ?? [], overrides },
  });
  if (applied.error) return { ok: false, message: `Nothing was applied: ${applied.error.message}` };

  revalidatePath('/', 'layout');
  return { ok: true, ...result, notesAdded: Number((applied.data as any)?.notes_added ?? 0) };
}

export async function discardImport(importId: string): Promise<void> {
  const d = await db();
  await d.from('plan_imports').update({ status: 'discarded' }).eq('id', importId).eq('athlete_id', athleteId()).eq('status', 'previewed');
}

/** A week Claude proposed (coach tools): the same preview as a file, shown for review. */
export async function previewProposal(importId: string): Promise<PreviewResult | null> {
  const d = await db();
  const row = must(
    await d.from('plan_imports').select('id, raw, file_hash').eq('id', importId).eq('athlete_id', athleteId())
      .eq('proposal', true).eq('status', 'previewed').maybeSingle(),
    'proposal',
  ) as any;
  if (!row) return null;
  const parsed = parseImportFile(row.raw);
  if (!parsed.ok) return parsed;
  const { week, notes } = await compute(parsed.file, row.file_hash);
  must(await d.from('plan_imports').update({ preview: { signature: signature(week, notes.new) } }).eq('id', row.id).eq('athlete_id', athleteId()), 'save preview');
  return {
    ok: true,
    importId: row.id,
    source: parsed.file.source,
    generatedAt: parsed.file.generatedAt,
    week,
    summary: parsed.file.week?.summary ?? null,
    notes,
    warnings: parsed.warnings,
  };
}
