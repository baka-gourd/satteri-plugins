# Satteri Plugins

Temporary workspace for Satteri plugin packages.

## Packages

- `satteri-abbr`: expands document-defined abbreviations in mixed CJK and Latin text.
- `satteri-extended-table`: extended table rowspan and colspan support for Satteri.
- `satteri-admonitions-to-directives`: converts GitHub alert blockquotes to
  directive nodes for Satteri.
- `satteri-pele`: renders Mermaid code blocks as inline SVG for Markdown and MDX.
- `satteri-katex`: package scaffold for KaTeX support in Satteri.
- `satteri-sectionize`: wraps heading sections in `<section>` elements.

> [!WARNING]
> Satteri is still in early development, and the plugin API is not stable.
>

## Development

Install dependencies:

```sh
pnpm install
```

Run checks:

```sh
pnpm -r check
pnpm -r test
pnpm -r build
```

Build artifacts are generated under each package's `dist` directory. They are not
committed by default, but they must exist before publishing a package.
