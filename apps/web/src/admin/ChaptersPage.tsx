import type { AdminChapterSummary } from "@ek/shared";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AiBanner } from "./AiBanner.js";
import type { AdminApi } from "./api.js";
import { errorMessage } from "./messages.js";
import { publishBlocker } from "./publish.js";

export const STATUS_LABEL: Record<AdminChapterSummary["status"], string> = {
  draft: "szkic",
  published: "opublikowany",
  hidden: "ukryty",
};

/** Children see a published chapter only with at least 2 visible words (visibility.ts on the server). */
export function InvisibleNote({ chapter }: { chapter: Pick<AdminChapterSummary, "status" | "visibleCount"> }) {
  if (chapter.status !== "published" || chapter.visibleCount >= 2) return null;
  return <span className="admin-warning">Dzieci go nie widzą: potrzeba co najmniej 2 zatwierdzonych słówek.</span>;
}

export function ChaptersPage({ api, onOpen }: { api: AdminApi; onOpen: (id: number) => void }) {
  const [list, setList] = useState<AdminChapterSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const chapters = await api.chapters();
    setList(chapters);
    return chapters;
  }, [api]);

  useEffect(() => {
    load().then(
      (chapters) => setNumber((n) => n || String(Math.max(0, ...chapters.map((c) => c.number)) + 1)),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.createChapter({ number: Number(number), title });
      onOpen(created.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main>
      <h1>Rozdziały</h1>
      <AiBanner api={api} showSpending />
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {list === null ? (
        !error && <p>Ładuję…</p>
      ) : list.length === 0 ? (
        <p>Nie ma jeszcze rozdziałów. Dodaj pierwszy poniżej.</p>
      ) : (
        <ul className="admin-list">
          {list.map((ch) => (
            <li key={ch.id} className="admin-card">
              {ch.coverImageUrl ? (
                <img className="admin-thumb" src={ch.coverImageUrl} alt="" />
              ) : (
                <span className="admin-thumb" />
              )}
              <div className="admin-card-main">
                <a
                  href={`/admin/chapters/${ch.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onOpen(ch.id);
                  }}
                >
                  Rozdział {ch.number} · {ch.title}
                </a>
                <div className="admin-meta">
                  <span className={`admin-badge admin-badge-${ch.status}`}>{STATUS_LABEL[ch.status]}</span>
                  <span>
                    {ch.visibleCount} z {ch.wordCount} słówek widocznych
                  </span>
                  <InvisibleNote chapter={ch} />
                </div>
              </div>
              <div className="admin-actions">
                {ch.status === "published" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => api.setChapterStatus(ch.id, "hidden"))}
                  >
                    Ukryj
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy || publishBlocker(ch.visibleCount) !== null}
                      onClick={() => run(() => api.setChapterStatus(ch.id, "published"))}
                    >
                      Opublikuj
                    </button>
                    {publishBlocker(ch.visibleCount) && (
                      <span className="admin-blocker">{publishBlocker(ch.visibleCount)}</span>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="admin-danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Usunąć rozdział ${ch.number} „${ch.title}” razem ze słówkami? Tego nie da się cofnąć.`,
                      )
                    )
                      void run(() => api.deleteChapter(ch.id));
                  }}
                >
                  Usuń
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="admin-form" onSubmit={create}>
        <h2>Nowy rozdział</h2>
        <label>
          Numer
          <input type="number" min={1} max={999} required value={number} onChange={(e) => setNumber(e.target.value)} />
        </label>
        <label>
          Tytuł
          <input required maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          Dodaj rozdział
        </button>
      </form>
    </main>
  );
}
