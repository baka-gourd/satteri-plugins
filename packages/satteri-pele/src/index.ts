import { render, type RenderOptions } from "pele";
import { defineMdastPlugin, type MdastPluginDefinition } from "satteri";

export interface SatteriPeleOptions {
  languages?: readonly string[];
  renderOptions?: RenderOptions;
}

// Keep SVG identifiers unique within each document.
declare module "satteri" {
  interface DataMap {
    "satteri-pele": { nextId: number };
  }
}

// Match Mermaid fences by default and reset the counter per document.
export function pele({
  languages = ["mermaid"],
  renderOptions,
}: SatteriPeleOptions = {}): MdastPluginDefinition {
  const prefix = renderOptions?.idPrefix ?? "satteri-pele";
  return defineMdastPlugin({
    name: "satteri-pele",

    // Parse the SVG as markup while keeping CSS braces literal.
    code(node, ctx) {
      if (!node.lang || !languages.includes(node.lang)) return;
      const state = (ctx.data["satteri-pele"] ??= { nextId: 0 });
      const { svg } = render(node.value, {
        ...renderOptions,
        idPrefix: `${prefix}-${state.nextId++}`,
      });
      return { raw: svg, mdxExpressions: false };
    },
  });
}
