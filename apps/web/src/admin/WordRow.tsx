import type { AdminWord, JobType } from "@ek/shared";
import type { AdminApi } from "./api.js";
import { ImageInfo, InfoButton, Popover } from "./InfoButton.js";
import { type Act, WordDetails } from "./WordDetails.js";

const JOB_LABEL: Record<JobType, string> = {
  find_images: "Szukanie obrazków",
  generate_image: "Generowanie obrazka",
  generate_audio: "Generowanie wymowy",
  translate: "Tłumaczenie",
};

function statusLabel(w: AdminWord): string {
  if (w.status === "processing") return "w toku…";
  if (w.status === "failed") return "błąd";
  if (w.status === "pending" || !w.imageUrl || !w.audioUrl) {
    if (!w.imageUrl && !w.audioUrl) return "brak obrazka i nagrania";
    if (!w.imageUrl) return "brak obrazka";
    if (!w.audioUrl) return "brak nagrania";
  }
  return {
    pending: "brak",
    processing: "w toku…",
    needs_review: "do zatwierdzenia",
    approved: "zatwierdzone",
    failed: "błąd",
  }[w.status];
}

export function playRecording(url: string | null): void {
  if (!url) return;
  // A browser may refuse to play before the first tap; older engines return nothing from play().
  new Audio(url).play()?.catch(() => {});
}

interface Props {
  word: AdminWord;
  expanded: boolean;
  onToggle: () => void;
  isCover: boolean;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  api: AdminApi;
  act: Act;
  onSetCover: () => void;
}

/**
 * One word as a single line: picture, English · Polish, status, ▶, ⓘ and ⋯. Tapping the line opens its details;
 * rarely used actions (cover, order, delete) wait in the ⋯ menu.
 */
export function WordRow({ word: w, expanded, onToggle, isCover, isFirst, isLast, busy, api, act, onSetCover }: Props) {
  const complete = w.imageUrl !== null && w.audioUrl !== null;
  const failed = w.jobs.filter((j) => j.status === "failed");
  const translating = w.jobs.some((j) => j.type === "translate" && j.status !== "failed");
  const name = w.text ?? w.textPl ?? "";
  const badge = complete || w.status === "processing" || w.status === "failed" ? w.status : "pending";

  return (
    <li className={`admin-card admin-word${expanded ? " admin-word-open" : ""}`}>
      <div className="admin-word-line">
        <button
          type="button"
          className="admin-word-toggle"
          aria-label={`Szczegóły słówka ${name}`}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {w.imageUrl ? <img className="admin-thumb" src={w.imageUrl} alt="" /> : <span className="admin-thumb" />}
          <span className="admin-word-names">
            <strong className="admin-word-text">
              {w.text ?? <em>{translating ? "tłumaczę…" : "bez angielskiego"}</em>}
            </strong>
            {w.textPl && <span className="admin-word-pl">{w.textPl}</span>}
          </span>
          <span className={`admin-badge admin-badge-${badge}`}>{statusLabel(w)}</span>
          {isCover && <span className="admin-badge admin-badge-cover">okładka</span>}
        </button>
        <span className="admin-word-tools">
          {failed.length > 0 && (
            <button
              type="button"
              className="admin-primary"
              disabled={busy}
              onClick={() => act(() => api.retryWord(w.id))}
            >
              Ponów
            </button>
          )}
          {w.audioUrl && (
            <button
              type="button"
              className="admin-icon"
              aria-label="Odsłuchaj"
              onClick={() => playRecording(w.audioUrl)}
            >
              ▶
            </button>
          )}
          {w.image && (
            <InfoButton label="O obrazku">
              <ImageInfo {...w.image} />
            </InfoButton>
          )}
          <Popover label="Więcej" buttonText="⋯" className="admin-icon" role="menu">
            {(close) => (
              <span className="admin-menu">
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy || isCover || !w.imageUrl}
                  onClick={() => {
                    close();
                    onSetCover();
                  }}
                >
                  Ustaw jako okładkę
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy || isFirst}
                  onClick={() => {
                    close();
                    void act(() => api.moveWord(w.id, "up"));
                  }}
                >
                  Przesuń wyżej
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy || isLast}
                  onClick={() => {
                    close();
                    void act(() => api.moveWord(w.id, "down"));
                  }}
                >
                  Przesuń niżej
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="admin-danger"
                  disabled={busy}
                  onClick={() => {
                    close();
                    if (window.confirm(`Usunąć słówko „${name}”? Tego nie da się cofnąć.`))
                      void act(() => api.deleteWord(w.id));
                  }}
                >
                  Usuń
                </button>
              </span>
            )}
          </Popover>
        </span>
      </div>
      {failed.map((j) => (
        <p key={j.type} className="admin-error">
          {JOB_LABEL[j.type]}: {j.error ?? "nieznany błąd"}
        </p>
      ))}
      {expanded && <WordDetails word={w} busy={busy} api={api} act={act} />}
    </li>
  );
}
