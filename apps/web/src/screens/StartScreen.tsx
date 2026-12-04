import type { ContentBundle } from "@ek/shared/public";
import { Icon } from "../ui/icons.js";
import { BUILT_IN_STICKERS, startStickers } from "./start-stickers.js";

const TILTS = ["tilt-l", "tilt-r", "tilt-s"];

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
  const stickers = startStickers(covers, BUILT_IN_STICKERS);
  // Alternate sides, so the first two (the ones kept on a narrow screen) sit either side of the button.
  const side = (s: 0 | 1) => stickers.filter((_, i) => i % 2 === s);
  const column = (s: 0 | 1) => (
    <div className="start-stickers" aria-hidden="true">
      {side(s).map((src, i) => (
        <div
          key={src}
          className={`sticker start-sticker ${TILTS[(i + s) % TILTS.length]}`}
          style={{ animationDelay: `${(i * 2 + s) * 90}ms` }}
        >
          <img src={src} alt="" />
        </div>
      ))}
    </div>
  );
  return (
    <div className="screen">
      <div className="body" style={{ flexDirection: "column", gap: 18 }}>
        <div className="start">
          {column(0)}
          <button type="button" className="speaker start-btn" aria-label="Start" onClick={onStart}>
            <Icon name="play" />
          </button>
          {column(1)}
        </div>
        <p className="hand start-title">English</p>
      </div>
      {/* For the adult: a plain link, so the admin page loads from the server (Cloudflare Access login), not the SW. */}
      <a className="icon-btn corner-admin" href="/admin" aria-label="Panel administratora">
        <Icon name="lock" />
      </a>
      <footer className="start-footer">
        <a href="https://r4vk.org" target="_blank" rel="noreferrer">
          English dla pierwszaków · r4vk.org
        </a>
      </footer>
      <button type="button" className="icon-btn corner-info" aria-label="Autorzy ilustracji" onClick={onCredits}>
        <Icon name="info" />
      </button>
    </div>
  );
}
