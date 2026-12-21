import { describe, expect, test } from "vitest";
import { leftmostLongest, Trie } from "./matcher.js";

function dictionary(...words: string[]) {
  const trie = new Trie();
  for (const word of words) trie.add(word, word);
  return trie;
}

function matched(text: string, ...words: string[]) {
  return dictionary(...words)
    .match(text)
    .map(({ start, end }) => text.slice(start, end));
}

// Test the paper's alternative readings independently of the default Chinese dictionary.
function selected(text: string, ...words: string[]) {
  return leftmostLongest(dictionary(...words).candidates(text)).map(({ title }) => title);
}

// Zhang & Yang, Chinese NER Using Lattice LSTM (ACL 2018), pp. 1554, 1562.
// https://aclanthology.org/P18-1144.pdf — only the inputs and lattice words come from the paper.
describe("word lattices", () => {
  const bridge = "南京市长江大桥";
  const cityWords = ["南京", "南京市", "市长", "长江", "长江大桥", "大桥"];
  const office = "卸下东莞台协会长职务后";
  const officeWords = ["卸下", "下东", "东莞", "台协会", "协会", "会长", "长职", "职务"];

  // Offsets are zero-based, with an exclusive end for String.slice.
  test("Figure 1 preserves every prefix, crossing and nested word", () => {
    expect([...dictionary(...cityWords).candidates(bridge)]).toEqual([
      { start: 0, end: 2, title: "南京" },
      { start: 0, end: 3, title: "南京市" },
      { start: 2, end: 4, title: "市长" },
      { start: 3, end: 5, title: "长江" },
      { start: 3, end: 7, title: "长江大桥" },
      { start: 5, end: 7, title: "大桥" },
    ]);
  });

  // Include the noisy alternatives even when they cannot survive overlap resolution.
  test("Table 9 preserves all eight lattice words before selection", () => {
    const candidates = [...dictionary(...officeWords).candidates(office)];
    expect(candidates.map(({ title }) => title)).toEqual(officeWords);

    // The three-character entry overlaps both following two-character words.
    expect(candidates.map(({ start }) => start)).toEqual([0, 1, 2, 4, 5, 6, 7, 8]);
    expect(candidates.map(({ end }) => end)).toEqual([2, 3, 4, 7, 7, 8, 9, 10]);
  });

  // abbr resolves overlaps deterministically, independently of the paper's NER labels.
  test("Figure 1 picks adjacent longest words in either dictionary order", () => {
    const expected = ["南京市", "长江大桥"];
    expect(matched(bridge, ...cityWords)).toEqual(expected);
    expect(matched(bridge, ...cityWords.slice().reverse())).toEqual(expected);
  });

  test("Figure 1 retains the person reading as candidates but respects the bridge boundaries", () => {
    const words = ["南京", "市长", "江大桥", "大桥"];
    expect(selected(bridge, ...words)).toEqual(["南京", "市长", "江大桥"]);
    expect(matched(bridge, ...words)).toEqual([]);
  });

  test("Table 9 preserves 职务 when 长职 would split it", () => {
    expect(selected(office, ...officeWords)).toEqual(["卸下", "东莞", "台协会", "长职"]);
    expect(matched(office, ...officeWords)).toEqual(["卸下", "东莞", "台协会", "职务"]);
  });

  test("Table 9 recovers the organization and role from a document definition", () => {
    expect(matched(office, ...officeWords, "东莞台协")).toEqual([
      "卸下",
      "东莞台协",
      "会长",
      "职务",
    ]);
    expect(matched(office, "东莞台协", "东莞台协会", "会长")).toEqual(["东莞台协会"]);
  });

  // Each Table 9 segmentation can be reproduced by defining its words explicitly.
  test.each(["卸下 东莞 台 协 会长 职务 后", "卸下 东莞 台 协会长 职务 后"])(
    "reproduces the supplied Table 9 segmentation %s",
    (segmentation) => {
      const words = segmentation.split(" ");
      expect(selected(office, ...words)).toEqual(words);
    },
  );
});

