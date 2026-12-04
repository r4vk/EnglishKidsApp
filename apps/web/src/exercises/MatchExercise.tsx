import type { PublicWord } from "@ek/shared/public";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { usePlayer } from "../audio/AudioProvider.js";
import { sfx } from "../audio/sfx.js";
import { buildMatchRound } from "../engine/questions.js";
import { Icon } from "../ui/icons.js";
import { hitTest } from "./hit.js";
import { ANSWER_PAUSE_MS, type ExerciseProps } from "./types.js";

type Side = "left" | "right";
type Pt = { x: number; y: number };
type Drag = { pointerId: number; side: Side; id: number; x0: number; y0: number; x: number; y: number };

const TAP_PX = 10;
const SNAP_MS = 300;

/** Pen-like line: a gentle curve between the two anchors. */
function curve(a: Pt, b: Pt): string {
  const mx = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} C ${mx} ${a.y + 6}, ${mx} ${b.y - 6}, ${b.x} ${b.y}`;
}

/** Two columns; the child draws a line from a picture to its text or sound, in either direction (spec 6.3, 6.4). */
export function MatchExercise({ kind, round, passed, onCorrect, onWrong, onRoundDone, rng }: ExerciseProps) {
  const player = usePlayer();
  const sounds = kind === "match-img-snd";
  const [board] = useState(() => buildMatchRound(round, passed, rng));
  const scored = useMemo(() => new Set(board.pairs.map((w) => w.id)), [board]);
  const byId = useMemo(() => new Map(board.left.map((w) => [w.id, w])), [board]);
  const [linked, setLinked] = useState<number[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [snap, setSnap] = useState<{ a: Pt; b: Pt } | null>(null);
  const [, setLayout] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const linkedRef = useRef<number[]>([]);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const relayout = () => setLayout((n) => n + 1);
    window.addEventListener("resize", relayout);
    return () => {
      window.removeEventListener("resize", relayout);
      timers.current.forEach(clearTimeout);
    };
  }, []);

  const item = (side: Side, id: number) =>
    boardRef.current?.querySelector<HTMLElement>(`[data-side="${side}"][data-word-id="${id}"]`) ?? null;
  const local = (x: number, y: number): Pt => {
    const b = boardRef.current?.getBoundingClientRect();
    return { x: x - (b?.left ?? 0), y: y - (b?.top ?? 0) };
  };
  const anchor = (side: Side, id: number): Pt | null => {
    const r = item(side, id)?.getBoundingClientRect();
    if (!r) return null;
    return local(side === "left" ? r.right : r.left, r.top + r.height / 2);
  };

  const start = (e: PointerEvent, side: Side, id: number) => {
    // One line at a time: a second finger (or the other hand) is ignored until the first one lifts.
    if (dragRef.current || linkedRef.current.includes(id) || linkedRef.current.length === board.left.length) return;
    boardRef.current?.setPointerCapture?.(e.pointerId);
    const d = { pointerId: e.pointerId, side, id, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    dragRef.current = d;
    setDrag(d);
  };

  const move = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const next = { ...d, x: e.clientX, y: e.clientY };
    dragRef.current = next;
    setDrag(next);
  };

  const end = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    const word = byId.get(d.id) as PublicWord;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < TAP_PX) {
      // A picture speaks its word only when the other column is text; next to speakers it would give the answer away.
      if ((d.side === "left" && !sounds) || (d.side === "right" && sounds)) void player.play(word.audioUrl);
      return;
    }
    const other: Side = d.side === "left" ? "right" : "left";
    const boxes = board.left
      .filter((w) => !linkedRef.current.includes(w.id))
      .flatMap((w) => {
        const r = item(other, w.id)?.getBoundingClientRect();
        return r ? [{ id: String(w.id), left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : [];
      });
    const hit = hitTest({ x: e.clientX, y: e.clientY }, boxes, 16);
    if (hit === null) return;
    if (Number(hit) === d.id) {
      const next = [...linkedRef.current, d.id];
      linkedRef.current = next;
      setLinked(next);
      onCorrect(d.id);
      if (next.length === board.left.length) {
        const shown = board.left.map((w) => w.id);
        timers.current.push(window.setTimeout(() => onRoundDone(shown), ANSWER_PAUSE_MS));
      }
      return;
    }
    if (scored.has(d.id)) onWrong(d.id);
    else sfx(player.context, "oops");
    const a = anchor(d.side, d.id);
    if (a) {
      setSnap({ a, b: local(e.clientX, e.clientY) });
      timers.current.push(window.setTimeout(() => setSnap(null), SNAP_MS));
    }
  };

  const cancel = (e: PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
  };

  const lines = linked.flatMap((id) => {
    const a = anchor("left", id);
    const b = anchor("right", id);
    return a && b ? [{ id, a, b }] : [];
  });
  const dragFrom = drag ? anchor(drag.side, drag.id) : null;

  return (
    <div
      className="match"
      ref={boardRef}
      data-testid="exercise"
      data-kind={kind}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={cancel}
    >
      <div className="col">
        {board.left.map((w) => (
          <div
            key={w.id}
            className={`sticker match-item ${linked.includes(w.id) ? "linked" : ""}`}
            data-side="left"
            data-word-id={w.id}
            onPointerDown={(e) => start(e, "left", w.id)}
          >
            <img src={w.imageUrl} alt="" draggable={false} />
          </div>
        ))}
      </div>
      <div className="col">
        {board.right.map((w) =>
          sounds ? (
            <div
              key={w.id}
              className={`speaker match-item ${linked.includes(w.id) ? "linked" : ""}`}
              data-side="right"
              data-word-id={w.id}
              onPointerDown={(e) => start(e, "right", w.id)}
            >
              <Icon name="spk" />
            </div>
          ) : (
            <div
              key={w.id}
              className={`sticker match-item ${linked.includes(w.id) ? "linked" : ""}`}
              data-side="right"
              data-word-id={w.id}
              onPointerDown={(e) => start(e, "right", w.id)}
            >
              <span className="word">{w.text}</span>
            </div>
          ),
        )}
      </div>
      <svg className="lines" aria-hidden="true">
        {lines.map(({ id, a, b }) => (
          <g key={id}>
            <path className="link" d={curve(a, b)} />
            <circle cx={a.x} cy={a.y} r="7" />
            <circle cx={b.x} cy={b.y} r="7" />
          </g>
        ))}
        {drag && dragFrom && (
          <g>
            <path className="drawing" d={curve(dragFrom, local(drag.x, drag.y))} />
            <circle cx={dragFrom.x} cy={dragFrom.y} r="7" />
          </g>
        )}
        {snap && <path className="snap" d={curve(snap.a, snap.b)} />}
      </svg>
    </div>
  );
}
