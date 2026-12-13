/**
 * Make the passcode hash for the root .env:  pnpm --filter @steady/web passcode <your passcode>
 * Prints one line to paste into .env. The passcode itself is not stored anywhere.
 * Same format as lib/passcode.ts: scrypt:<salt>:<hash> (base64url).
 */
import { randomBytes, scryptSync } from 'node:crypto';

const passcode = process.argv[2];
if (!passcode || passcode.length < 6) {
  console.error('Usage: pnpm --filter @steady/web passcode <passcode of 6+ characters>');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(passcode, salt, 32);
console.log(`STEADY_PASSCODE_HASH=scrypt:${salt.toString('base64url')}:${hash.toString('base64url')}`);