describe("other published matching examples", () => {
  // Aho & Corasick (1975), doi:10.1145/360825.360855.
  test("finds shared suffixes in ushers before rejecting embedded Latin words", () => {
    const trie = dictionary("he", "she", "his", "hers");
    expect([...trie.candidates("ushers")]).toEqual([
      { start: 1, end: 4, title: "she" },
      { start: 2, end: 4, title: "he" },
      { start: 2, end: 6, title: "hers" },
    ]);
    expect(trie.match("ushers")).toEqual([]);
  });

  // Luk (1994), Figure 2 and the compound noun example on p. 275, ACL O94-2004.
  test("uses the full compound when the dictionary contains it", () => {
    const clause = "香港特別行政區的制度和政策";
    const parts = ["香港", "特別", "行政", "區"];
    expect(matched(clause, ...parts)).toEqual(parts);
    expect(matched(clause, ...parts, "香港特別行政區")).toEqual(["香港特別行政區"]);
  });

  // Bian (2006), Table 3, ACL W06-0128. Either segmentation can be represented.
  test.each(["林婦", "整夜", "看著", "心中", "這個", "死後", "所需"])(
    "uses the available dictionary segmentation of %s",
    (word) => {
      const parts = Array.from(word);
      expect(selected(word, ...parts)).toEqual(parts);
      expect(matched(word, ...parts)).toEqual(["整夜", "心中"].includes(word) ? [] : parts);
      expect(matched(word, ...parts, word)).toEqual([word]);
    },
  );

  // Singh (2017), FlashText abstract, arXiv:1711.00046. Match the input's case explicitly.
  test("rejects a suffix inside Pineapple and selects the longest complete phrase", () => {
    expect(matched("I like Pineapple", "apple")).toEqual([]);
    expect(matched("I like Machine learning", "Machine", "learning", "Machine learning")).toEqual([
      "Machine learning",
    ]);
  });
});

describe("candidate generation and overlap resolution", () => {
  test("keeps invalid candidates until boundary validation and keeps the first title", () => {
    const trie = new Trie();
    trie.add("HTML", "first");
    trie.add("HTML", "second");
    expect([...trie.candidates("XHTML5")]).toEqual([{ start: 1, end: 5, title: "first" }]);
    expect(trie.match("XHTML5")).toEqual([]);
  });

  // An invalid longer candidate must never suppress a valid match.
  test.each([
    ["HTML-5x", ["HTML", "HTML-5"], ["HTML"]],
    ["人工智能AI2", ["人工智能", "人工智能AI"], ["人工智能"]],
    ["XHTML文档", ["HTML文档", "文档"], ["文档"]],
  ])("falls back to valid terms in %s", (text, words, expected) => {
    expect(matched(text, ...words)).toEqual(expected);
  });

  // Prefer the earliest start, then the longest term available at that start.
  test.each([
    ["自然语言处理", ["自然", "自然语言", "语言处理"], ["自然语言"]],
    ["自然语言处理", ["自然语言", "自然语言处理"], ["自然语言处理"]],
    ["自然语言处理", ["自然", "然语言处理", "语言", "处理"], ["处理"]],
    ["自然而然", ["自然"], []],
    ["自然而然", ["自然", "自然而然"], ["自然而然"]],
  ])("selects the leftmost longest valid terms in %s with %j", (text, words, expected) => {
    expect(matched(text, ...words)).toEqual(expected);
  });

  test("finds repeated, adjacent occurrences with UTF-16 offsets", () => {
    expect(dictionary("𠀀", "HTML").match("𠀀HTML𠀀")).toEqual([
      { start: 0, end: 2, title: "𠀀" },
      { start: 2, end: 6, title: "HTML" },
      { start: 6, end: 8, title: "𠀀" },
    ]);
  });

  test("returns no matches for empty input, an empty dictionary or a partial term", () => {
    expect(matched("", "HTML")).toEqual([]);
    expect(matched("HTML")).toEqual([]);
    expect(matched("HTM", "HTML")).toEqual([]);
  });
});

