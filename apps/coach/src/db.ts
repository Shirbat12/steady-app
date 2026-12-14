import { createClient } from '@supabase/supabase-js';

/**
 * Database access for the coach tools. Runs only on the owner's machine (stdio), with the service
 * role key from the root .env, and every query is scoped to the one athlete.
 */
function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is missing from the root .env`);
  return v;
}

export const athleteId = need('STEADY_ATHLETE_ID');
export const db = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TZ = process.env.STEADY_TIMEZONE || 'Asia/Jerusalem';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

export function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}
