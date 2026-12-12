/**
 * Coach chat. See "7 · Coach" in the design canvas.
 * TODO(claude-code, phase 3/5): realtime messages (Supabase Realtime), pinned weekly check-in form,
 * text input + voice note + form-check video upload (Supabase Storage), push subscription prompt
 * (iOS: only after the app is on the Home Screen, and only from a user tap).
 * Athlete messages are scanned by @steady/core detectRedFlags before sending; a match shows the
 * fixed safe reply locally and creates a concern.
 */
export default function CoachPage() {
  return (
    <main>
      <h1>Coach</h1>
      <p className="muted">Usually replies after each workout and every Sunday.</p>
    </main>
  );
}
