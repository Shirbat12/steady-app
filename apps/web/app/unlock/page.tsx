'use client';

import { useActionState } from 'react';
import { unlock } from './actions';

export default function UnlockPage() {
  const [error, action, pending] = useActionState(unlock, null);
  return (
    <main style={{ minHeight: '80vh', justifyContent: 'center' }}>
      <h1>Steady</h1>
      <p className="muted" style={{ margin: 0 }}>Enter your passcode once. This device will remember it.</p>
      <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
        <label>
          Passcode
          <input name="passcode" type="password" autoComplete="current-password" autoFocus required />
        </label>
        {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
        <button className="btn-primary" type="submit" disabled={pending}>{pending ? 'Checking…' : 'Unlock'}</button>
      </form>
    </main>
  );
}
