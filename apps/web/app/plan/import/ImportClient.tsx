'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { PreviewItem } from '@steady/core';
import { confirmImport, discardImport, previewImport, type ConfirmResult, type PreviewResult } from './actions';
import { fmtDay, sessionLine, TYPE_COLOR, TYPE_LABEL } from '@/lib/format';

const KIND_LABEL = { added: 'New', changed: 'Changed', removed: 'Removed', unchanged: 'Same' } as const;
const KIND_COLOR = { added: 'var(--success)', changed: 'var(--caution)', removed: '#ff6b6b', unchanged: 'var(--text-2)' } as const;

const fmtValue = (v: unknown) => (v === null || v === undefined ? '—' : Array.isArray(v) ? `${v.length} exercises` : String(v));

function protectionText(i: PreviewItem): string | null {
  if (i.protection === 'logged') return 'Already logged: kept as it is.';
  if (i.protection === 'manual_edit') return i.current?.manual ? 'You added this in Steady: kept.' : 'You edited this in Steady: your version is kept.';
  if (i.protection === 'past') return 'This day is in the past: kept as it is.';
  return null;
}

function Item({ i, chosen, toggle }: { i: PreviewItem; chosen: boolean; toggle: () => void }) {
  const s = (i.incoming ?? i.current)!;
  const protectedText = protectionText(i);
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: i.kind === 'unchanged' ? 0.6 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: KIND_COLOR[i.kind] }}>{KIND_LABEL[i.kind].toUpperCase()}</span>
        <span className="muted" style={{ fontSize: 13 }}>{fmtDay(s.date)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: TYPE_COLOR[s.type] }} />
        <strong dir="auto">{s.title}</strong>
        <span className="muted" style={{ fontSize: 13 }}>{TYPE_LABEL[s.type]}</span>
      </div>
      <span className="muted" style={{ fontSize: 14 }}>{sessionLine(s)}</span>
      {i.changes.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
          {i.changes.map((c) => (
            <li key={c.field}>
              <span className="muted">{c.field.replace('run.', '')}:</span> {fmtValue(c.from)} → <strong>{fmtValue(c.to)}</strong>
            </li>
          ))}
        </ul>
      )}
      {protectedText && <span style={{ fontSize: 14, color: 'var(--caution)' }}>{protectedText}</span>}
      {i.protection && i.overridable && (
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 10, color: 'var(--text)', minHeight: 44 }}>
          <input type="checkbox" checked={chosen} onChange={toggle} style={{ width: 22, minHeight: 22 }} />
          Use the new version
        </label>
      )}
    </div>
  );
}

