import {
  defineMdastPlugin,
  type MdastNode,
  type MdastTarget,
  type MdastVisitorContext,
  type PluginFactoryContext,
} from "satteri";
import { Trie } from "./matcher.js";

type TextNode = Extract<MdastNode, { type: "text" }>;
type Paragraph = Extract<MdastNode, { type: "paragraph" }>;
type Html = Extract<MdastNode, { type: "html" }>;

// Allow blockquote markers on continuation lines and escaped brackets in terms.
const definition = /^[\t >]*\*\[((?:\\.|[^[\]\\])+)\]:(.*)$/u;
const lineBreak = /\r\n?|\n/;

// Read the original lines so Markdown escapes and formatting in titles stay literal.
function parseDefinitions(source: string) {
  const entries: [string, string][] = [];
  for (const line of source.split(lineBreak)) {
    const match = definition.exec(line);
    if (!match) return;

    // Only a term can contain escaped brackets. The title is otherwise verbatim.
    const term = match[1].replace(/\\([\\[\]])/g, "$1").trim();
    const title = match[2].trim();
    if (!term || !title) return;
    entries.push([term, title]);
  }
  return entries;
}

// Keep quoted angle brackets in attributes distinct from the end of a tag.
const protectedTag = /^<(\/?)(?:a|abbr|code|pre)(?=[\s>])(?:[^<>"']|"[^"]*"|'[^']*')*>$/i;
const protectedElements = new Set(["a", "abbr", "code", "pre"]);

// Markdown HTML tags are siblings. Keep their nesting local to each parent.
function protection() {
  const depth = new WeakMap<object, number>();
  function html(node: Html, ctx: MdastVisitorContext) {
    const tag = protectedTag.exec(node.value);
    if (!tag || node.value.endsWith("/>")) return;
    const parent = ctx.parent(node);
    const previous = depth.get(parent) ?? 0;
    depth.set(parent, tag[1] ? Math.max(0, previous - 1) : previous + 1);
  }

  // Walk through wrappers inside raw HTML, JSX and custom abbr nodes.
  function contains(node: MdastNode, ctx: MdastVisitorContext) {
    for (let parent = ctx.parent(node); parent; parent = ctx.parent(parent)) {
      if (parent.type === "link" || parent.type === "linkReference" || depth.get(parent)) return true;

      // JSX stores the element name separately from its node type.
      const tag =
        parent.type === "mdxJsxTextElement" || parent.type === "mdxJsxFlowElement"
          ? parent.name
          : parent.type;
      if (tag && protectedElements.has(tag)) return true;
    }
    return false;
  }
  return { html, contains };
}

// One text node can span both escaped and ordinary lines.
function matchText(node: TextNode, terms: Trie, escaped: Set<number>) {
  const matches = terms.match(node.value);
  if (!matches.length || !escaped.size || !node.position) return matches;
  let line = node.position.start.line;
  const breaks = node.value.matchAll(/\r\n?|\n/g);
  let next = breaks.next();

  // Walk line endings once, retaining the offsets of the original text.
  return matches.filter(({ start }) => {
    while (!next.done && next.value.index < start) {
      line++;
      next = breaks.next();
    }
    return !escaped.has(line);
  });
}

// Split just the matched text node, preserving sibling nodes and their formatting.
function expand(node: TextNode, terms: Trie, escaped: Set<number>) {
  const matches = matchText(node, terms, escaped);
  if (!matches.length) return;
  const text = node.value;
  const nodes: MdastTarget[] = [];
  let cursor = 0;

  for (const { start, end, title } of matches) {
    // Let Satteri escape the title and text when rendering the custom node.
    if (cursor < start) nodes.push({ type: "text", value: text.slice(cursor, start) });
    nodes.push({
      type: "abbr",
      data: { hName: "abbr", hProperties: { title } },
      children: [{ type: "text", value: text.slice(start, end) }],
    });
    cursor = end;
  }

  // Replace the entire run in one mutation.
  if (cursor < text.length) nodes.push({ type: "text", value: text.slice(cursor) });
  return nodes;
}

/** Resolve definitions across the document, including those after their first use. */
export function abbr() {
  return ({ source }: PluginFactoryContext) => {
    if (!source.includes("*[")) return;
    const hasEscapes = source.includes("\\*[");
    const escaped = new Set<number>();
    let terms: Trie | undefined;

    // Read only paragraph ranges, excluding examples inside code blocks.
    const definitions = protection();
    const collect = defineMdastPlugin({
      name: "abbr-definitions",
      options: { position: true },
      html: definitions.html,
      paragraph(node: Paragraph, ctx) {
        const start = node.position?.start;
        const end = node.position?.end.offset;
        if (start?.offset === undefined || end === undefined) return;

        // Start at the paragraph so list markers cannot hide an escaped definition.
        if (hasEscapes) {
          source
            .slice(start.offset, end)
            .split(lineBreak)
            .forEach((line, index) => {
              if (/^[\t >]*\\\*\[.*\]:/.test(line)) escaped.add(start.line + index);
            });
        }

        // Commit only complete definition paragraphs, in document order.
        if (!source.startsWith("*[", start.offset)) return;
        const entries = parseDefinitions(source.slice(start.offset, end));
        if (!entries || definitions.contains(node, ctx)) return;
        terms ??= new Trie();
        for (const [term, title] of entries) terms.add(term, title);
        return [];
      },
    });

    // Start the second pass with fresh HTML scopes and the complete dictionary.
    const content = protection();
    const replace = defineMdastPlugin({
      name: "abbr",
      html: content.html,
      text(node: TextNode, ctx) {
        if (terms && !content.contains(node, ctx)) return expand(node, terms, escaped);
      },
    });

    // Later plugins see the transformed tree.
    return [collect, replace];
  };
}

export { abbr as satteriAbbr };
