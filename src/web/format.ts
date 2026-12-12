/**
 * Display helpers for text that comes from outside (spec 028, decision 052). They change only
 * how a text looks; what is stored stays as it was sent.
 */

/** The first letter in capitals, the rest unchanged: "orden del admin" → "Orden del admin". */
export function capitalizeFirst(text: string): string {
  const i = text.search(/\p{L}/u);
  if (i < 0) return text;
  const before = text.slice(0, i);
  // Only when nothing but spaces comes before it ("123 piezas" stays as is).
  if (before.trim() !== '') return text;
  return before + text.charAt(i).toLocaleUpperCase('es-MX') + text.slice(i + 1);
}
