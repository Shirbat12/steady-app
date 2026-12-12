/**
 * In-session logger. See "4 · In-session logger" in the design canvas.
 * TODO(claude-code, phase 3):
 *  - current exercise: looping demo, 3 cues, set table (target / last / done), pre-filled values shown unconfirmed
 *  - big "Done set N" button in the thumb zone; auto rest timer (deadline-based, survives backgrounding) with ±15 s / skip
 *  - effort tap (easy / good / hard), pain flag -> swap + note
 *  - save every set locally first (IndexedDB) with client_id, sync when online; never lose a workout
 *  - mini-bar if the user leaves; finish -> summary with partial-save option
 */
export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main>
      <h1>Session</h1>
      <p className="muted">Logger for session {id} goes here.</p>
    </main>
  );
}
