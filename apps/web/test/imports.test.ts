import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

test("the children's app imports only the public API from @ek/shared", () => {
  const src = resolve(__dirname, "../src");
  const offenders = sources(src)
    .filter((f) => !f.startsWith(join(src, "admin")))
    .filter((f) => /from "@ek\/shared"/.test(readFileSync(f, "utf8")));
  expect(offenders).toEqual([]);
});
