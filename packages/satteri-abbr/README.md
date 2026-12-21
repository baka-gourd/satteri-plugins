# @nullpinter/satteri-abbr

Expand document-defined abbreviations in Markdown and MDX with Satteri.

## Usage

```ts
import { abbr } from "@nullpinter/satteri-abbr";
import { markdownToHtml } from "satteri";

const source = "使用HTML编写，保留HTML5。\n\n*[HTML]: HyperText Markup Language";
const { html } = markdownToHtml(source, { mdastPlugins: [abbr()] });
```

```html
<p>使用<abbr title="HyperText Markup Language">HTML</abbr>编写，保留HTML5。</p>
```

`satteriAbbr()` is an alias for `abbr()`. Register the plugin after ruby and
alert plugins. The plugin reads paragraph source ranges to preserve literal
titles. Leave source positions enabled when calling `markdownToMdast` or
`mdxToMdast`. With `position: false`, definitions stay in the document.

## Definitions

Write one definition per line in a separate paragraph. Definitions apply to
the entire document, including text before them. The first definition of a
term wins. A paragraph is removed only if every line is a valid definition.

```md
*[CPU]: Central processing unit
*[GPU]: Graphics processing unit
*[操作系统]: Operating system

操作系统管理CPU和GPU。
```

Terms and titles must be nonempty after trimming. Titles retain their original
Markdown, backslashes and character references. Use `\[` and `\]` for literal
brackets in a term. Escape the leading asterisk as `\*[CPU]: example` to keep
the line as text.

For multiword terms such as `*[New York]: NY`, one or more spaces or tabs
between words count as a single gap in both definitions and text. This includes
nonbreaking and full-width spaces. The first equivalent definition wins, and
the rendered text retains its original spacing. A gap cannot be omitted or
span a line break or an inline formatting boundary.

## Matching

1. A trie finds every case-sensitive dictionary match in each text node,
   including overlapping terms and shorter prefixes.
2. Both ends must align with grapheme boundaries. An edge between two Han
   characters must also be a Chinese word boundary. Other edges next to Han,
   Hiragana, Katakana, Hangul or Bopomofo allow a match. Remaining edges require
   a text boundary, whitespace, Unicode punctuation, a backtick or one of `$ + < = > ^ | ~`.
3. The earliest valid match wins. At the same start, the longest valid term wins.
   Matching resumes at its end.
4. Each match becomes a custom MDAST `abbr` node with `data.hName` set to
   `abbr`, `data.hProperties.title` set to the expansion and a text child
   containing the original spelling.

Terms stay inside individual text nodes. The plugin skips code, image alt
text and content inside existing `abbr`, `code` and `pre` elements.

| Definitions                | Input                      | Matches                    |
| -------------------------- | -------------------------- | -------------------------- |
| `HTML`                     | `使用HTML编写 XHTML HTML5` | `HTML` in the first phrase |
| `C++`                      | `使用C++开发`              | `C++`                      |
| `自然`                     | `自然而然`                 | None                       |
| `自然`                     | `自然而然地亲近自然`       | Only the final `自然`      |
| `自然`, `自然语言`         | `自然语言处理`             | `自然语言`                 |
| `自然语言`, `自然语言处理` | `自然语言处理`             | `自然语言处理`             |

## Chinese word boundaries

The plugin loads the native Node.js binding `@node-rs/jieba` on the first
candidate with a Han-to-Han edge. It segments the full text node in accurate
mode with HMM disabled. Terms can span several complete words. For example,
`自然语言处理` can match across `自然语言` and `处理`.

If a definition of two or more Han characters is missing from Jieba's dictionary
and cuts into a word, the plugin reconsiders that stretch of Chinese text. It
scores the possible segmentations using Jieba's word frequencies and a frequency
of one for new terms. This lets `东莞台协` match before `会长` without increasing
the weight of `自然` inside `自然而然`. Document definitions never change the
shared dictionary. Segmentation can still be ambiguous, especially for names.

The overlapping candidates in the tests include examples from Zhang and Yang,
_Chinese NER Using Lattice LSTM_ (ACL 2018, Figure 1 and Table 9).
