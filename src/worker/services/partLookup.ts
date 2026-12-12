/**
 * Admin read of parts for the MCP tools (spec 018; decisions 017, 019, 047). Read only: it never
 * writes a table or the audit log (R-4). It is its own module so `src/worker/mcp/` never imports
 * `services/parts.ts`, which writes the catalog (A-3). Every answer is parsed with the tool's
 * allow-list schema before it leaves (R-3, S-07).
 */
import {
  PartDetailOutput,
  SEARCH_LIMIT_DEFAULT,
  SearchPartsOutput,
  type ToolPart,
  toolWords,
} from '../../../shared/mcp';
import { formatPercent, formatPesos } from '../../../shared/money';
import { allPartRows, findPartRow, type PartRow } from '../db/parts';
import type { Env } from '../env';
import { pendingDeactivationOfPart, pendingProposalsOfPart } from './proposals';

// ---- Matching (decision 047) ----

export const SCORE = { exact: 1, prefix: 0.9, contains: 0.8, spelling: 0.7 } as const;

// Two reusable rows: names are at most 200 characters (PART_NAME_MAX), so a word fits.
let rowA = new Int32Array(256);
let rowB = new Int32Array(256);

/** True when `a` and `b` differ by at most `max` letters changed, missing or extra. */
export function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  if (b.length + 1 > rowA.length) {
    rowA = new Int32Array(b.length + 1);
    rowB = new Int32Array(b.length + 1);
  }
  let prev = rowA;
  let row = rowB;
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    let best = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const sub = (prev[j - 1] as number) + (ca === b.charCodeAt(j - 1) ? 0 : 1);
      const del = (prev[j] as number) + 1;
      const ins = (row[j - 1] as number) + 1;
      const v = Math.min(sub, del, ins);
      row[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return false; // every path already costs more
    const t = prev;
    prev = row;
    row = t;
  }
  return (prev[b.length] as number) <= max;
}

/** How one typed word matches one word of a name: 0 when it doesn't. */
export function wordScore(typed: string, word: string): number {
  if (typed === word) return SCORE.exact;
  if (typed.length < 2) return 0;
  if (word.startsWith(typed)) return SCORE.prefix;
  if (word.includes(typed)) return SCORE.contains;
  const edits = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0;
  return edits > 0 && withinEdits(typed, word, edits) ? SCORE.spelling : 0;
}

/** Remembers `wordScore` per typed word within one search: catalog names repeat their words. */
export type ScoreMemo = Map<string, number>[];

function bestScore(typed: string, words: string[], memo?: Map<string, number>): number {
  let best = 0;
  for (const w of words) {
    let s = memo?.get(w);
    if (s === undefined) {
      s = wordScore(typed, w);
      memo?.set(w, s);
    }
    if (s > best) best = s;
    if (best === SCORE.exact) break;
  }
  return best;
}

/**
 * A name's score for the typed words (the name's words from `keyWords` or `toolWords`): the
 * average of each word's best score, or null when fewer than half of the typed words (rounded
 * up) match. `memo` (one map per typed word) only saves work.
 */
export function nameScore(typed: string[], words: string[], memo?: ScoreMemo): number | null {
  let sum = 0;
  let matched = 0;
  for (let i = 0; i < typed.length; i++) {
    const s = bestScore(typed[i] as string, words, memo?.[i]);
    if (s > 0) matched++;
    sum += s;
  }
  if (matched < Math.ceil(typed.length / 2)) return null;
  return Math.round((sum / typed.length) * 100) / 100;
}

/** A brand matches when every typed brand word matches a word of its name. */
export function brandMatches(typed: string[], words: string[]): boolean {
  return typed.every((t) => bestScore(t, words) > 0);
}

/**
 * The words of a stored `search_key` (already without capitals or accents, decision 037): only
 * punctuation is left to drop. Cheaper than `toolWords`, which runs once per part and call.
 */
export function keyWords(key: string): string[] {
  return key
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(' ')
    .filter((w) => w !== '');
}

// ---- Use cases ----

function toTool(row: PartRow): ToolPart {
  return {
    id: row.id,
    nombre: row.name,
    marca: row.brand_name,
    compra: formatPesos(row.buy_cents),
    compraCents: row.buy_cents,
    margen: formatPercent(row.margin_bp),
    margenBp: row.margin_bp,
    venta: formatPesos(row.sell_cents),
    ventaCents: row.sell_cents,
    activa: row.active,
  };
}

/**
 * `buscar_refaccion`: parts matching the typed name and/or brand, active and inactive, by score
 * then name. Null when there is nothing to search for (R-2).
 */
export async function searchPartsForAdmin(
  env: Env,
  input: { consulta?: string; marca?: string; limite?: number },
): Promise<SearchPartsOutput | null> {
  const typed = toolWords(input.consulta ?? '');
  const brand = toolWords(input.marca ?? '');
  if (typed.length === 0 && brand.length === 0) return null;

  const hits: { row: PartRow; score: number; key: string }[] = [];
  const brandOk = new Map<string, boolean>();
  const memo: ScoreMemo = typed.map(() => new Map());
  for (const row of await allPartRows(env.DB)) {
    if (brand.length > 0) {
      let ok = brandOk.get(row.brand_id);
      if (ok === undefined) {
        ok = brandMatches(brand, toolWords(row.brand_name));
        brandOk.set(row.brand_id, ok);
      }
      if (!ok) continue;
    }
    const score = typed.length > 0 ? nameScore(typed, keyWords(row.search_key), memo) : 1;
    if (score === null) continue;
    hits.push({ row, score, key: row.search_key });
  }
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) ||
      (a.row.id < b.row.id ? -1 : 1),
  );
  const limit = input.limite ?? SEARCH_LIMIT_DEFAULT;
  return SearchPartsOutput.parse({
    resultados: hits.slice(0, limit).map((h) => ({ ...toTool(h.row), coincidencia: h.score })),
    total: hits.length,
  });
}

/** `obtener_detalle`: one part, active or not, with its pending proposals; null for an unknown id. */
export async function partDetailForAdmin(env: Env, id: string): Promise<PartDetailOutput | null> {
  const row = await findPartRow(env.DB, id);
  if (!row) return null;
  // Spec 019: with the part's pending price proposals.
  const [propuestasPendientes, bajaPendiente] = await Promise.all([
    pendingProposalsOfPart(env, id),
    pendingDeactivationOfPart(env, id),
  ]);
  return PartDetailOutput.parse({
    refaccion: { ...toTool(row), actualizada: row.updated_at, propuestasPendientes, bajaPendiente },
  });
}
