import { markdownToHtml, markdownToMdast, mdxToJs, mdxToMdast } from "satteri";
import { describe, expect, test } from "vitest";
import { abbr, satteriAbbr } from "./index.js";

// Reuse the same factory to catch document state leaking between compilations.
const options = { mdastPlugins: [satteriAbbr()] };
const definition = "*[HTML]: Markup\n\n";
const tag = '<abbr title="Markup">HTML</abbr>';

function render(source: string) {
  return markdownToHtml(source, options).html.trim();
}

describe("definition paragraphs", () => {
  test("uses the first definition throughout the document and removes all definitions", () => {
    const source = "HTML\n\n" + definition + "HTML\n\n*[HTML]: Other";
    expect(render(source)).toBe("<p>" + tag + "</p>\n<p>" + tag + "</p>");
    expect(render(definition)).toBe("");
  });

  test("keeps each document's dictionary local even when another term is defined", () => {
    render(definition + "HTML");
    expect(render("*[CSS]: Style\n\nHTML CSS")).toBe('<p>HTML <abbr title="Style">CSS</abbr></p>');
    expect(render("HTML")).toBe("<p>HTML</p>");
  });

  test("trims terms and titles and reads multiple definitions with CRLF", () => {
    const source = "  *[ HTML ]:  Markup  \r\n*[ CSS ]:Style \r\n\r\nHTML CSS";
    expect(render(source)).toBe("<p>" + tag + ' <abbr title="Style">CSS</abbr></p>');
  });

  test("reads continued definitions inside a blockquote", () => {
    const source = "> *[HTML]: Markup\n> *[CSS]: Style\n>\n> HTML CSS";
    expect(render(source)).toBe(
      "<blockquote>\n<p>" + tag + ' <abbr title="Style">CSS</abbr></p>\n</blockquote>',
    );
  });

  test("slices source after non-ASCII text using the parser's offsets", () => {
    expect(render("文字😀\n\n" + definition + "HTML")).toBe("<p>文字😀</p>\n<p>" + tag + "</p>");
  });

  test("unescapes brackets and literal backslashes only in terms", () => {
    const source = "*[a\\]b]: R\n*[a\\[b]: L\n*[a\\\\b]: B\n\na]b a[b a\\b";
    expect(render(source)).toBe(
      '<p><abbr title="R">a]b</abbr> <abbr title="L">a[b</abbr> <abbr title="B">a\\b</abbr></p>',
    );
  });

  test("preserves formatting, character references, quotes and escapes in titles", () => {
    const title = '**Hyper** &amp; "Text" \\! : `code`';
    const tree = markdownToMdast("*[HTML]: " + title + "\n\nHTML", options);
    expect(tree.children).toMatchObject([{ children: [{ data: { hProperties: { title } } }] }]);
    expect(render('*[HTML]: "A" & B\n\nHTML')).toBe(
      '<p><abbr title="&quot;A&quot; &amp; B">HTML</abbr></p>',
    );
  });

  // A malformed line invalidates the whole paragraph, including earlier valid entries.
  test.each([
    "ordinary",
    "*[]: empty",
    "*[ ]: blank",
    "*[CSS]:  ",

    // Delimiters must be present and any brackets inside the term escaped.
    "*[CSS] missing colon",
    "*[a[b]: open",
    "*[a]b]: close",
    "\\*[CSS]: escaped",
  ])("keeps a definition paragraph containing %j as ordinary Markdown", (line) => {
    const source = "*[HTML]: Markup\n" + line + "\n\nHTML";
    expect(render(source)).toBe(markdownToHtml(source).html.trim());
  });

  // Satteri treats attached text, setext headings, attributes and alerts as ordinary content.
  test.each([
    "ordinary\n*[HTML]: Markup",
    "*[HTML]: Markup\n---",
    "*[HTML]: Markup\n{.name}",
    "> [!NOTE]\n> *[HTML]: Markup",
    "\\*[HTML]: Markup",
  ])("ignores non-definition syntax in %j", (prefix) => {
    const source = prefix + "\n\nHTML";
    expect(render(source)).toBe(markdownToHtml(source).html.trim());
  });

  test("preserves only escaped lines within the same text node", () => {
    const text = "HTML\n\\*[HTML]: HTML\nHTML\n\\*[HTML]: **HTML**\nHTML";
    expect(render(definition + text)).toBe(
      "<p>" + tag + "\n*[HTML]: HTML\n" + tag + "\n*[HTML]: <strong>HTML</strong>\n" + tag + "</p>",
    );
  });

  test("recognizes escaped definitions after a list marker", () => {
    const text = "- \\*[HTML]: HTML\n- HTML";
    expect(render(definition + text)).toBe(
      "<ul>\n<li>*[HTML]: HTML</li>\n<li>" + tag + "</li>\n</ul>",
    );
  });

  test("leaves the tree alone when source positions are explicitly disabled", () => {
    const source = definition + "HTML";
    const tree = markdownToMdast(source, { ...options, position: false });
    expect(tree).toEqual(markdownToMdast(source, { position: false }));
  });
});

