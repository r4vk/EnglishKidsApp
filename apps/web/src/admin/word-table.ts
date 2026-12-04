import type { WordRowInput } from "@ek/shared";

// The admin's table of new words: Polish on the left, English on the right, either or both per row.

export type TableRow = { pl: string; en: string };
export type Column = keyof TableRow;

const COLUMNS: Column[] = ["pl", "en"];

export const emptyRows = (n: number): TableRow[] => Array.from({ length: n }, () => ({ pl: "", en: "" }));

/**
 * Pasted text from Notes or a spreadsheet: one word per line, filling rows from `at` down (adding rows as needed).
 * A tab moves to the next column to the right, so two pasted spreadsheet columns fill both; extra columns are dropped.
 */
export function pasteRows(rows: TableRow[], at: number, column: Column, text: string): TableRow[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const out = rows.map((r) => ({ ...r }));
  const first = COLUMNS.indexOf(column);
  lines.forEach((line, i) => {
    const row = out[at + i] ?? { pl: "", en: "" };
    out[at + i] = row;
    line.split("\t").forEach((cell, j) => {
      const col = COLUMNS[first + j];
      if (col) row[col] = cell.trim();
    });
  });
  return out;
}

/** What gets saved: trimmed, blank rows left out, an empty column sent as missing. */
export function filledRows(rows: TableRow[]): WordRowInput[] {
  return rows.flatMap((r) => {
    const pl = r.pl.trim();
    const en = r.en.trim();
    if (!pl && !en) return [];
    return [{ ...(pl ? { pl } : {}), ...(en ? { en } : {}) }];
  });
}
