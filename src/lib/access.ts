import { createHash, timingSafeEqual } from "node:crypto";

type Settings = Partial<Record<"VERCEL" | "KONVERT_KEY" | "KONVERT_ORIGIN", string>>;

const allowedOrigins = (env: Settings) =>
  (env.KONVERT_ORIGIN ?? "").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Decides whether a request may use the downloader, returning the reason if it may not. */
export function refusal(
  headers: Headers,
  env: Settings,
  { needsKey = true } = {}
): { status: number; error: string } | null {
  // Vercel sites are public, so downloads stay off there until a key is set
  if (env.VERCEL && !env.KONVERT_KEY)
    return { status: 404, error: "Downloads aren't set up on this site yet. The file tools still work." };

  const origin = headers.get("origin");
  const trusted = allowedOrigins(env);
  const sameSite = !!origin && URL.canParse(origin) && new URL(origin).host === headers.get("host");
  if (origin && !sameSite && !trusted.includes(origin))
    return { status: 403, error: "This site isn't allowed to use the download server." };

  if (!env.KONVERT_KEY)
    // Opening the server to another site without a key would open it to everyone
    return trusted.length ? { status: 503, error: "The download server needs KONVERT_KEY set." } : null;

  const given = headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (needsKey && !timingSafeEqual(digest(given), digest(env.KONVERT_KEY)))
    return { status: 401, error: "Downloads need your access key." };
  return null;
}

type Handler = (req: Request) => Promise<Response>;

/** Wraps a download route with the access check and the headers your own site needs. */
export function guarded(handler: Handler, options?: { needsKey?: boolean }): Handler {
  return async (req) => {
    const refused = refusal(req.headers, process.env as Settings, options);
    const response = refused
      ? Response.json({ error: refused.error }, { status: refused.status })
      : await handler(req);
    for (const [name, value] of Object.entries(corsHeaders(req))) response.headers.set(name, value);
    return response;
  };
}

/** Answers the browser's question about whether another site may call this one. */
export const preflight = (req: Request) =>
  new Response(null, { status: 204, headers: corsHeaders(req) });

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!origin || !allowedOrigins(process.env as Settings).includes(origin)) return { Vary: "Origin" };
  return {
    Vary: "Origin",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST",
    "Access-Control-Allow-Private-Network": "true",
  };
}
