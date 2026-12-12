/**
 * Onboarding. See "1 · Onboarding" in the design canvas and BRIEF section 7.
 * TODO(claude-code, phase 3): one question per screen with large cards and a progress bar:
 * goal, experience, location/equipment, days + minutes, injuries, PAR-Q health screen (any "yes" creates a
 * health_flags row and pauses plan creation), body stats, activity, dietary tags, relationship with food
 * (sets nutrition_at_risk), sleep/stress, preferences, reminders, Garmin connect.
 * Save each answer to intake_answers and mirror it into profiles/settings. End inside the first workout.
 */
export default function OnboardingPage() {
  return (
    <main>
      <p className="muted" style={{ margin: 0 }}>1 of 6</p>
      <h1>What brings you here?</h1>
      <p className="muted">Pick your main goal. Coach will build your first session around it.</p>
    </main>
  );
}
