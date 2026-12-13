import Link from 'next/link';
import { ImportClient } from './ImportClient';

export default function ImportPage() {
  return (
    <main>
      <Link href="/plan" className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Plan</Link>
      <h1>Import from Instinct</h1>
      <p className="muted" style={{ margin: 0, fontSize: 15 }}>
        Pick the file Instinct made. You&apos;ll see what is new or changing before anything is saved.
      </p>
      <ImportClient />
    </main>
  );
}
