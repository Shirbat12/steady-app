/**
 * Owner console (desktop-friendly, owner only).
 * TODO(claude-code, phase 7):
 *  - coach_changes list: time, tool, why, science, before/after diff, Undo (restore `before`, set undone_at)
 *  - open concerns + health flags: review, clear
 *  - coach_state: Pause / Resume (only the owner can resume after a red flag)
 *  - protect this route: owner role only
 */
export default function ConsolePage() {
  return (
    <main style={{ maxWidth: 960 }}>
      <h1>Coach console</h1>
      <p className="muted">Every change Coach makes appears here with its reason. Undo restores the previous state.</p>
      <section className="card">Change log goes here.</section>
      <section className="card">Open concerns and health flags go here.</section>
    </main>
  );
}