describe("Markdown transformation", () => {
  test("keeps Chinese compounds while expanding standalone terms and Latin text", () => {
    const source = "使用HTML自然而然地亲近自然\n\n*[自然]: nature\n" + definition;
    expect(render(source)).toBe(
      "<p>使用" + tag + '自然而然地亲近<abbr title="nature">自然</abbr></p>',
    );
  });

  test("isolates custom segmentation across documents compiled with one plugin", () => {
    const source = "东莞台协会长\n\n*[协会]: Association";
    const custom = source + "\n*[东莞台协]: Org\n*[会长]: Chair";
    expect(render(custom)).toBe(
      '<p><abbr title="Org">东莞台协</abbr><abbr title="Chair">会长</abbr></p>',
    );
    expect(render(source)).toBe('<p>东莞台<abbr title="Association">协会</abbr>长</p>');
  });

  test("emits a custom abbr with text children and keeps both outer fragments", () => {
    const tree = markdownToMdast("使用HTML编写\n\n" + definition, options);
    const abbreviation = {
      type: "abbr",
      data: { hName: "abbr", hProperties: { title: "Markup" } },
      children: [{ type: "text", value: "HTML" }],
    };

    // The paragraph stays in place while its text is split into three siblings.
    const children = [
      { type: "text", value: "使用" },
      abbreviation,
      { type: "text", value: "编写" },
    ];
    expect(tree.children).toMatchObject([{ type: "paragraph", children }]);
  });

  // Figure 1 of Zhang & Yang (ACL 2018), rendered with abbr's leftmost-longest policy.
  test("renders adjacent Chinese matches with distinct titles and no extra whitespace", () => {
    const source =
      "南京市长江大桥\n\n*[南京]: A\n*[南京市]: B\n*[市长]: C\n*[长江]: D\n*[长江大桥]: E\n*[大桥]: F";
    expect(render(source)).toBe(
      '<p><abbr title="B">南京市</abbr><abbr title="E">长江大桥</abbr></p>',
    );
  });

  test("renders multiple matches without expanding generated nodes again", () => {
    const source = definition + "HTML + HTML, XHTML HTML5 html";
    const result = markdownToHtml(source, { mdastPlugins: [abbr(), abbr()] });
    expect(result.html.trim()).toBe("<p>" + tag + " + " + tag + ", XHTML HTML5 html</p>");
  });

  test("keeps surrounding headings, emphasis, links and link destinations", () => {
    const source = definition + "# HTML\n\n**HTML** [HTML](/HTML)";
    expect(render(source)).toBe(
      "<h1>" + tag + "</h1>\n<p><strong>" + tag + '</strong> <a href="/HTML">HTML</a></p>',
    );
  });

  test("skips formatted reference links and resumes after them", () => {
    const source = definition + "[**HTML**][ref] HTML\n\n[ref]: /docs";
    expect(render(source)).toBe('<p><a href="/docs"><strong>HTML</strong></a> ' + tag + "</p>");
  });

  test("does not join terms across inline nodes", () => {
    expect(render(definition + "HT**ML**")).toBe("<p>HT<strong>ML</strong></p>");
    expect(render("*[HT**ML**]: Markup\n\nHT**ML**")).toBe("<p>HT<strong>ML</strong></p>");
  });

  test("respects Satteri subscript parsing for a term containing inline syntax", () => {
    const result = markdownToHtml("*[H~2~O]: Water\n\nH~2~O", {
      ...options,
      features: { subscript: true },
    });
    expect(result.html.trim()).toBe("<p>H<sub>2</sub>O</p>");
  });

  test("escapes term text once when rendering a multiword definition", () => {
    expect(render("*[a & b]: pair\n\na & b")).toBe('<p><abbr title="pair">a &amp; b</abbr></p>');
  });

  test("uses the first equivalent phrase definition and preserves title and text spacing", () => {
    const source =
      "学Machine  learning和Machine learning。\n\n*[ Machine\t learning ]: A  B\n*[Machine learning]: C";
    expect(render(source)).toBe(
      '<p>学<abbr title="A  B">Machine  learning</abbr>和<abbr title="A  B">Machine learning</abbr>。</p>',
    );
  });

  test("keeps phrase matching inside one line of a plain text node", () => {
    const body = "New **York**\nNew\nYork\nNew  \nYork";
    expect(render("*[New York]: NY\n\n" + body)).toBe(markdownToHtml(body).html.trim());
  });

  test("keeps code and image alt text literal and ignores definitions in code", () => {
    const source = definition + "`HTML` ![HTML](/HTML)\n\n~~~\n*[CSS]: Style\nHTML\n~~~\n\nCSS";
    expect(render(source)).toBe(
      '<p><code>HTML</code> <img src="/HTML" alt="HTML"></p>\n<pre><code>*[CSS]: Style\nHTML\n</code></pre>\n<p>CSS</p>',
    );
  });

  // Raw HTML appears as sibling nodes, including tags with quoted angle brackets.
  test.each([
    '<a href="/HTML">HTML</a>',
    "<abbr title='HTML > 5'>HTML</abbr>",
    '<CODE class="x">HTML</CODE>',
    "<abbr><code>HTML</code> HTML</abbr>",
    "<code/>",
  ])("keeps %s intact and resumes matching immediately after it", (fragment) => {
    expect(render(definition + fragment + " HTML")).toBe("<p>" + fragment + " " + tag + "</p>");
  });

  test("limits unclosed inline HTML to its block", () => {
    expect(render(definition + "<abbr>HTML\n\nHTML")).toBe("<p><abbr>HTML</p>\n<p>" + tag + "</p>");
  });

  test("leaves preformatted HTML blocks intact", () => {
    const source = definition + "<pre>\nHTML\n</pre>\n\nHTML";
    expect(render(source)).toBe("<pre>\nHTML\n</pre>\n<p>" + tag + "</p>");
  });

  test("protects definitions and text between standalone HTML tags", () => {
    const source = "<abbr>\n\n*[HTML]: Fake\n\nHTML\n\n</abbr>\n\nHTML\n\n" + definition;
    expect(render(source)).toBe(
      "<abbr>\n<p>*[HTML]: Fake</p>\n<p>HTML</p>\n</abbr>\n<p>" + tag + "</p>",
    );
  });
});

