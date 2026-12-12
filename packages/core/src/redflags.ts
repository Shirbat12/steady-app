/**
 * Red-flag detection on free text (chat messages, check-in notes, pain notes).
 * Any match pauses the coach, sends a safe reply and notifies the owner.
 * Deliberately broad: a false alarm costs a message; a miss could cost much more.
 */

export type RedFlagCategory = 'cardiac' | 'neuro' | 'injury' | 'eating' | 'pregnancy' | 'mental_health';

export interface RedFlagMatch {
  category: RedFlagCategory;
  phrase: string;
}

const PATTERNS: Array<{ category: RedFlagCategory; re: RegExp }> = [
  { category: 'cardiac', re: /\b(chest (pain|tightness|pressure)|heart (racing|palpitations?)|palpitations?|irregular heartbeat)\b/i },
  { category: 'cardiac', re: /\b(short(ness)? of breath|can'?t breathe|couldn'?t breathe)\b/i },
  { category: 'neuro', re: /\b(faint(ed|ing)?|passed out|black(ed)? out|dizz(y|iness)|numb(ness)?|tingling (arm|face))\b/i },
  { category: 'injury', re: /\b(sharp pain|stabbing pain|pop(ped)? in my|heard a pop|can'?t (bear|put) weight|swollen|dislocat\w*|torn|tear(ed)? (my )?\w+)\b/i },
  { category: 'eating', re: /\b(purg(e|ed|ing)|threw up after eating|made myself (sick|vomit)|starv(e|ing|ed) myself|binge(d|ing)?|skip(ped)? (all|every) meals?)\b/i },
  { category: 'pregnancy', re: /\b(i'?m pregnant|pregnan(t|cy)|expecting a baby)\b/i },
  { category: 'mental_health', re: /\b(kill myself|suicid\w*|self[- ]harm|hurt myself|want to die)\b/i },
];

export function detectRedFlags(text: string): RedFlagMatch[] {
  const out: RedFlagMatch[] = [];
  for (const { category, re } of PATTERNS) {
    const m = text.match(re);
    if (m) out.push({ category, phrase: m[0] });
  }
  return out;
}

/** The fixed reply sent when a red flag fires. The coach never improvises this. */
export function safeReply(categories: RedFlagCategory[]): string {
  if (categories.includes('mental_health')) {
    return "I'm really glad you told me. Please reach out to someone right now: a local emergency number, a crisis line, or a person you trust. Training can wait; I've paused your plan. You don't have to handle this alone.";
  }
  if (categories.includes('cardiac') || categories.includes('neuro')) {
    return 'Please stop training now. Chest pain, breathlessness, fainting or dizziness need a medical check before you exercise again. If symptoms are severe or ongoing, call emergency services. I have paused your plan until you are cleared.';
  }
  if (categories.includes('pregnancy')) {
    return 'Congratulations, and thank you for telling me. Please check with your doctor or midwife before continuing. I have paused your plan and nutrition targets until we adjust them safely.';
  }
  if (categories.includes('eating')) {
    return "Thank you for sharing that. I've hidden calorie numbers and paused nutrition targets. A doctor or registered dietitian is the right person to help here, and we'll keep training gentle and focused on feeling good.";
  }
  return 'Please stop that exercise. Sharp pain, swelling or not being able to bear weight should be checked by a doctor or physiotherapist. I have swapped it out and paused progression until you are checked.';
}