describe("Jieba word boundaries", () => {
  test.each(["自然而然", "顺其自然", "大自然", "自然人", "自然科学", "自然语言处理"])(
    "rejects 自然 inside %s",
    (text) => expect(matched(text, "自然")).toEqual([]),
  );

  test.each(["亲近自然", "这很自然", "自然地发生", "自然而然地亲近自然"])(
    "matches only the standalone occurrence in %s",
    (text) => expect(matched(text, "自然")).toEqual(["自然"]),
  );

  test("retains overlapping candidates before segmentation and uses UTF-16 offsets", () => {
    const terms = dictionary("自然");
    const text = "𠀀自然而然地亲近自然";
    expect([...terms.candidates(text)].map(({ start }) => start)).toEqual([2, 9]);
    expect(terms.match(text)).toEqual([{ start: 9, end: 11, title: "自然" }]);
  });

  test("does not force existing words or a new partial word across strong boundaries", () => {
    expect(matched("研究生命起源", "研究生", "生命")).toEqual(["生命"]);
    expect(matched("云计算机", "云计算", "计算机")).toEqual(["计算机"]);
    expect(matched("自然语言处理器", "自然语言处理", "自然语言")).toEqual(["自然语言"]);
  });

  // The phrase spans two words in the standard dictionary.
  test("accepts whole multi-token terms in Chinese sentences", () => {
    expect(matched("学习自然语言处理技术", "自然语言处理")).toEqual(["自然语言处理"]);
    expect(matched("我在使用深度学习框架", "深度学习")).toEqual(["深度学习"]);
  });

  test("keeps custom terms independent of insertion order and previous matches", () => {
    const text = "中文文本编辑器";
    const words = ["中文文本", "编辑器"];
    const terms = dictionary(...words);
    expect(terms.match(text).map(({ title }) => title)).toEqual(words);
    expect(matched(text, "文本编辑")).toEqual(["文本编辑"]);
    expect(matched(text, "编辑器", "中文文本")).toEqual(words);
    expect(terms.match(text).map(({ title }) => title)).toEqual(words);
  });

  test("rechecks repeated phrases in separate runs without shifting UTF-16 offsets", () => {
    const text = "𠀀东莞台协会长，东莞台协会长";
    expect(dictionary("东莞台协").match(text)).toEqual([
      { start: 2, end: 6, title: "东莞台协" },
      { start: 9, end: 13, title: "东莞台协" },
    ]);
  });

  test("preserves mixed tokens when a later Chinese term changes segmentation", () => {
    const text = "研究C语言学和东莞台协会长，见A股市值和中文文本编辑器";
    const terms = ["C语言", "东莞台协", "A股", "中文文本"];
    expect(matched(text, ...terms)).toEqual(terms);
  });

  test("rechecks only the disputed Chinese run and leaves unrelated words intact", () => {
    const text = "自然而然地亲近自然，东莞台协会长，学自然语言处理。";
    const terms = ["自然", "东莞台协", "会长", "自然语言处理"];
    expect(matched(text, ...terms)).toEqual(terms);
  });

  test("keeps repeated document terms and mixed forms in their original spans", () => {
    const text = "东莞台协会长用New  York介绍东莞台协会长";
    expect(matched(text, "东莞台协", "New York")).toEqual(["东莞台协", "New  York", "东莞台协"]);
  });

  test("does not turn an abbreviation into a high frequency word on repeated use", () => {
    const terms = dictionary("自然", "自然而", "然而然", "东莞台协", "会长");
    const text = "自然而然地亲近自然，东莞台协会长";
    expect(terms.match(text).map(({ title }) => title)).toEqual(["自然", "东莞台协", "会长"]);
  });

  // Mixed terms must pass both the Chinese and the existing Unicode checks.
  test.each([
    ["用C语言学习", "C语言", true],
    ["见A股市值", "A股", true],
    ["用C语言开发", "C", true],
    ["A股市场", "A", true],

    // Check partial Latin words and partial Chinese compounds separately.
    ["使用C++17开发", "C++", false],
    ["AI自然而然", "AI自然", false],
    ["大自然AI", "自然AI", false],
    ["使用AI自然语言处理", "AI自然语言", true],
  ])("checks both ends of %s for %s", (text, term, expected) => {
    expect(matched(text, term)).toEqual(expected ? [term] : []);
  });
});

describe("multiword terms", () => {
  // Keep the original spacing and prefer the complete phrase over its parts.
  test.each([" ", "  ", "\t", "\u00a0", "\u202f", "\u3000", " \t\u3000 "])(
    "accepts %j between words",
    (gap) => {
      const phrase = "New" + gap + "York";
      expect(matched("去" + phrase + "旅行", "New", "York", "New York")).toEqual([phrase]);
    },
  );

  test("preserves offsets for overlapping phrases after repeated spaces", () => {
    const terms = dictionary("New", "New York", "New York City", "York City");
    expect([...terms.candidates("𠀀New  York\tCity")]).toEqual([
      { start: 2, end: 5, title: "New" },
      { start: 2, end: 11, title: "New York" },
      { start: 2, end: 16, title: "New York City" },
      { start: 7, end: 16, title: "York City" },
    ]);
  });

  test("falls back when the last word has an invalid boundary", () => {
    expect(matched("New  York City2", "New York", "New York City")).toEqual(["New  York"]);
  });

  // A phrase still needs a real gap and valid boundaries at both ends.
  test.each(["NewYork", "New-York", "New\nYork", "New\r\nYork", "XNew  York", "New  York2"])(
    "rejects %j",
    (text) => expect(matched(text, "New York")).toEqual([]),
  );
});

