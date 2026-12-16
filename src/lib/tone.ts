/** Six brand friendly colour pairs (defined in revamp.css as .tone-0 to .tone-5). A course keeps the same one on its card, its page and in the builder because it comes from the slug. */
export const toneOf = (key: string): number => {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h % 6;
};
