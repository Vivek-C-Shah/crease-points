// Tiny router plus FastAPI-compatible errors, so the app and the Python contract tests see the
// same responses as the old backend: {"detail": "text"} or {"detail": [{loc, msg, type}]}.
import { z } from "zod";

import type { Env } from "./env";

export class HttpError extends Error {
  constructor(
    public status: number,
    public detail: unknown,
  ) {
    super(typeof detail === "string" ? detail : "Request failed");
  }
}

export const fail = (status: number, detail: string): never => {
  throw new HttpError(status, detail);
};

export type Ctx = {
  req: Request;
  env: Env;
  url: URL;
  params: Record<string, string>;
  query: URLSearchParams;
};
export type Handler = (c: Ctx) => Promise<Response | unknown>;

type Route = { method: string; re: RegExp; keys: string[]; status: number; handler: Handler };

export class Router {
  private routes: Route[] = [];

  add(method: string, path: string, handler: Handler, status = 200) {
    const keys: string[] = [];
    const re = new RegExp(
      "^" +
        path.replace(/\{(\w+)\}/g, (_, k: string) => {
          keys.push(k);
          return "([^/]+)";
        }) +
        "/?$",
    );
    this.routes.push({ method, re, keys, status, handler });
    return this;
  }
  get = (p: string, h: Handler, s?: number) => this.add("GET", p, h, s);
  post = (p: string, h: Handler, s?: number) => this.add("POST", p, h, s);
  put = (p: string, h: Handler, s?: number) => this.add("PUT", p, h, s);
  patch = (p: string, h: Handler, s?: number) => this.add("PATCH", p, h, s);
  delete = (p: string, h: Handler, s?: number) => this.add("DELETE", p, h, s);

  async handle(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== req.method) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const out = await r.handler({ req, env, url, params, query: url.searchParams });
      if (out instanceof Response) return out;
      if (r.status === 204 || out === undefined) return new Response(null, { status: r.status === 200 ? 204 : r.status });
      return json(out, r.status);
    }
    throw new HttpError(pathMatched ? 405 : 404, pathMatched ? "Method Not Allowed" : "Not Found");
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Parse and validate a JSON body; errors come back as a FastAPI-style 422. */
export async function body<T extends z.ZodType>(c: Ctx, schema: T): Promise<z.infer<T>> {
  let raw: unknown = {};
  const text = await c.req.text();
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new HttpError(422, [{ loc: ["body"], msg: "JSON decode error", type: "json_invalid" }]);
    }
  }
  return check(schema, raw, "body");
}

export function check<T extends z.ZodType>(schema: T, raw: unknown, where: string): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    throw new HttpError(
      422,
      r.error.issues.map((i) => ({ loc: [where, ...i.path.map(String)], msg: i.message, type: i.code })),
    );
  }
  return r.data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = z.string().regex(UUID_RE, "Input should be a valid UUID").transform((s) => s.toLowerCase());

/** Path parameter that must be a UUID (FastAPI answers 422 otherwise). */
export function pathId(c: Ctx, key: string): string {
  return check(uuid, c.params[key], "path");
}

export function qBool(v: string | null): boolean {
  return v !== null && ["1", "true", "yes", "on", "y", "t"].includes(v.toLowerCase());
}

/** Python-style ordering on lower-cased text (code point order, like str.lower() < str.lower()). */
export function cmpLower(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}