describe("script-aware boundaries", () => {
  // Unicode UAX #29, section 4, Figure 1. Definitions are trimmed before matching.
  test.each(["brown", "brow", "“brown”", "(“brown”)"])(
    "checks whole-word search for %s",
    (term) => {
      const text = "The quick (“brown”) fox can’t jump 32.3 feet, right?";
      expect(matched(text, term)).toEqual(term === "brow" ? [] : [term]);
    },
  );

  // UAX #29, Table 1a. Include combining, conjoining and Indic sequences.
  test.each(["g\u0308", "각", "நி", "กำ", "षि", "क्षि"])(
    "keeps the complete grapheme %s intact",
    (cluster) => {
      expect(matched(cluster, cluster[0])).toEqual([]);
      expect(matched(cluster, cluster)).toEqual([cluster]);
    },
  );

  // CJK text requires no spaces around literal dictionary terms.
  test.each([
    ["使用HTML编写", ["HTML"], ["HTML"]],
    ["CPU和GPU", ["CPU", "GPU"], ["CPU", "GPU"]],
    ["使用C++开发", ["C++"], ["C++"]],
    ["这是一个操作系统", ["操作系统"], ["操作系统"]],
    ["用.NET写", [".NET"], [".NET"]],
  ])("matches literal terms in %s", (text, words, expected) => {
    expect(matched(text, ...words)).toEqual(expected);
  });

  // Each side of a mixed term is validated against its own script.
  test.each([
    ["XHTML文档 HTML文档2", ["HTML文档"], ["HTML文档"]],
    ["x文档HTML 文档HTML5", ["文档HTML"], ["文档HTML"]],
    ["HTML html Html", ["HTML", "html"], ["HTML", "html"]],
  ])("respects script and case in %s", (text, words, expected) => {
    expect(matched(text, ...words)).toEqual(expected);
  });

  test.each(["漢", "𠀀", "あ", "ア", "한", "ㄅ"])("allows %s next to Latin terms", (char) => {
    expect(matched(char + "HTML" + char, "HTML")).toEqual(["HTML"]);
  });

  // Mirrordown's punctuation, whitespace and additional symbol separators.
  test.each(["(HTML)", "HTML-5", "foo_HTML", "【HTML】", "\tHTML\n", "\u00a0HTML\u3000"])(
    "accepts separators in %j",
    (text) => expect(matched(text, "HTML")).toEqual(["HTML"]),
  );

  test("allows the guide's extra symbols on both sides", () => {
    for (const symbol of "$+<=>^|~`") {
      expect(matched(symbol + "HTML" + symbol, "HTML")).toEqual(["HTML"]);
    }
  });

  test.each(["XHTML", "HTML5", "HTMLé", "HTML™", "éHTML", "HTML９", "αHTML", "HTMLя"])(
    "rejects a partial word in %s",
    (text) => expect(matched(text, "HTML")).toEqual([]),
  );

  test("requires delimiters outside punctuation in the term itself", () => {
    expect(matched("XC++ C++17 a.NET .NETx", "C++", ".NET")).toEqual([]);
    expect(matched("C++ .NET Node.js", "C++", ".NET", "Node.js")).toEqual([
      "C++",
      ".NET",
      "Node.js",
    ]);
  });

  // A script boundary cannot cut through an extended grapheme cluster.
  test.each([
    ["HTML\u0301", "HTML"],
    ["e\u0301", "\u0301"],
    ["汉\uFE00", "汉"],
    ["한", "ᄒ"],

    // ZWJ sequences and paired regional indicators also form single graphemes.
    ["👩‍💻", "👩"],
    ["👩‍💻", "💻"],
    ["🇨🇳", "🇨"],
  ])("does not split %s to match %s", (text, term) => {
    expect(matched(text, term)).toEqual([]);
  });

  test("allows a full grapheme without normalizing different spellings", () => {
    expect(matched("中e\u0301文 é", "e\u0301")).toEqual(["e\u0301"]);
  });
});
