import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

test("pictures do not open the iOS long-press menu", () => {
  const css = readFileSync(resolve(__dirname, "../src/ui/theme.css"), "utf8");
  const img = /(^|\n)img\s*\{([^}]*)\}/.exec(css);
  expect(img?.[2]).toContain("-webkit-touch-callout: none");
});
