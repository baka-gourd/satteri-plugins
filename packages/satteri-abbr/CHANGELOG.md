# @nullpinter/satteri-abbr

## 0.3.0

### Minor Changes

- a195b7b: Require Satteri ^0.12.0 across all plugins, allowing compatible 0.12 patch updates.

## 0.2.0

### Minor Changes

- Use Jieba to check Chinese word boundaries in Markdown and MDX. A definition for `自然` now matches `亲近自然` and skips `自然而然`. Document-defined terms can span multiple words and help resolve ambiguous segmentation without changing the shared dictionary.

  The plugin now depends on the native Node.js binding `@node-rs/jieba`. It loads the dictionary only when a match needs a Chinese word boundary.
