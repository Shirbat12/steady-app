import Link from 'next/link';
import { ImportClient } from '../../import/ImportClient';
import { previewProposal } from '../../import/actions';

export const dynamic = 'force-dynamic';

/** Review a week Claude proposed: same preview, checks and review flags as an imported file. */
export default async function ReviewProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const preview = /^[0-9a-f-]{36}$/.test(id) ? await previewProposal(id) : null;
  return (
    <main>
      <Link href="/plan" className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Plan</Link>
      <h1>Claude&apos;s proposed week</h1>
      {preview ? (
        <>
          <p className="muted" style={{ margin: 0, fontSize: 15 }}>Here is what would be new or change. Your logged workouts and your own edits are kept. Nothing changes until you confirm.</p>
          <ImportClient initial={preview} />
        </>
      ) : (
        <p className="muted">This proposal was already confirmed or cancelled.</p>
      )}
    </main>
  );
}
