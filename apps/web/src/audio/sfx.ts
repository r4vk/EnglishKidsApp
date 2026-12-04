export type SfxName = "ok" | "oops" | "fanfare";

/** Short feedback sounds synthesised in code — no files, so nothing to download or license. */
export function sfx(ctx: AudioContext, name: SfxName): void {
  const t0 = ctx.currentTime;
  const tone = (freq: number, start: number, length: number, type: OscillatorType = "triangle", endFreq?: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0 + start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + start + length);
    gain.gain.setValueAtTime(0.0001, t0 + start);
    gain.gain.exponentialRampToValueAtTime(0.35, t0 + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + length + 0.02);
  };
  if (name === "ok") {
    tone(660, 0, 0.12);
    tone(990, 0.1, 0.16);
  } else if (name === "oops") {
    tone(180, 0, 0.16, "sine", 90);
  } else {
    [523, 659, 784, 1047].forEach((f, i) => {
      tone(f, i * 0.11, i === 3 ? 0.4 : 0.14);
    });
  }
}
