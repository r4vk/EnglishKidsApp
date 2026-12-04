import type { AdminWord, JobType } from "@ek/shared";
import { type ChangeEvent, useState } from "react";
import type { AdminApi } from "./api.js";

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

interface Props {
  word: AdminWord;
  isCover: boolean;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  api: AdminApi;
  act: (action: () => Promise<unknown>) => Promise<boolean>;
  onSetCover: () => void;
}

export function WordRow({ word: w, isCover, isFirst, isLast, busy, api, act, onSetCover }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(w.text ?? "");
  const [hint, setHint] = useState(w.aiHint ?? "");
  const [licence, setLicence] = useState({ license: "", author: "", sourceUrl: "" });
  const [open, setOpen] = useState(w.status !== "approved");
  const complete = w.imageUrl !== null && w.audioUrl !== null;
  const failed = w.jobs.filter((j) => j.status === "failed");
  const active = (type: JobType) => w.jobs.some((j) => j.type === type && j.status !== "failed");

  /** New AI output for this word. A new recording takes an approved word out of the exercises until approved again. */
  const regenerate =
    (start: (id: number) => Promise<unknown>, replacesRecording = false) =>
    () => {
      if (
        replacesRecording &&
        w.status === "approved" &&
        !window.confirm(`„${w.text}” zniknie z ćwiczeń do ponownego zatwierdzenia. Kontynuować?`)
      )
        return;
      void act(() => start(w.id));
    };

  const save = async () => {
    const textChanged = text.trim() !== (w.text ?? "");
    if (
      textChanged &&
      (w.audioUrl || w.status === "approved") &&
      !window.confirm(
        `Zmienić „${w.text}” na „${text.trim()}”? Słówko zniknie z ćwiczeń do ponownego zatwierdzenia, a nagranie zostanie usunięte.`,
      )
    )
      return;
    if (await act(() => api.updateWord(w.id, { text, aiHint: hint }))) setEditing(false);
  };

  const onFile = (upload: (file: File) => Promise<unknown>) => async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (file) await act(() => upload(file));
    input.value = "";
  };

  const play = () => {
    if (w.audioUrl) void new Audio(w.audioUrl).play().catch(() => {});
  };

  return (
    <li className="admin-card admin-word">
      {w.imageUrl ? <img className="admin-thumb" src={w.imageUrl} alt="" /> : <span className="admin-thumb" />}
      <div className="admin-card-main">
        {editing ? (
          <div className="admin-inline-form">
            <label>
              Słówko
              <input maxLength={40} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label>
              Podpowiedź dla AI (opcjonalnie)
              <input maxLength={200} value={hint} onChange={(e) => setHint(e.target.value)} />
            </label>
            <button type="button" className="admin-primary" disabled={busy || text.trim() === ""} onClick={save}>
              Zapisz
            </button>
            <button
              type="button"
              onClick={() => {
                setText(w.text ?? "");
                setHint(w.aiHint ?? "");
                setEditing(false);
              }}
            >
              Anuluj
            </button>
          </div>
        ) : (
          <div>
            <strong className="admin-word-text">{w.text}</strong>
            {w.aiHint && <span className="admin-hint"> ({w.aiHint})</span>}
          </div>
        )}
        <div className="admin-meta">
          <span
            className={`admin-badge admin-badge-${complete || w.status === "processing" || w.status === "failed" ? w.status : "pending"}`}
          >
            {statusLabel(w)}
          </span>
          {isCover && <span className="admin-badge admin-badge-cover">okładka</span>}
        </div>
        {failed.map((j) => (
          <p key={j.type} className="admin-error">
            {JOB_LABEL[j.type]}: {j.error ?? "nieznany błąd"}
          </p>
        ))}
      </div>
      <div className="admin-actions">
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
          <button type="button" onClick={play}>
            Odsłuchaj
          </button>
        )}
        {w.status !== "approved" && (
          <button
            type="button"
            className="admin-primary"
            disabled={busy || !complete || active("generate_audio")}
            title={
              !complete
                ? "Najpierw obrazek i nagranie"
                : active("generate_audio")
                  ? "Poczekaj na nową wymowę"
                  : undefined
            }
            onClick={() => act(() => api.approveWord(w.id))}
          >
            Zatwierdź
          </button>
        )}
        {!editing && (
          <button type="button" disabled={busy} onClick={() => setEditing(true)}>
            Zmień
          </button>
        )}
        {!isCover && w.imageUrl && (
          <button type="button" disabled={busy} onClick={onSetCover}>
            Ustaw jako okładkę
          </button>
        )}
        <button
          type="button"
          aria-label="Przesuń wyżej"
          disabled={busy || isFirst}
          onClick={() => act(() => api.moveWord(w.id, "up"))}
        >
          ↑
        </button>
        <button
          type="button"
          aria-label="Przesuń niżej"
          disabled={busy || isLast}
          onClick={() => act(() => api.moveWord(w.id, "down"))}
        >
          ↓
        </button>
        <button
          type="button"
          className="admin-danger"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Usunąć słówko „${w.text}”? Tego nie da się cofnąć.`))
              void act(() => api.deleteWord(w.id));
          }}
        >
          Usuń
        </button>
      </div>

      <details className="admin-media" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Obrazek i nagranie</summary>
        {w.image && (
          <p className="admin-licence">
            {w.image.license
              ? `Licencja: ${w.image.license}${w.image.author ? ` · autor: ${w.image.author}` : ""}`
              : "Bez licencji: obrazek nie trafi do „Autorów ilustracji”."}
          </p>
        )}
        {w.candidates.length > 0 && (
          <div className="admin-candidates">
            <span>Propozycje obrazków:</span>
            {w.candidates.map((cand, i) => (
              <button
                key={cand.id}
                type="button"
                className={`admin-candidate${cand.imageUrl === w.imageUrl ? " admin-candidate-chosen" : ""}`}
                disabled={busy}
                aria-label={`Propozycja ${i + 1}, ocena ${cand.score}${cand.reason ? `: ${cand.reason}` : ""}`}
                title={cand.reason ?? undefined}
                onClick={() => act(() => api.selectCandidate(w.id, cand.id))}
              >
                <img src={cand.imageUrl} alt="" />
              </button>
            ))}
          </div>
        )}
        <div className="admin-ai-actions">
          <button type="button" disabled={busy || active("find_images")} onClick={regenerate(api.searchImages)}>
            Szukaj obrazków ponownie
          </button>
          <button type="button" disabled={busy || active("generate_image")} onClick={regenerate(api.generateImage)}>
            Wygeneruj obrazek AI
          </button>
          <button
            type="button"
            disabled={busy || active("generate_audio")}
            onClick={regenerate(api.generateAudio, true)}
          >
            Wygeneruj wymowę ponownie
          </button>
        </div>
        <div className="admin-uploads">
          <fieldset>
            <legend>Własny obrazek</legend>
            <label>
              Licencja
              <input
                maxLength={100}
                placeholder="np. CC BY 4.0 (puste = bez wpisu w autorach)"
                value={licence.license}
                onChange={(e) => setLicence({ ...licence, license: e.target.value })}
              />
            </label>
            <label>
              Autor
              <input
                maxLength={200}
                value={licence.author}
                onChange={(e) => setLicence({ ...licence, author: e.target.value })}
              />
            </label>
            <label>
              Źródło (link)
              <input
                type="url"
                maxLength={500}
                placeholder="https://…"
                value={licence.sourceUrl}
                onChange={(e) => setLicence({ ...licence, sourceUrl: e.target.value })}
              />
            </label>
            <label className="admin-file">
              Wgraj obrazek
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={onFile((file) => api.uploadImage(w.id, file, licence))}
              />
            </label>
          </fieldset>
          <fieldset>
            <legend>Wymowa</legend>
            <label className="admin-file">
              Wgraj nagranie (MP3)
              <input
                type="file"
                accept="audio/mpeg,.mp3"
                disabled={busy}
                onChange={onFile((file) => api.uploadAudio(w.id, file))}
              />
            </label>
          </fieldset>
        </div>
      </details>
    </li>
  );
}
