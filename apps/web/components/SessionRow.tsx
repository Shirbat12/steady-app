import Link from 'next/link';
import type { SessionView } from '@/lib/data';
import { sessionLine, STATUS_LABEL, TYPE_COLOR, TYPE_LABEL } from '@/lib/format';

/** One session in a list: type colour, title, one-line details, done state. */
export function SessionRow({ s }: { s: SessionView }) {
  const done = s.status === 'done' || s.status === 'partial';
  return (
    <Link
      href={`/session/${s.id}`}
      className="card"
      style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', color: 'inherit', minHeight: 64, borderLeft: `4px solid ${TYPE_COLOR[s.type]}` }}
    >
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span className="muted" style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.04em' }}>{TYPE_LABEL[s.type].toUpperCase()}</span>
        <strong dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</strong>
        <span className="muted" style={{ fontSize: 14 }}>{sessionLine(s)}</span>
      </div>
      {s.status !== 'planned' && (
        <span style={{ fontSize: 13, fontWeight: 600, color: done ? 'var(--success)' : 'var(--text-2)' }}>
          {done ? '✓ ' : ''}{STATUS_LABEL[s.status]}
        </span>
      )}
      {s.editedAt && s.status === 'planned' && <span className="muted" style={{ fontSize: 12 }}>edited</span>}
    </Link>
  );
}
