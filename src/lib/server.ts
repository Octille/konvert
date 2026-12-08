// Where downloads run. Empty means the same computer that's serving this page.
export const SERVER = (process.env.NEXT_PUBLIC_DOWNLOAD_SERVER ?? "").replace(/\/$/, "");

const KEY = "konvert-key";

export class NeedsKey extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? "That key didn't work." : "Downloads need your access key.");
  }
}

function savedKey(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveKey(key: string) {
  try {
    localStorage.setItem(KEY, key.trim());
  } catch {
    // Private windows may refuse; the key is simply asked for again
  }
}

export async function callServer(path: string, body: object, signal: AbortSignal): Promise<Response> {
  const key = savedKey();
  let res: Response;
  try {
    res = await fetch(SERVER + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(
      SERVER
        ? "Your download server is offline. Check that your Mac is awake and running Konvert. The file tools still work."
        : "Konvert's server isn't responding. Check that it's still running."
    );
  }
  if (res.status === 401) throw new NeedsKey(!!key);
  if (!res.ok)
    throw new Error((await res.json().catch(() => null))?.error || "The download server had a problem.");
  return res;
}
