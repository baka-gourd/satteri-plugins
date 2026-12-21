# @nullpinter/satteri-katex

## 0.4.0

### Minor Changes

- a195b7b: Require Satteri ^0.12.0 across all plugins, allowing compatible 0.12 patch updates.

## 0.3.0

### Minor Changes

- ebcac2e: Require Satteri ^0.11.5 across all plugins, allowing compatible 0.11 patch updates. Remove the KaTeX namespace workaround now that upstream preserves xmlns correctly, and migrate sectionize to ctx.setField.

## 0.2.0

### Minor Changes

- c7b952f: Render KaTeX as HTML nodes in Markdown and MDX without reparsing formula text as Markdown or requiring the rawHtml feature. Require Satteri ^0.10.3 for HTML fragment parsing and normalize namespace attributes produced by its HTML parser.

## 0.1.4

### Patch Changes

- 17e16d0: update satteri version

## 0.1.3

### Patch Changes

- e8a43c3: bump satteri version

## 0.1.2

### Patch Changes

- a6ea767: update dependencies

## 0.1.1

### Patch Changes

- 65b3afd: fix incorrect inlineMath
- 65b3afd: update tests

## 0.1.0

### Minor Changes

- edf289e: first version
