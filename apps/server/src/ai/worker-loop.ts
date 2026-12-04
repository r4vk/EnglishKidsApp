import { setTimeout as sleep } from "node:timers/promises";
import { type JobDeps, runJob } from "./handlers.js";
import type { Meter } from "./provider.js";
import { claimNext, completeJob, failJob, monthSpentUsd, refreshWordStatus, requeueStale } from "./queue.js";

export interface WorkerDeps extends JobDeps {
  budgetUsd: number;
  now?: () => Date;
  log?: (msg: string) => void;
}

/** A running job not touched for this long belongs to a worker that died. */
export const STALE_AFTER_MS = 10 * 60_000;
const STALE_CHECK_MS = 5 * 60_000;

/** One step: take a due job and run it, unless this month's budget is spent (spec 7.5). */
export async function workerTick(deps: WorkerDeps): Promise<"idle" | "budget" | "ran"> {
  const now = deps.now?.() ?? new Date();
  if ((await monthSpentUsd(deps.db, now)) >= deps.budgetUsd) return "budget";
  const job = await claimNext(deps.db, now);
  if (!job) return "idle";
  const meter: Meter = { usd: 0 };
  try {
    await runJob(deps, job, meter);
    await completeJob(deps.db, job.id, meter.usd);
    deps.log?.(`job ${job.id} ${job.type} done ($${meter.usd.toFixed(4)})`);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const outcome = await failJob(deps.db, job.id, message, meter.usd, now);
    deps.log?.(`job ${job.id} ${job.type} attempt ${job.attempts} failed (${outcome}): ${message}`);
  }
  if (job.wordId !== null) await refreshWordStatus(deps.db, job.wordId);
  return "ran";
}

/** Runs jobs until the signal aborts; the job in progress is finished first. */
export async function runWorker(deps: WorkerDeps, opts: { pollMs: number; signal: AbortSignal }): Promise<void> {
  let lastStaleCheck = 0;
  let waitingForBudget = false;
  while (!opts.signal.aborted) {
    let result: Awaited<ReturnType<typeof workerTick>> = "idle";
    try {
      const now = deps.now?.() ?? new Date();
      if (now.getTime() - lastStaleCheck >= STALE_CHECK_MS) {
        const n = await requeueStale(deps.db, new Date(now.getTime() - STALE_AFTER_MS));
        if (n > 0) deps.log?.(`requeued ${n} interrupted job(s)`);
        lastStaleCheck = now.getTime();
      }
      result = await workerTick(deps);
      if (result === "budget" && !waitingForBudget) deps.log?.("monthly AI budget spent, waiting");
      waitingForBudget = result === "budget";
    } catch (e) {
      // For example the app has not migrated the database yet: try again after a pause.
      deps.log?.(`worker error: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (result !== "ran") await sleep(opts.pollMs, undefined, { signal: opts.signal }).catch(() => {});
  }
}
