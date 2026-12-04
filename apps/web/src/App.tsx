import { type BundleChapter, ContentBundle } from "@ek/shared";
import { useEffect, useState } from "react";

// Placeholder for M1: proves the API, media and static serving work end to end.
// The real child UI (start screen, exercises) replaces this in M2.
export function App() {
  const [chapters, setChapters] = useState<BundleChapter[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/content")
      .then((r) => r.json())
      .then((json) => setChapters(ContentBundle.parse(json).chapters))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p style={{ fontSize: 48, textAlign: "center" }}>⚠️</p>;
  if (!chapters) return null;

  return (
    <main style={{ display: "flex", flexWrap: "wrap", gap: 24, padding: 24, justifyContent: "center" }}>
      {chapters.map((ch) => (
        <div
          key={ch.id}
          style={{
            width: 160,
            padding: 16,
            borderRadius: 24,
            background: "#fff6d6",
            textAlign: "center",
            fontFamily: "system-ui, sans-serif",
          }}
        >
          {ch.coverImageUrl && <img src={ch.coverImageUrl} alt="" width={120} height={120} />}
          <div style={{ fontSize: 40, fontWeight: 700 }}>{ch.number}</div>
        </div>
      ))}
    </main>
  );
}
