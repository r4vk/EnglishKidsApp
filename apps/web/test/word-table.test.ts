import { describe, expect, test } from "vitest";
import { emptyRows, filledRows, pasteRows } from "../src/admin/word-table.js";

describe("word table logic", () => {
  test("pasteRows splits lines, ignores a trailing newline and handles CRLF", () => {
    expect(pasteRows(emptyRows(2), 0, "pl", "kot\r\npies\r\nryba\r\n")).toEqual([
      { pl: "kot", en: "" },
      { pl: "pies", en: "" },
      { pl: "ryba", en: "" },
    ]);
  });

  test("pasteRows with tabs fills both columns", () => {
    expect(pasteRows(emptyRows(1), 0, "pl", "kot\tcat\npies\tdog")).toEqual([
      { pl: "kot", en: "cat" },
      { pl: "pies", en: "dog" },
    ]);
    expect(pasteRows(emptyRows(1), 0, "en", "cat\tkot")).toEqual([{ pl: "", en: "cat" }]);
  });

  test("pasteRows into the second row keeps the first", () => {
    const rows = [
      { pl: "kot", en: "" },
      { pl: "", en: "" },
    ];
    expect(pasteRows(rows, 1, "en", "dog\nfish")).toEqual([
      { pl: "kot", en: "" },
      { pl: "", en: "dog" },
      { pl: "", en: "fish" },
    ]);
  });

  test("filledRows trims and drops blank rows", () => {
    expect(
      filledRows([
        { pl: " kot ", en: "" },
        { pl: "  ", en: " " },
        { pl: "", en: "dog" },
        { pl: "ryba", en: "fish" },
      ]),
    ).toEqual([{ pl: "kot" }, { en: "dog" }, { pl: "ryba", en: "fish" }]);
  });
});
