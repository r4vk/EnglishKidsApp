export type Box = { id: string; left: number; top: number; right: number; bottom: number };

/** Which box a dragged line was released over: inside or within `slop` px, nearest centre wins. */
export function hitTest(point: { x: number; y: number }, boxes: readonly Box[], slop = 12): string | null {
  let best: { id: string; dist: number } | null = null;
  for (const b of boxes) {
    const inside =
      point.x >= b.left - slop && point.x <= b.right + slop && point.y >= b.top - slop && point.y <= b.bottom + slop;
    if (!inside) continue;
    const dist = Math.hypot(point.x - (b.left + b.right) / 2, point.y - (b.top + b.bottom) / 2);
    if (!best || dist < best.dist) best = { id: b.id, dist };
  }
  return best?.id ?? null;
}
