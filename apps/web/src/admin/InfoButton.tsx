import type { AssetSource } from "@ek/shared";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

/**
 * A small ⓘ that opens a bubble on tap (an iPad has no hover). Esc, a tap outside or a second tap closes it.
 * Details that are stored but rarely needed (licence, author, AI score) live here instead of on the page.
 */
export function InfoButton({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent | MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <span className="admin-info" ref={box}>
      <button
        type="button"
        className="admin-info-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        i
      </button>
      {open && (
        <span className="admin-info-bubble" role="dialog" aria-label={label} id={id}>
          {children}
        </span>
      )}
    </span>
  );
}

const SOURCE_LABEL: Record<AssetSource, string> = {
  openverse: "Openverse",
  wikimedia: "Wikimedia Commons",
  generated: "wygenerowany przez AI",
  upload: "wgrany przez Ciebie",
  tts: "nagranie AI",
  seed: "przykładowe dane",
};

export function ImageInfo({
  source,
  license,
  author,
  sourceUrl,
  score,
  reason,
}: {
  source: AssetSource;
  license: string | null;
  author: string | null;
  sourceUrl: string | null;
  score?: number;
  reason?: string | null;
}) {
  return (
    <dl className="admin-info-list">
      <dt>Skąd</dt>
      <dd>
        <span>{SOURCE_LABEL[source]}</span>
        {sourceUrl && (
          <>
            {" · "}
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
              źródło
            </a>
          </>
        )}
      </dd>
      {source !== "generated" && (
        <>
          <dt>Licencja</dt>
          <dd>{license ?? "brak (nie trafi do „Autorów ilustracji”)"}</dd>
        </>
      )}
      {author && (
        <>
          <dt>Autor</dt>
          <dd>{author}</dd>
        </>
      )}
      {score !== undefined && (
        <>
          <dt>Ocena AI</dt>
          <dd>{reason ? `${score}/10 — ${reason}` : `${score}/10`}</dd>
        </>
      )}
    </dl>
  );
}