describe("MDX transformation", () => {
  test("applies the same Chinese boundaries inside MDX", () => {
    const tree = mdxToMdast("<Box>自然而然地亲近自然</Box>\n\n*[自然]: nature", options);
    const children = [{ type: "text", value: "自然而然地亲近" }, { type: "abbr" }];
    expect(tree.children).toMatchObject([{ type: "mdxJsxFlowElement", name: "Box", children }]);
  });

  test("preserves the original whitespace of a multiword MDX abbreviation", () => {
    const tree = mdxToMdast("New\u3000York\n\n*[New York]: NY", options);
    const phrase = { type: "abbr", children: [{ type: "text", value: "New\u3000York" }] };
    expect(tree.children).toMatchObject([{ children: [phrase] }]);
  });

  test.each(["a", "abbr", "pre", "code"])("protects text in JSX %s ancestors", (name) => {
    const source = definition + "<" + name + ">**HTML**</" + name + "> HTML";
    const tree = mdxToMdast(source, options);
    const strong = { type: "strong", children: [{ type: "text", value: "HTML" }] };
    const children = [{ name, children: [strong] }, { type: "text", value: " " }, { type: "abbr" }];
    expect(tree.children).toMatchObject([{ children }]);
  });

  test("ignores definitions inside a preformatted flow element", () => {
    const source = "<pre>\n\n*[HTML]: Fake\n\n</pre>\n\nHTML\n\n" + definition;
    const tree = mdxToMdast(source, options);
    expect(tree.children).toMatchObject([
      { name: "pre", children: [{ children: [{ type: "text", value: "*[HTML]: Fake" }] }] },
      { children: [{ type: "abbr", data: { hProperties: { title: "Markup" } } }] },
    ]);
  });

  test("compiles abbreviations inside a component without rewriting expressions", () => {
    const result = mdxToJs(definition + "<Widget>HTML {HTML}</Widget>", options);
    expect(result.code.match(/_components\.abbr/g)).toHaveLength(1);
    expect(result.code).toContain('title: "Markup"');
    expect(result.code).toContain('children: "HTML"');
    expect(result.code).toMatch(/,\s*HTML\s*\]/);
  });
});

test("removes definitions between paragraphs and expands both siblings", () => {
  expect(render("HTML\n\n" + definition + "HTML")).toBe(`<p>${tag}</p>\n<p>${tag}</p>`);
});
