'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { checkPasscode } from '@/lib/passcode';
import { signUnlock, UNLOCK_COOKIE, UNLOCK_MAX_AGE_S } from '@/lib/unlock-cookie';

// Slow down guessing: after 5 wrong tries, wait 60 s (per server process; fine for one user).
let failures = 0;
let lockedUntil = 0;

export async function unlock(_prev: string | null, form: FormData): Promise<string | null> {
  if (Date.now() < lockedUntil) return 'Too many tries. Wait a minute and try again.';
  const passcode = String(form.get('passcode') ?? '');
  const ok = passcode.length > 0 && (await checkPasscode(passcode, process.env.STEADY_PASSCODE_HASH));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 400));
    failures++;
    if (failures >= 5) {
      lockedUntil = Date.now() + 60_000;
      failures = 0;
    }
    return process.env.STEADY_PASSCODE_HASH ? 'That passcode is not right.' : 'No passcode is set up yet (STEADY_PASSCODE_HASH in .env).';
  }
  failures = 0;
  // Secure (https-only) when the app is reached over https, e.g. when hosted; plain on the home network.
  const h = await headers();
  const https = (h.get('origin') ?? '').startsWith('https://') || h.get('x-forwarded-proto') === 'https';
  (await cookies()).set(UNLOCK_COOKIE, await signUnlock(), {
    httpOnly: true,
    secure: https,
    sameSite: 'lax',
    path: '/',
    maxAge: UNLOCK_MAX_AGE_S,
  });
  redirect('/');
}
