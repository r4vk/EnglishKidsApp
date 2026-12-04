export interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

type Reply = Response | ((call: Call) => Response | Promise<Response>);

/** A fetch that records every request and answers from routes matched by URL prefix (first match wins). */
export function fakeFetch(routes: [prefix: string, reply: Reply][]): typeof fetch & { calls: Call[] } {
  const calls: Call[] = [];
  const f = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const raw = init?.body;
    let body: unknown = raw;
    if (typeof raw === "string") {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const call = { url, method: init?.method ?? "GET", headers: new Headers(init?.headers), body };
    calls.push(call);
    const route = routes.find(([prefix]) => url.startsWith(prefix));
    if (!route) throw new TypeError(`fetch failed: ${url}`);
    const reply = route[1];
    return typeof reply === "function" ? reply(call) : reply.clone();
  };
  return Object.assign(f as typeof fetch, { calls });
}

export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
