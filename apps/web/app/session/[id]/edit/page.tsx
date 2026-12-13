import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadSession } from '@/lib/data';
import { EditForm } from './EditForm';

export const dynamic = 'force-dynamic';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await loadSession(id);
  if (!s) notFound();
  return (
    <main>
      <Link href={`/session/${s.id}`} className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Back</Link>
      <h1>Edit session</h1>
      <EditForm s={s} />
    </main>
  );
}
