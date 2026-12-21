import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Jieba } from "@node-rs/jieba";

const require = createRequire(import.meta.url);
const hanTerm = /^\p{Script=Han}{2,}$/u;
type Span = { start: number; end: number };
let standard: Jieba | undefined;
let frequencies: ReturnType<typeof indexDictionary> | undefined;

// Load only the segmentation dictionary, without the unrelated TF-IDF data.
function dictionary() {
  return readFileSync(require.resolve("@node-rs/jieba/dict.txt"));
}

function createSegmenter() {
  const { Jieba } = require("@node-rs/jieba") as typeof import("@node-rs/jieba");
  return Jieba.withDict(dictionary());
}

// Build the frequency index only when a new term needs to compete with known words.
function indexDictionary() {
  const words = new Map<string, number>();
  let total = 0;
  let maxLength = 0;
  const entries = dictionary()
    .toString()
    .matchAll(/^(\S+) (\d+)/gm);

  // Bound prefix lookups by the longest dictionary entry.
  for (const [, word, value] of entries) {
    const count = Number(value);
    words.set(word, Math.log(count));
    maxLength = Math.max(maxLength, word.length);
    total += count;
  }
  return { words, logTotal: Math.log(total), maxLength };
}

// Follow Jieba's maximum log-probability route with document-only terms at frequency 1.
function refine(run: string, offset: number, terms: Map<number, number[]>) {
  const { words, logTotal, maxLength } = (frequencies ??= indexDictionary());
  const scores = new Float64Array(run.length + 1);
  const next = new Uint32Array(run.length);

  // Choose the longer token on ties. Never split a supplementary character.
  for (let start = run.length - 1; start >= 0; start--) {
    const code = run.codePointAt(start)!;
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    next[start] = start + (code > 0xffff ? 2 : 1);
    scores[start] = scores[next[start]] - logTotal;

    // The default log weight for an unknown word is log(1).
    const visit = (end: number, weight = 0) => {
      const score = weight - logTotal + scores[end];
      if (score > scores[start] || (score === scores[start] && end > next[start])) {
        scores[start] = score;
        next[start] = end;
      }
    };

    // Keep dictionary weights even when the author also defines a known word.
    const limit = Math.min(run.length, start + maxLength);
    for (let end = next[start]; end <= limit; end++) {
      const weight = words.get(run.slice(start, end));
      if (weight !== undefined) visit(end, weight);
    }
    for (const end of terms.get(start + offset) ?? []) {
      if (end <= offset + run.length) visit(end - offset);
    }
  }

  // Recover UTF-16 offsets for the best path.
  const edges = new Set<number>();
  for (let i = 0; i < run.length; i = next[i]) edges.add(next[i]);
  return edges;
}

// Yield consecutive all-Han tokens without splitting mixed tokens such as C语言.
function* hanRuns(tokens: string[]) {
  let start = 0;
  let end = 0;

  // Non-Han tokens delimit the runs, including punctuation and whitespace.
  for (const token of tokens) {
    if (!/^\p{Script=Han}+$/u.test(token)) {
      if (start < end) yield { start, end };
      start = end + token.length;
    }
    end += token.length;
  }
  if (start < end) yield { start, end };
}

// Reconsider only new Han terms with disputed edges. Leave the shared dictionary unchanged.
export function filterChinese<T extends Span>(text: string, candidates: T[], han: Set<number>) {
  const jieba = (standard ??= createSegmenter());
  const tokens = jieba.cut(text, false);
  const edges = new Set<number>();
  let offset = 0;
  for (const token of tokens) {
    offset += token.length;
    edges.add(offset);
  }

  // Ignore non-Han edges, which have already passed Unicode validation.
  const valid = (i: number) => !han.has(i) || edges.has(i);
  const allowed = ({ start, end }: T) => valid(start) && valid(end);
  const disputed: number[] = [];

  // Cache dictionary lookups, but retain every disputed occurrence in text order.
  const known = new Map<string, boolean>();
  for (const candidate of candidates) {
    if (allowed(candidate)) continue;
    const term = text.slice(candidate.start, candidate.end);
    if (!hanTerm.test(term)) continue;
    if (!known.has(term)) known.set(term, jieba.cutAll(term).includes(term));
    if (!known.get(term)) disputed.push(candidate.start);
  }
  if (!disputed.length) return candidates.filter(allowed);

  // Include competing complete phrases, even if one already aligned with the default cut.
  const terms = new Map<number, number[]>();
  for (const { start, end } of candidates) {
    if (!hanTerm.test(text.slice(start, end))) continue;
    const list = terms.get(start);
    if (list) list.push(end);
    else terms.set(start, [end]);
  }

  // Recompute only the affected Han runs, retaining unrelated mixed-script context.
  let cursor = 0;
  for (const { start, end } of hanRuns(tokens)) {
    while (cursor < disputed.length && disputed[cursor] < start) cursor++;
    if (cursor === disputed.length) break;
    if (disputed[cursor] >= end) continue;

    // Update just the interior boundaries of this run.
    const local = refine(text.slice(start, end), start, terms);
    for (let i = start + 1; i < end; i++) {
      if (local.has(i - start)) edges.add(i);
      else edges.delete(i);
    }
  }
  return candidates.filter(allowed);
}
