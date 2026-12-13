/**
 * The "unlocked" cookie: proof that this device entered the passcode. Value: v1.<issued ms>.<HMAC>.
 * Uses Web Crypto so it works in middleware and server code alike. Fails closed: with no secret
 * configured, nothing verifies.
 */

export const UNLOCK_COOKIE = 'steady_unlocked';
/** Browsers cap cookie lifetime at about 400 days; the device stays unlocked that long. */
export const UNLOCK_MAX_AGE_S = 400 * 24 * 60 * 60;

const enc = new TextEncoder();

function secret(): string | null {
  const s = process.env.STEADY_COOKIE_SECRET;
  return s && s.length >= 32 && !s.startsWith('change-me') ? s : null;
}

async function hmacKey(s: string) {
  return crypto.subtle.importKey('raw', enc.encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const toB64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export async function signUnlock(now = Date.now()): Promise<string> {
  const s = secret();
  if (!s) throw new Error('STEADY_COOKIE_SECRET is missing or too short (32+ characters).');
  const payload = `v1.${now}`;
  return `${payload}.${toB64url(await crypto.subtle.sign('HMAC', await hmacKey(s), enc.encode(payload)))}`;
}

export async function verifyUnlock(value: string | undefined): Promise<boolean> {
  const s = secret();
  if (!s || !value) return false;
  const m = /^(v1\.(\d{13}))\.([A-Za-z0-9_-]+)$/.exec(value);
  if (!m) return false;
  if (Date.now() - Number(m[2]) > UNLOCK_MAX_AGE_S * 1000) return false;
  const sig = fromB64url(m[3]!);
  if (!sig) return false;
  // crypto.subtle.verify compares in constant time.
  return crypto.subtle.verify('HMAC', await hmacKey(s), sig, enc.encode(m[1]!));
}
