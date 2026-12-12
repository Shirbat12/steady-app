import { splitIntoMeals } from '@steady/core';

/**
 * Nutrition: per-meal targets + meal logging. NO meal ideas, recipes or meal plans.
 * TODO(claude-code, phase 4):
 *  - read active nutrition_targets + settings.meals_per_day / meal_hours
 *  - on training days, derive postWorkoutSlot from the planned or logged session time (postWorkoutSlotForTime)
 *  - meal cards: target vs logged (rings), neutral wording, no red "over" warnings
 *  - log methods, fastest first: repeat recent/favorite, quick macros, barcode (Open Food Facts), search (USDA FDC)
 *  - hide all numbers when profiles.nutrition_at_risk is true
 */
export default function NutritionPage() {
  // Placeholder values until data is wired (matches the worked example in the brief).
  const meals = splitIntoMeals({ kcal: 2340, proteinG: 148, carbsG: 280, fatG: 70 }, { mealsPerDay: 3, dayType: 'rest' });
  return (
    <main>
      <h1>Nutrition</h1>
      {meals.map((m) => (
        <section key={m.slot} className="card" aria-label={m.label}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{m.label}</strong>
            <span className="muted">{m.kcal} kcal</span>
          </div>
          <p className="muted" style={{ margin: '6px 0 12px' }}>
            Protein {m.proteinG} g · Carbs {m.carbsG} g · Fat {m.fatG} g
          </p>
          <button className="btn-primary" type="button">Log {m.label.toLowerCase()}</button>
        </section>
      ))}
    </main>
  );
}
