import type { AdminChapterDetail } from "@ek/shared";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AiBanner } from "./AiBanner.js";
import type { AdminApi } from "./api.js";
import { InvisibleNote, STATUS_LABEL } from "./ChaptersPage.js";
import { errorMessage } from "./messages.js";
import { publishBlocker } from "./publish.js";
import { WordRow } from "./WordRow.js";

const POLL_MS = 3000;

/** One chapter: its words, their pictures and recordings, approval and order (spec 7.2). */
export function ChapterPage({ api, chapterId, onBack }: { api: AdminApi; chapterId: number; onBack: () => void }) {
  const [chapter, setChapter] = useState<AdminChapterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [renaming, setRenaming] = useState<{ number: string; title: string } | null>(null);

  // Each load gets a number; only the newest answer is shown, so a slow poll cannot undo a later action's result.
  const loads = useRef(0);
  const [aiRefresh, setAiRefresh] = useState(0);
  const load = useCallback(() => {
    const mine = ++loads.current;
    return api.chapter(chapterId).then((c) => {
      if (mine === loads.current) setChapter(c);
    });
  }, [api, chapterId]);

  useEffect(() => {
    load().catch((e: unknown) => setError(errorMessage(e)));
  }, [load]);

  // While the worker is busy with any word, look again every few seconds.
  const working = chapter?.words.some((w) => w.jobs.some((j) => j.status !== "failed")) ?? false;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each fresh chapter arms the next refresh
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => {
      load().catch(() => {}); // a missed refresh is retried on the next one
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [working, chapter, load]);

  /** Runs a change, then shows the chapter as the server has it now. */
  const act = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await load();
        setAiRefresh((n) => n + 1); // the action may have queued paid work: show the budget as it is now
        return true;
      } catch (e) {
        setError(errorMessage(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await act(() => api.addWord(chapterId, { text, aiHint: hint }))) {
      setText("");
      setHint("");
    }
  };

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renaming) return;
    const body = { number: Number(renaming.number), title: renaming.title };
    if (await act(() => api.updateChapter(chapterId, body))) setRenaming(null);
  };

  const coverId = chapter?.coverWordId ?? chapter?.words.find((w) => w.imageUrl)?.id ?? null;

  return (
    <main>
      <button type="button" className="admin-link" onClick={onBack}>
        ← Rozdziały
      </button>
      <AiBanner api={api} refreshKey={aiRefresh} />
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {chapter && (
        <>
          {renaming ? (
            <form className="admin-form admin-rename" onSubmit={rename}>
              <label>
                Numer
                <input
                  type="number"
                  min={1}
                  max={999}
                  required
                  value={renaming.number}
                  onChange={(e) => setRenaming({ ...renaming, number: e.target.value })}
                />
              </label>
              <label>
                Tytuł
                <input
                  required
                  maxLength={60}
                  value={renaming.title}
                  onChange={(e) => setRenaming({ ...renaming, title: e.target.value })}
                />
              </label>
              <button type="submit" className="admin-primary" disabled={busy}>
                Zapisz nazwę
              </button>
              <button type="button" onClick={() => setRenaming(null)}>
                Anuluj
              </button>
            </form>
          ) : (
            <div className="admin-title-row">
              <h1>
                Rozdział {chapter.number} · {chapter.title}
              </h1>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRenaming({ number: String(chapter.number), title: chapter.title })}
              >
                Zmień nazwę rozdziału
              </button>
            </div>
          )}
          <div className="admin-meta admin-chapter-meta">
            <span className={`admin-badge admin-badge-${chapter.status}`}>{STATUS_LABEL[chapter.status]}</span>
            <span>
              {chapter.visibleCount} z {chapter.wordCount} słówek widocznych dla dzieci
            </span>
            <InvisibleNote chapter={chapter} />
            {chapter.status === "published" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(() => api.setChapterStatus(chapterId, "hidden"))}
              >
                Ukryj
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="admin-primary"
                  disabled={busy || publishBlocker(chapter.visibleCount) !== null}
                  onClick={() => act(() => api.setChapterStatus(chapterId, "published"))}
                >
                  Opublikuj
                </button>
                {publishBlocker(chapter.visibleCount) && (
                  <span className="admin-blocker">{publishBlocker(chapter.visibleCount)}</span>
                )}
              </>
            )}
          </div>

          {chapter.words.length === 0 ? (
            <p>Ten rozdział nie ma jeszcze słówek.</p>
          ) : (
            <ul className="admin-list">
              {chapter.words.map((w, i) => (
                <WordRow
                  key={w.id}
                  word={w}
                  isCover={w.id === coverId}
                  isFirst={i === 0}
                  isLast={i === chapter.words.length - 1}
                  busy={busy}
                  api={api}
                  act={act}
                  onSetCover={() => act(() => api.updateChapter(chapterId, { coverWordId: w.id }))}
                />
              ))}
            </ul>
          )}

          <form className="admin-form" onSubmit={add}>
            <h2>Nowe słówko</h2>
            <label>
              Słówko
              <input required maxLength={40} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label>
              Podpowiedź dla AI (opcjonalnie)
              <input
                maxLength={200}
                placeholder="np. bat = zwierzę"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
            </label>
            <button type="submit" className="admin-primary" disabled={busy}>
              Dodaj słówko
            </button>
          </form>
        </>
      )}
    </main>
  );
}
