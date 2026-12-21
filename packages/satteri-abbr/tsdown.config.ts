import { defineConfig } from "tsdown";

// The host provides Satteri at runtime.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  deps: {
    neverBundle: ["satteri"],
  },
});
