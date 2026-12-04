import type { AdminWord } from "@ek/shared";
import { useEffect, useState } from "react";
import type { AdminApi } from "./api.js";
import { ImageInfo, InfoButton } from "./InfoButton.js";
import { type Act, WordDetails } from "./WordDetails.js";
import { playRecording } from "./WordRow.js";

interface Props {
  word: AdminWord;
  position: number;
  total: number;
  busy: boolean;
  api: AdminApi;
  act: Act;
  onApprove: () => void;
  onSkip: () => void;
}

/** One word to check: a big picture, its recording (played once on arrival), and approve / fix / skip (spec 7.3). */
export function ReviewOne({ word: w, position, total, busy, api, act, onApprove, onSkip }: Props) {
  const [fixing, setFixing] = useState(false);
  const recording = w.jobs.some((j) => j.type === "generate_audio" && j.status !== "failed");
  const complete = w.text !== null && w.imageUrl !== null && w.audioUrl !== null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new word is played once; a refresh of it is not
  useEffect(() => {
    setFixing(false);
    playRecording(w.audioUrl);
  }, [w.id]);

  return (
    <section className="admin-review" aria-label={`Do sprawdzenia: ${position} z ${total}`}>
      <p className="admin-review-count">
        Do sprawdzenia: {position} z {total}
      </p>
      <div className="admin-review-card">
        {w.imageUrl && <img className="admin-review-img" src={w.imageUrl} alt={w.text ?? ""} />}
        <div className="admin-review-words">
          <h3 lang="en">{w.text}</h3>
          {w.textPl && <p className="admin-word-pl">{w.textPl}</p>}
          <div className="admin-review-tools">
            <button
              type="button"
              className="admin-icon"
              aria-label="Odsłuchaj"
              onClick={() => playRecording(w.audioUrl)}
            >
              ▶
            </button>
            {w.image && (
              <InfoButton label="O obrazku">
                <ImageInfo {...w.image} />
              </InfoButton>
            )}
          </div>
          <div className="admin-review-actions">
            <button
              type="button"
              className="admin-primary"
              disabled={busy || recording || !complete}
              onClick={onApprove}
            >
              Zatwierdź
            </button>
            <button type="button" aria-expanded={fixing} disabled={busy} onClick={() => setFixing((f) => !f)}>
              Popraw
            </button>
            <button type="button" disabled={busy || total < 2} onClick={onSkip}>
              Pomiń
            </button>
          </div>
        </div>
      </div>
      {fixing && <WordDetails word={w} busy={busy} api={api} act={act} showApprove={false} />}
    </section>
  );
}
