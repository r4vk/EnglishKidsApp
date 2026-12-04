import { MAX_BATCH_ROWS } from "@ek/shared";
import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { AdminApi } from "./api.js";
import { errorMessage } from "./messages.js";
import { type Column, emptyRows, filledRows, pasteRows, type TableRow } from "./word-table.js";

const START_ROWS = 5;
const COLUMN_LABEL: Record<Column, string> = { pl: "polski", en: "angielski" };

/**
 * New words as a simple table: Polish, English or both per row, saved as one list. The AI then works on every word
 * in the background. The rows live here, so the chapter's refresh (polling) never touches what is being typed.
 */
export function WordTable({
  api,
  chapterId,
  startOpen,
  onSaved,
}: {
  api: AdminApi;
  chapterId: number;
  startOpen: boolean;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [rows, setRows] = useState<TableRow[]>(() => emptyRows(START_ROWS));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [focus, setFocus] = useState<{ row: number; col: Column } | null>(null);

  useEffect(() => {
    if (!focus) return;
    inputs.current.get(`${focus.row}:${focus.col}`)?.focus();
    setFocus(null);
  }, [focus]);

  const filled = filledRows(rows);
  const tooMany = filled.length > MAX_BATCH_ROWS;

  const setCell = (i: number, col: Column, value: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [col]: value } : r)));

  const onKeyDown = (i: number, col: Column) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (i === rows.length - 1) setRows((rs) => [...rs, { pl: "", en: "" }]);
    setFocus({ row: i + 1, col });
  };

  const onPaste = (i: number, col: Column) => (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain") || e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text)) return; // a single word pastes normally
    e.preventDefault();
    setRows((rs) => pasteRows(rs, i, col, text));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.addWords(chapterId, filled);
      setRows(emptyRows(START_ROWS));
      setOpen(false);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button type="button" className="admin-add-words" onClick={() => setOpen(true)}>
        + Dodaj słówka
      </button>
    );

  return (
    <section className="admin-card admin-word-table">
      <h2>Nowe słówka</h2>
      <p className="admin-meta">
        W każdym wierszu wpisz słówko po polsku, po angielsku albo w obu językach. Brakujące uzupełni AI. Możesz wkleić
        listę z Notatek lub Excela.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">polski</th>
            <th scope="col">angielski</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity of their own
            <tr key={i}>
              {(["pl", "en"] as const).map((col) => (
                <td key={col}>
                  <input
                    ref={(el) => {
                      if (el) inputs.current.set(`${i}:${col}`, el);
                      else inputs.current.delete(`${i}:${col}`);
                    }}
                    aria-label={`${COLUMN_LABEL[col]}, wiersz ${i + 1}`}
                    maxLength={40}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    lang={col}
                    value={r[col]}
                    onChange={(e) => setCell(i, col, e.target.value)}
                    onKeyDown={onKeyDown(i, col)}
                    onPaste={onPaste(i, col)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {tooMany && <p className="admin-warning">Naraz można zapisać najwyżej {MAX_BATCH_ROWS} słówek.</p>}
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <div className="admin-actions">
        <button
          type="button"
          className="admin-primary"
          disabled={busy || filled.length === 0 || tooMany}
          onClick={save}
        >
          Zapisz listę ({filled.length})
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>
          Zwiń
        </button>
      </div>
    </section>
  );
}
