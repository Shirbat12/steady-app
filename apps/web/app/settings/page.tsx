/**
 * Settings: every onboarding answer is editable here (decision in BRIEF section 2).
 * TODO(claude-code, phase 3): load/save `settings` and `profiles` via Supabase (RLS), validate, and
 * add injuries (body map), health screen re-check, Garmin connection status, push subscription toggle.
 */
export default function SettingsPage() {
  return (
    <main>
      <h1>Settings</h1>

      <section className="card" aria-label="Training" style={{ display: 'grid', gap: 12 }}>
        <strong>Training</strong>
        <label>Goal
          <select defaultValue="strength">
            <option value="strength">Get stronger</option>
            <option value="fat_loss">Lose fat, feel fitter</option>
            <option value="muscle_gain">Build muscle</option>
            <option value="pain_free">Move without pain</option>
            <option value="habit">Build a habit</option>
            <option value="performance">Sport performance</option>
          </select>
        </label>
        <label>Days per week <input type="number" min={1} max={7} defaultValue={3} /></label>
        <label>Minutes per session <input type="number" min={10} max={120} step={5} defaultValue={40} /></label>
        <label>Usual training time
          <select defaultValue="varies">
            <option value="morning">Morning</option>
            <option value="midday">Midday</option>
            <option value="evening">Evening</option>
            <option value="varies">It varies</option>
          </select>
        </label>
        <label>Where you train
          <select defaultValue="gym">
            <option value="gym">Gym</option>
            <option value="home">Home</option>
            <option value="bodyweight">Bodyweight only</option>
          </select>
        </label>
      </section>

      <section className="card" aria-label="Nutrition" style={{ display: 'grid', gap: 12 }}>
        <strong>Nutrition</strong>
        <label>Meals per day <input type="number" min={2} max={6} defaultValue={3} /></label>
        <label>Usual meal times (comma separated) <input type="text" defaultValue="08:00, 13:00, 19:00" /></label>
        <label>Dietary tags <input type="text" placeholder="e.g. vegetarian, kosher, nut allergy" /></label>
      </section>

      <section className="card" aria-label="Body" style={{ display: 'grid', gap: 12 }}>
        <strong>Body</strong>
        <label>Height (cm) <input type="number" inputMode="decimal" /></label>
        <label>Weight (kg) <input type="number" inputMode="decimal" /></label>
        <label>Birth date <input type="date" /></label>
        <label>Daily activity outside training
          <select defaultValue="moderate">
            <option value="sedentary">Mostly sitting</option>
            <option value="light">Lightly active</option>
            <option value="moderate">Moderately active</option>
            <option value="very_active">Very active</option>
          </select>
        </label>
      </section>

      <section className="card" aria-label="Coach and reminders" style={{ display: 'grid', gap: 12 }}>
        <strong>Coach and reminders</strong>
        <label>Reminder times <input type="text" placeholder="e.g. 07:30" /></label>
        <label>Quiet hours <input type="text" placeholder="e.g. 22:00-07:00" /></label>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Coach: calm and encouraging, firm on missed sessions, explains the science behind every change.
        </p>
      </section>

      <button className="btn-primary" type="button">Save</button>
    </main>
  );
}
