import type { ContentBundle } from "@ek/shared/public";
import { Icon } from "../ui/icons.js";

export function StartScreen({
  bundle,
  onStart,
  onCredits,
}: {
  bundle: ContentBundle;
  onStart: () => void;
  onCredits: () => void;
}) {
  const covers = bundle.chapters.map((c) => c.coverImageUrl).filter((u): u is string => !!u);
  return (
    <div className="screen">
      <div className="body" style={{ flexDirection: "column", gap: 18 }}>
        <div className="start">
          {covers[0] && (
            <div className="sticker tilt-l deco">
              <img src={covers[0]} alt="" />
            </div>
          )}
          <button type="button" className="speaker start-btn" aria-label="Start" onClick={onStart}>
            <Icon name="play" />
          </button>
          {covers[1] && (
            <div className="sticker tilt-r deco">
              <img src={covers[1]} alt="" />
            </div>
          )}
        </div>
        <p className="hand start-title">English</p>
      </div>
      {/* For the adult: a plain link, so the admin page loads from the server (Cloudflare Access login), not the SW. */}
      <a className="icon-btn corner-admin" href="/admin" aria-label="Panel administratora">
        <Icon name="lock" />
      </a>
      <button type="button" className="icon-btn corner-info" aria-label="Autorzy ilustracji" onClick={onCredits}>
        <Icon name="info" />
      </button>
    </div>
  );
}
