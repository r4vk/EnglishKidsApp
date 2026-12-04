import type { AdminChapterDetail } from "@ek/shared";
import { useEffect, useState } from "react";
import type { AdminApi } from "./api.js";
import { errorMessage } from "./messages.js";

export function ChapterPage({ api, chapterId, onBack }: { api: AdminApi; chapterId: number; onBack: () => void }) {
  const [chapter, setChapter] = useState<AdminChapterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.chapter(chapterId).then(setChapter, (e: unknown) => setError(errorMessage(e)));
  }, [api, chapterId]);
  return (
    <main>
      <button type="button" className="admin-link" onClick={onBack}>
        ← Rozdziały
      </button>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {chapter && (
        <h1>
          Rozdział {chapter.number} · {chapter.title}
        </h1>
      )}
    </main>
  );
}
