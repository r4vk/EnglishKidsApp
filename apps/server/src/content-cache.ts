import { createHash } from "node:crypto";
import type { BundleChapter, ContentBundle, Credit } from "@ek/shared";

export interface ContentData {
  chapters: BundleChapter[];
  credits: Credit[];
}

export interface ContentSnapshot {
  etag: string;
  bundle: ContentBundle;
  credits: Credit[];
}

/**
 * In-memory snapshot of all public content. The database is read at most once per `ttlMs`
 * (and right after `invalidate()`, which admin writes call), however many children are using
 * the app; concurrent readers share one load.
 */
export class ContentCache {
  private snapshot: ContentSnapshot | null = null;
  private loadedAt = 0;
  private pending: Promise<ContentSnapshot> | null = null;
  /** Bumped by invalidate(): a load that started earlier may still answer its own readers, but is not kept. */
  private generation = 0;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(
    private readonly load: () => Promise<ContentData>,
    options: { ttlMs?: number; now?: () => number } = {},
  ) {
    this.ttlMs = options.ttlMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  async get(): Promise<ContentSnapshot> {
    if (this.snapshot && this.now() - this.loadedAt < this.ttlMs) return this.snapshot;
    if (!this.pending) {
      const p = this.refresh(this.generation).finally(() => {
        if (this.pending === p) this.pending = null;
      });
      this.pending = p;
    }
    return this.pending;
  }

  invalidate(): void {
    this.generation++;
    this.snapshot = null;
    this.pending = null;
  }

  private async refresh(generation: number): Promise<ContentSnapshot> {
    const data = await this.load();
    const version = createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
    const snapshot = { etag: `"${version}"`, bundle: { version, chapters: data.chapters }, credits: data.credits };
    if (generation === this.generation) {
      this.snapshot = snapshot;
      this.loadedAt = this.now();
    }
    return snapshot;
  }
}
