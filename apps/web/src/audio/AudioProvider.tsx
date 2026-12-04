import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { createPlayer, type Player, wakeOnTap } from "./player.js";

const AudioCtx = createContext<Player | null>(null);

/** Supplies the app-wide player; tests pass a fake `player`. */
export function AudioProvider({ player, children }: { player?: Player; children: ReactNode }) {
  const [value] = useState<Player>(
    () => player ?? createPlayer({ ctx: new AudioContext(), fetch: (...a) => fetch(...a), nav: navigator }),
  );
  useEffect(() => wakeOnTap(document, value), [value]);
  return <AudioCtx.Provider value={value}>{children}</AudioCtx.Provider>;
}

export function usePlayer(): Player {
  const player = useContext(AudioCtx);
  if (!player) throw new Error("usePlayer outside AudioProvider");
  return player;
}
