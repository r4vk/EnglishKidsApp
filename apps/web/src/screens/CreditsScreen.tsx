import { Credit } from "@ek/shared/public";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Icon } from "../ui/icons.js";
import { OPENMOJI_CREDIT } from "./start-stickers.js";

/** For adults: who made the pictures and how the voices were made (spec 4). */
export function CreditsScreen({ onBack }: { onBack: () => void }) {
  const [credits, setCredits] = useState<Credit[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the request on retry
  useEffect(() => {
    let live = true;
    fetch("/api/credits")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json) => live && setCredits(z.array(Credit).parse(json)))
      .catch(() => live && setCredits("error"));
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <div className="screen">
      <div className="bar">
        <button type="button" className="icon-btn" aria-label="Wstecz" onClick={onBack}>
          <Icon name="back" />
        </button>
      </div>
      <div className="credits">
        <h1>Autorzy ilustracji</h1>
        {credits === "error" && (
          <p>
            Brak połączenia z serwerem.{" "}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} style={{ textDecoration: "underline" }}>
              Spróbuj ponownie
            </button>
          </p>
        )}
        {Array.isArray(credits) && (
          <ul>
            {credits.map((c) => (
              <li key={c.imageUrl}>
                <img src={c.imageUrl} alt="" />
                <span>
                  {c.attributionText ?? c.author ?? "autor nieznany"} · {c.license}
                  {c.sourceUrl && (
                    <>
                      {" · "}
                      <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                        źródło
                      </a>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p>
          Naklejki na ekranie startowym i obrazki przykładowego rozdziału:{" "}
          <a href={OPENMOJI_CREDIT.url} target="_blank" rel="noreferrer">
            {OPENMOJI_CREDIT.name}
          </a>
          , licencja {OPENMOJI_CREDIT.license}.
        </p>
        <h2>Głosy</h2>
        <p>
          Wymowa słówek i polskie polecenia są generowane syntetycznie (model AI OpenAI lub syntezator espeak-ng). To
          nie są nagrania prawdziwych osób. Część ilustracji wygenerowano modelem AI (OpenAI).
        </p>
        <h2>Kroje pisma</h2>
        <p>Andika (SIL International) i Patrick Hand (Patrick Wagesreiter), licencja SIL Open Font License 1.1.</p>
        <p>
          Aplikacja nie zbiera żadnych danych o dzieciach. Postęp zapisuje się tylko w tej przeglądarce. Kod:{" "}
          <a href="https://github.com/r4vk/EnglishKidsApp" target="_blank" rel="noreferrer">
            github.com/r4vk/EnglishKidsApp
          </a>{" "}
          (MIT).
        </p>
      </div>
    </div>
  );
}
