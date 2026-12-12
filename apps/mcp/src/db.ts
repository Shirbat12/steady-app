import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

/**
 * Service-role client: bypasses RLS. Every query in this server MUST filter by
 * athlete_id (see `athleteId`). Never expose this key to the browser.
 *
 * TODO(claude-code): generate typed definitions with
 *   pnpm dlx supabase gen types typescript --project-id <id> > src/database.types.ts
 * and use createClient<Database>().
 */
export const db: SupabaseClient = createClient(env.supabaseUrl, env.serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const athleteId = env.athleteId;

/** Throw on Supabase errors so tool handlers can report them uniformly. */
export function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
};
