import { filterChinese } from "./chinese.js";

interface Match {
  start: number;
  end: number;
  title: string;
}

// Keep the guide's separators and defer Han-to-Han edges to Jieba.
const separator = /^[\s\p{P}$+<=>^|~\x60]/u;
const han = /^\p{Script=Han}/u;
const cjk = /^[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\p{scx=Bopomofo}]/u;
const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const space = /[\t\p{Zs}]/u;

// Inspect the outside character for punctuation so C++ and .NET still need boundaries.
function boundary(segments: Intl.Segments, offset: number, side: "left" | "right") {
  const left = segments.containing(offset - 1);
  const right = segments.containing(offset);
  if (!left || !right) return true;
  if (right.index !== offset) return false;

  // Check each edge separately for mixed terms such as HTML文档.
  if (han.test(left.segment) && han.test(right.segment)) return "han";
  const outside = side === "left" ? left : right;
  return separator.test(outside.segment) || cjk.test(left.segment) || cjk.test(right.segment);
}

// The trie emits shorter prefixes first at each start. Only legal matches compete.
export function leftmostLongest(candidates: Iterable<Match>) {
  const matches: Match[] = [];
  for (const candidate of candidates) {
    const last = matches.at(-1);
    if (!last || candidate.start >= last.end) matches.push(candidate);
    else if (candidate.start === last.start) matches[matches.length - 1] = candidate;
  }
  return matches;
}

class TrieNode {
  readonly children = new Map<string, TrieNode>();
  title?: string;
}

export class Trie {
  private readonly root = new TrieNode();

  // Share prefixes of case-sensitive terms.
  add(term: string, title: string) {
    let node = this.root;
    for (let i = 0; i < term.length; i++) {
      // Store a run of horizontal whitespace as one space, keeping newlines distinct.
      const key = space.test(term[i]) ? " " : term[i];
      if (key === " " && i > 0 && space.test(term[i - 1])) continue;

      // Reuse paths for equivalent spellings.
      let next = node.children.get(key);
      if (!next) {
        next = new TrieNode();
        node.children.set(key, next);
      }
      node = next;
    }

    // Keep the first definition when a term is repeated.
    node.title ??= title;
  }

  // Visit every start, including those inside earlier matches. Offsets match String.slice.
  *candidates(text: string): Generator<Match> {
    for (let start = 0; start < text.length; start++) {
      let node = this.root.children.get(text[start]);
      for (let end = start + 1; node; end++) {
        if (node.title) yield { start, end, title: node.title };
        if (end === text.length) break;

        // Consume the full gap in place so offsets still address the original text.
        const gap = node.children.get(" ");
        if (gap && space.test(text[end])) {
          node = gap;
          while (end + 1 < text.length && space.test(text[end + 1])) end++;
        } else {
          node = node.children.get(text[end]);
        }
      }
    }
  }

  // Defer grapheme lookup until the first hit.
  match(text: string) {
    const valid: Match[] = [];
    const hanEdges = new Set<number>();
    let segments: Intl.Segments | undefined;
    for (const candidate of this.candidates(text)) {
      segments ??= graphemes.segment(text);
      const left = boundary(segments, candidate.start, "left");
      if (!left) continue;
      const right = boundary(segments, candidate.end, "right");
      if (!right) continue;

      // Only Han-to-Han edges need a word boundary from the surrounding text.
      if (left === "han") hanEdges.add(candidate.start);
      if (right === "han") hanEdges.add(candidate.end);
      valid.push(candidate);
    }

    // Keep every legal overlap until both edges have been validated.
    return leftmostLongest(hanEdges.size ? filterChinese(text, valid, hanEdges) : valid);
  }
}
