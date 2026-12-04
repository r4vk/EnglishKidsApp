import type { AdminWord, JobType, WordUpdate } from "@ek/shared";
import { type ChangeEvent, useState } from "react";
import type { AdminApi } from "./api.js";
import { ImageInfo, InfoButton } from "./InfoButton.js";

export type Act = (action: () => Promise<unknown>) => Promise<boolean>;

type Edits = { en?: string; pl?: string; hint?: string };

/**
 * The fields the admin typed into, where they differ from the word now. Fields not touched follow the word, so a
 * translation that arrives while the form is open is shown and never sent back as a change.
 */
function changes(w: AdminWord, e: Edits): WordUpdate {
  const body: WordUpdate = {};
  if (e.en !== undefined && e.en.trim() !== (w.text ?? "")) body.text = e.en.trim();
  if (e.pl !== undefined && e.pl.trim() !== (w.textPl ?? "")) body.textPl = e.pl.trim();
  if (e.hint !== undefined && e.hint.trim() !== (w.aiHint ?? "")) body.aiHint = e.hint.trim();
  return body;
}

/** Everything about one word that is needed only now and then: text, pictures, recording, own files (spec 7.2). */
export function WordDetails({
  word: w,
  busy,
  api,
  act,
  showApprove = true,
}: {
  word: AdminWord;
  busy: boolean;
  api: AdminApi;
  act: Act;
  /** The review card has its own Zatwierdź. */
  showApprove?: boolean;
}) {
  const [edits, setEdits] = useState<Edits>({});
  const [licence, setLicence] = useState({ license: "", author: "", sourceUrl: "" });
  const complete = w.imageUrl !== null && w.audioUrl !== null && w.text !== null;
  const active = (type: JobType) => w.jobs.some((j) => j.type === type && j.status !== "failed");
  const name = w.text ?? w.textPl ?? "";
  const body = changes(w, edits);
  const dirty = Object.keys(body).length > 0;

  /** New AI output for this word. A new recording takes an approved word out of the exercises until approved again. */
  const regenerate =
    (start: (id: number) => Promise<unknown>, replacesRecording = false) =>
    () => {
      if (
        replacesRecording &&
        w.status === "approved" &&
        !window.confirm(`„${name}” zniknie z ćwiczeń do ponownego zatwierdzenia. Kontynuować?`)
      )
        return;
      void act(() => start(w.id));
    };

  const save = async () => {
    if (
      body.text !== undefined &&
      w.text !== null &&
      (w.audioUrl || w.status === "approved") &&
      !window.confirm(
        `Zmienić „${w.text}” na „${body.text}”? Słówko zniknie z ćwiczeń do ponownego zatwierdzenia, a nagranie zostanie usunięte.`,
      )
    )
      return;
    if (await act(() => api.updateWord(w.id, body))) setEdits({});
  };

  const onFile = (upload: (file: File) => Promise<unknown>) => async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (file) await act(() => upload(file));
    input.value = "";
  };

  return (
    <div className="admin-word-details">
      <div className="admin-inline-form">
        <label>
          Angielski
          <input
            maxLength={40}
            lang="en"
            value={edits.en ?? w.text ?? ""}
            onChange={(e) => setEdits({ ...edits, en: e.target.value })}
          />
        </label>
        <label>
          Polski
          <input
            maxLength={40}
            lang="pl"
            value={edits.pl ?? w.textPl ?? ""}
            onChange={(e) => setEdits({ ...edits, pl: e.target.value })}
          />
        </label>
        <label>
          Podpowiedź dla AI (opcjonalnie)
          <input
            maxLength={200}
            placeholder="np. bat = zwierzę"
            value={edits.hint ?? w.aiHint ?? ""}
            onChange={(e) => setEdits({ ...edits, hint: e.target.value })}
          />
        </label>
        <button type="button" className="admin-primary" disabled={busy || !dirty} onClick={save}>
          Zapisz zmiany
        </button>
        {showApprove && w.status !== "approved" && (
          <button
            type="button"
            disabled={busy || !complete || active("generate_audio")}
            onClick={() => act(() => api.approveWord(w.id))}
          >
            Zatwierdź
          </button>
        )}
      </div>
      {showApprove && w.status !== "approved" && !complete && (
        <p className="admin-meta">Zatwierdzić można, gdy słówko ma angielski, obrazek i nagranie.</p>
      )}

      {w.candidates.length > 0 && (
        <div className="admin-candidates">
          <span>Propozycje obrazków:</span>
          {w.candidates.map((cand, i) => (
            <span key={cand.id} className="admin-candidate-box">
              <button
                type="button"
                className={`admin-candidate${cand.imageUrl === w.imageUrl ? " admin-candidate-chosen" : ""}`}
                disabled={busy}
                aria-label={
                  cand.source === "generated"
                    ? `Propozycja ${i + 1}, wygenerowana przez AI`
                    : `Propozycja ${i + 1}, ocena ${cand.score}`
                }
                onClick={() => act(() => api.selectCandidate(w.id, cand.id))}
              >
                <img src={cand.imageUrl} alt="" />
              </button>
              <span className="admin-candidate-meta">
                {cand.source === "generated" ? "AI" : `${cand.score}/10`}
                <InfoButton label={`O propozycji ${i + 1}`}>
                  <ImageInfo {...cand} score={cand.source === "generated" ? undefined : cand.score} />
                </InfoButton>
              </span>
            </span>
          ))}
        </div>
      )}
      <div className="admin-ai-actions">
        <button
          type="button"
          disabled={busy || w.text === null || active("find_images")}
          onClick={regenerate(api.searchImages)}
        >
          Szukaj obrazków ponownie
        </button>
        <button
          type="button"
          disabled={busy || w.text === null || active("generate_image")}
          onClick={regenerate(api.generateImage)}
        >
          Wygeneruj obrazek AI
        </button>
        <button
          type="button"
          disabled={busy || w.text === null || active("generate_audio")}
          onClick={regenerate(api.generateAudio, true)}
        >
          Wygeneruj wymowę ponownie
        </button>
      </div>
      <div className="admin-uploads">
        <label className="admin-file">
          Wgraj obrazek
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={onFile((file) => api.uploadImage(w.id, file, licence))}
          />
        </label>
        <label className="admin-file">
          Wgraj nagranie (MP3)
          <input
            type="file"
            accept="audio/mpeg,.mp3"
            disabled={busy}
            onChange={onFile((file) => api.uploadAudio(w.id, file))}
          />
        </label>
        <details className="admin-licence-fields">
          <summary>Licencja (opcjonalnie)</summary>
          <p className="admin-meta">
            Dla własnego obrazka z internetu. Bez licencji nie trafi do „Autorów ilustracji”.
          </p>
          <label>
            Licencja
            <input
              maxLength={100}
              placeholder="np. CC BY 4.0"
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
        </details>
      </div>
    </div>
  );
}
