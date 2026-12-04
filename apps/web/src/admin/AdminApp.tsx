import type { AdminMe } from "@ek/shared";
import { useEffect, useMemo, useState } from "react";
import "./admin.css";
import { type AdminApi, adminApi } from "./api.js";
import { ChapterPage } from "./ChapterPage.js";
import { ChaptersPage } from "./ChaptersPage.js";
import { errorMessage } from "./messages.js";

const CHAPTER = /^\/admin\/chapters\/(\d+)\/?$/;

function usePath(): [string, (path: string) => void] {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (next: string) => {
    window.history.pushState(null, "", next);
    setPath(next);
    window.scrollTo?.(0, 0);
  };
  return [path, go];
}

/** Admin panel (spec 7.2): /admin lists chapters, /admin/chapters/:id edits one. */
export default function AdminApp({ api: given }: { api?: AdminApi }) {
  const api = useMemo(() => given ?? adminApi(), [given]);
  const [path, go] = usePath();
  const [me, setMe] = useState<AdminMe | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.me().then(setMe, (e: unknown) => setError(errorMessage(e)));
  }, [api]);

  const chapterId = CHAPTER.exec(path)?.[1];
  return (
    <div className="admin">
      {me?.env === "dev" && (
        <div className="admin-dev" role="status">
          DEV — logowanie wyłączone
        </div>
      )}
      <header className="admin-header">
        <a
          href="/admin"
          className="admin-brand"
          onClick={(e) => {
            e.preventDefault();
            go("/admin");
          }}
        >
          EnglishKids · panel
        </a>
        {me && me.env !== "dev" && <span className="admin-me">{me.email}</span>}
      </header>
      {error ? (
        <p className="admin-error" role="alert">
          {error}
        </p>
      ) : chapterId ? (
        <ChapterPage key={chapterId} api={api} chapterId={Number(chapterId)} onBack={() => go("/admin")} />
      ) : (
        <ChaptersPage api={api} onOpen={(id) => go(`/admin/chapters/${id}`)} />
      )}
    </div>
  );
}
