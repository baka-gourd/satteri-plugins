import { markdownToHtml, mdxToJs } from "satteri";
import { render } from "pele";
import { expect, test, vi } from "vitest";
import { pele } from "./index.js";

vi.mock("pele", { spy: true });

const diagram = "~~~mermaid\ngraph TD; A-->B\n~~~";
const options = { mdastPlugins: [pele({ renderOptions: { idPrefix: "demo" } })] };

// Reuse the same plugin to verify that identifiers are scoped to a document.
test("assigns distinct diagram prefixes and resets them on the next document", async () => {
  vi.mocked(render).mockClear();
  const { html } = await markdownToHtml(`${diagram}\n\n${diagram}`, options);
  expect(html.match(/<svg\b/g)).toHaveLength(2);
  await markdownToHtml(diagram, options);

  // Simple flowcharts do not emit prefixed SVG markers.
  const prefixes = vi.mocked(render).mock.calls.map(([, settings]) => settings?.idPrefix);
  expect(prefixes).toEqual(["demo-0", "demo-1", "demo-0"]);
});

test("compiles SVG styles in MDX and leaves other fences alone", async () => {
  const { code } = await mdxToJs(diagram, options);
  expect(code).toContain("pele-flowchart");
  const source = diagram.replace("mermaid", "text");
  expect(await markdownToHtml(source, options)).toEqual(await markdownToHtml(source));
});
