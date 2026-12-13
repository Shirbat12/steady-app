import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

/** Hash format: scrypt:<salt base64url>:<hash base64url> (no "$", so .env loaders leave it alone). */
export async function hashPasscode(passcode: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(passcode, salt, 32);
  return `scrypt:${salt.toString('base64url')}:${hash.toString('base64url')}`;
}

export async function checkPasscode(passcode: string, stored: string | undefined): Promise<boolean> {
  const m = /^scrypt:([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)$/.exec(stored ?? '');
  if (!m) return false;
  const expected = Buffer.from(m[2]!, 'base64url');
  const actual = await scrypt(passcode, Buffer.from(m[1]!, 'base64url'), expected.length);
  return timingSafeEqual(actual, expected);
}
