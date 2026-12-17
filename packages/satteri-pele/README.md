# @nullpinter/satteri-pele

Render Mermaid code blocks as inline SVG with Pele. Register `pele()` in
`mdastPlugins` for Markdown or MDX. No HAST plugin or `rawHtml` flag is needed.

```ts
import { pele } from "@nullpinter/satteri-pele";
import { mdxToJs } from "satteri";

const { code } = await mdxToJs(source, { mdastPlugins: [pele()] });
```

`languages` defaults to `["mermaid"]`. Pass `renderOptions` to configure Pele.
The plugin appends a per-document diagram number to `renderOptions.idPrefix`
(default `satteri-pele`).
