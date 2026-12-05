import type { AdminChapterDetail, AdminChapterSummary, AdminWord } from "@ek/shared";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AiBanner } from "./AiBanner.js";
import type { AdminApi } from "./api.js";
import { InvisibleNote, STATUS_LABEL } from "./ChaptersPage.js";
import { errorMessage } from "./messages.js";
import { publishBlocker } from "./publish.js";
import { ReviewOne } from "./ReviewOne.js";
import { nextQueue } from "./review.js";
import { chapterName, WordRow } from "./WordRow.js";
import { WordTable } from "./WordTable.js";

const POLL_MS = 3000;

type Group = "review" | "working" | "approved";
const GROUP_LABEL: Record<Group, string> = {
  review: "Do sprawdzenia",
  working: "W toku i błędy",
  approved: "Zatwierdzone",
};
const groupOf = (w: AdminWord): Group =>
  w.status === "approved" ? "approved" : w.status === "needs_review" ? "review" : "working";

/** One chapter: its words, their pictures and recordings, approval and order (spec 7.2). */
export function ChapterPage({ api, chapterId, onBack }: { api: AdminApi; chapterId: number; onBack: () => void }) {
  const [chapter, setChapter] = useState<AdminChapterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ number: string; title: string } | null>(null);
  // Which word shows its details, and which groups are open: page state, so a refresh never folds them.
  // The open word stays in the group it was opened in, so a status change on refresh does not move it away
  // (and drop what the admin was typing) until it is closed.
  const [expanded, setExpanded] = useState<{ id: number; group: Group } | null>(null);
  const [groupOpen, setGroupOpen] = useState<Record<Group, boolean>>({ review: false, working: true, approved: false });
  // Words waiting for a look, shown one at a time; `reviewing` stays true once there was something to look at.
  const [queue, setQueue] = useState<number[]>([]);
  const [reviewing, setReviewing] = useState(false);
  // Other chapters, for moving a word added to the wrong one; and what the last move did.
  const [allChapters, setAllChapters] = useState<AdminChapterSummary[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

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
  useEffect(() => {
    api
      .chapters()
      .then(setAllChapters)
      .catch(() => {}); // without the list, only "move to chapter" is unavailable
  }, [api]);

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
      setNotice(null);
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

  useEffect(() => {
    if (chapter) setQueue((q) => nextQueue(q, chapter.words, []));
  }, [chapter]);
  useEffect(() => {
    if (queue.length > 0) setReviewing(true);
  }, [queue.length]);

  const approve = async (id: number) => {
    if (await act(() => api.approveWord(id))) setQueue((q) => q.filter((x) => x !== id));
  };
  const skip = (id: number) => setQueue((q) => (chapter ? nextQueue(q, chapter.words, [id]) : q));

  /** The table saved a list: show the new words and the AI budget as they are now. */
  const onSaved = useCallback(() => {
    load().catch((e: unknown) => setError(errorMessage(e)));
    setAiRefresh((n) => n + 1);
  }, [load]);

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renaming) return;
    const body = { number: Number(renaming.number), title: renaming.title };
    if (await act(() => api.updateChapter(chapterId, body))) setRenaming(null);
  };

  const others = allChapters.filter((c) => c.id !== chapterId);
  const moveTo = async (w: AdminWord, to: number) => {
    const dest = others.find((c) => c.id === to);
    if (dest && (await act(() => api.moveWordToChapter(w.id, to))))
      setNotice(`„${w.text ?? w.textPl ?? ""}” jest teraz w rozdziale ${chapterName(dest)}.`);
  };

  const current = chapter?.words.find((w) => w.id === queue[0]) ?? null;
  const blocker = chapter ? publishBlocker(chapter.visibleCount) : null;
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
      {notice && (
        <p className="admin-notice" role="status">
          {notice}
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
                  disabled={busy || blocker !== null}
                  onClick={() => act(() => api.setChapterStatus(chapterId, "published"))}
                >
                  Opublikuj
                </button>
                {blocker && <span className="admin-blocker">{blocker}</span>}
              </>
            )}
          </div>

          {current ? (
            <ReviewOne
              word={current}
              position={1}
              total={queue.length}
              busy={busy}
              api={api}
              act={act}
              onApprove={() => approve(current.id)}
              onSkip={() => skip(current.id)}
            />
          ) : (
            reviewing && (
              <section className="admin-review admin-review-done" aria-label="Przegląd">
                <p>
                  <strong>Wszystko sprawdzone</strong>
                </p>
                {chapter.status !== "published" &&
                  (blocker ? (
                    <span className="admin-blocker">{blocker}</span>
                  ) : (
                    <button
                      type="button"
                      className="admin-primary"
                      disabled={busy}
                      onClick={() => act(() => api.setChapterStatus(chapterId, "published"))}
                    >
                      Opublikuj rozdział
                    </button>
                  ))}
              </section>
            )
          )}

          <WordTable api={api} chapterId={chapterId} startOpen={chapter.words.length === 0} onSaved={onSaved} />

          {chapter.words.length === 0 ? (
            <p>Ten rozdział nie ma jeszcze słówek.</p>
          ) : (
            (["review", "working", "approved"] as const).map((group) => {
              const placeOf = (w: AdminWord) => (expanded?.id === w.id ? expanded.group : groupOf(w));
              const list = chapter.words.map((w, i) => ({ w, i })).filter(({ w }) => placeOf(w) === group);
              if (list.length === 0) return null;
              return (
                <details
                  key={group}
                  className="admin-group"
                  open={groupOpen[group]}
                  onToggle={(e) => {
                    const open = e.currentTarget.open;
                    setGroupOpen((g) => (g[group] === open ? g : { ...g, [group]: open }));
                  }}
                >
                  <summary>
                    {GROUP_LABEL[group]} ({list.length})
                  </summary>
                  <ul className="admin-list">
                    {list.map(({ w, i }) => (
                      <WordRow
                        key={w.id}
                        word={w}
                        expanded={expanded?.id === w.id}
                        onToggle={() => setExpanded((e) => (e?.id === w.id ? null : { id: w.id, group }))}
                        isCover={w.id === coverId}
                        isFirst={i === 0}
                        isLast={i === chapter.words.length - 1}
                        busy={busy}
                        api={api}
                        act={act}
                        onSetCover={() => act(() => api.updateChapter(chapterId, { coverWordId: w.id }))}
                        others={others}
                        onMoveTo={(to) => void moveTo(w, to)}
                      />
                    ))}
                  </ul>
                </details>
              );
            })
          )}
        </>
      )}
    </main>
  );
}
