import type { Context } from "hono";
import type { z } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409 | 413 | 415,
    public readonly code: string,
    public readonly issues?: unknown,
  ) {
    super(code);
  }
}

export const notFound = () => new HttpError(404, "not_found");

/** A positive integer path parameter; anything else is an unknown resource. */
export function idParam(c: Context, name: string): number {
  const raw = c.req.param(name) ?? "";
  if (!/^\d{1,9}$/.test(raw)) throw notFound();
  return Number(raw);
}

export async function jsonBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HttpError(400, "invalid");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, "invalid", parsed.error.issues);
  return parsed.data;
}

/** Postgres unique violation, also when wrapped by Drizzle. */
export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
}

export function errorResponse(err: unknown, c: Context): Response {
  if (err instanceof HttpError) {
    return c.json(err.issues === undefined ? { error: err.code } : { error: err.code, issues: err.issues }, err.status);
  }
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
}