export function ImportClient({ initial }: { initial?: PreviewResult } = {}) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(initial ?? null);
  const [done, setDone] = useState<ConfirmResult | null>(null);
  const [overrides, setOverrides] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();

  const reset = () => {
    setPreview(null);
    setDone(null);
    setOverrides(new Set());
  };

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) setText(await f.text());
    reset();
  }

  if (done?.ok) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong>Imported.</strong>
        <span className="muted">
          {done.inserted} new, {done.updated} changed, {done.removed} removed, {done.kept} kept as they were
          {done.notesAdded ? `, ${done.notesAdded} Coach Note${done.notesAdded > 1 ? 's' : ''}` : ''}.
        </span>
        <Link className="btn-primary" href="/plan">See the plan</Link>
      </div>
    );
  }

  if (!preview || !preview.ok) {
    return (
      <>
        <label>
          Instinct file (.json)
          <input type="file" accept=".json,application/json" onChange={onFile} style={{ paddingTop: 10 }} />
        </label>
        <label>
          …or paste it here
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); reset(); }}
            rows={6}
            spellCheck={false}
            style={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--raised)', color: 'var(--text)', padding: 12, fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
          />
        </label>
        {preview && !preview.ok && (
          <div className="card" role="alert" style={{ border: '1px solid #ff6b6b' }}>
            <strong>The file was not imported. Fix these and try again:</strong>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 14 }}>
              {preview.errors.map((e, n) => (
                <li key={n}><code>{e.path}</code> {e.message}</li>
              ))}
            </ul>
          </div>
        )}
        <button className="btn-primary" disabled={!text.trim() || pending} onClick={() => start(async () => setPreview(await previewImport(text)))}>
          {pending ? 'Checking…' : 'Preview'}
        </button>
      </>
    );
  }

  const p = preview;
  const changes = p.week?.items.filter((i) => i.kind !== 'unchanged') ?? [];
  const willApply = changes.filter((i) => i.applyByDefault || (i.overridable && overrides.has(i.key))).length + p.notes.new.length;

  return (
    <>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <strong>From {p.source}</strong>
        <span className="muted" style={{ fontSize: 14 }}>Made {new Date(p.generatedAt).toLocaleString('en-GB')}</span>
        {p.week && (
          <span style={{ fontSize: 14 }}>
            Week of {fmtDay(p.week.weekStart, { day: 'numeric', month: 'long' })}: {p.week.counts.added} new, {p.week.counts.changed} changed, {p.week.counts.removed} removed, {p.week.counts.unchanged} the same
          </span>
        )}
        {p.summary && <span dir="auto" className="muted" style={{ fontSize: 14 }}>{p.summary}</span>}
        {p.notes.new.length + p.notes.alreadyImported.length > 0 && (
          <span style={{ fontSize: 14 }}>
            Coach Notes: {p.notes.new.length} new{p.notes.alreadyImported.length ? `, ${p.notes.alreadyImported.length} already imported` : ''}
          </span>
        )}
      </div>

      {[...(p.week?.notices ?? []), ...p.warnings].length > 0 && (
        <div className="card" style={{ border: '1px solid var(--caution)' }}>
          <strong style={{ color: 'var(--caution)' }}>Check the file</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 14 }}>
            {(p.week?.notices ?? []).map((n) => <li key={n.code}>{n.message}</li>)}
            {p.warnings.map((w, n) => <li key={`w${n}`}>{w.message}</li>)}
          </ul>
        </div>
      )}

      {(p.week?.flags.length ?? 0) > 0 && (
        <div className="card" style={{ border: '1px solid var(--caution)' }}>
          <strong style={{ color: 'var(--caution)' }}>Big jumps: worth a second look</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 14 }}>
            {p.week!.flags.map((f, n) => <li key={n}>{f.message}</li>)}
          </ul>
          <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>Nothing is changed automatically. Confirm as is, or ask for a new version.</p>
        </div>
      )}

      {p.week?.items.map((i) => (
        <Item
          key={i.key}
          i={i}
          chosen={overrides.has(i.key)}
          toggle={() => setOverrides((o) => { const n = new Set(o); n.has(i.key) ? n.delete(i.key) : n.add(i.key); return n; })}
        />
      ))}

      {p.notes.new.map((n) => (
        <div key={n.id} className="coach-card">
          <span style={{ fontSize: 13, color: 'var(--coach)' }}>NEW COACH NOTE · {fmtDay(n.about.date)}</span>
          <p dir="auto" lang={n.language} style={{ margin: '6px 0 0' }}>{n.feedback}</p>
          {n.suggestion && <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Includes a suggestion. It will not change your plan.</p>}
        </div>
      ))}

      {done && !done.ok && <p role="alert" style={{ color: 'var(--caution)' }}>{done.message}</p>}

      <button
        className="btn-primary"
        disabled={pending || willApply === 0}
        onClick={() => start(async () => setDone(await confirmImport(p.importId, [...overrides])))}
      >
        {pending ? 'Applying…' : willApply === 0 ? 'Nothing to apply' : `Apply ${willApply} change${willApply > 1 ? 's' : ''}`}
      </button>
      <button
        onClick={() => start(async () => { await discardImport(p.importId); reset(); })}
        style={{ minHeight: 48, background: 'transparent', color: 'var(--text-2)', border: '1px solid var(--border)', borderRadius: 14, fontSize: 16 }}
      >
        Cancel
      </button>
    </>
  );
}
