import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { UNLOCK_COOKIE, verifyUnlock } from './unlock-cookie';

/**
 * Server-only data access. The service-role key never reaches the browser: this module is only
 * imported by server components and server actions. Every call checks the unlock cookie again
 * (the middleware checks it too), and every query is filtered by the owner's id.
 */

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (root .env)`);
  return v;
}

export const athleteId = () => env('STEADY_ATHLETE_ID');

let client: SupabaseClient | null = null;

export async function isUnlocked(): Promise<boolean> {
  return verifyUnlock((await cookies()).get(UNLOCK_COOKIE)?.value);
}

/** The database, after checking this request comes from an unlocked device. */
export async function db(): Promise<SupabaseClient> {
  if (!(await isUnlocked())) redirect('/unlock');
  client ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  return client;
}

export function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

/** Dates are the owner's calendar dates (default Israel time). */
const TZ = process.env.STEADY_TIMEZONE || 'Asia/Jerusalem';

export function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function hourNow(): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
}

export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
