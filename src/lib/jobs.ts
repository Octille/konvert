import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(os.tmpdir(), "konvert");
const MAX_AGE = 60 * 60 * 1000;

/** Each download gets a folder: `work` for partial files, `out` for the finished one. */
export async function createJob() {
  await removeOldJobs();
  const id = randomUUID();
  const dir = path.join(ROOT, id);
  const work = path.join(dir, "work");
  const out = path.join(dir, "out");
  await mkdir(work, { recursive: true });
  await mkdir(out);
  return { id, dir, work, out };
}

export async function finishedFile(id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const out = path.join(ROOT, id, "out");
  const [name] = await readdir(out).catch(() => []);
  return name ? path.join(out, name) : null;
}

// Finished files are kept for a while rather than deleted once sent, so a
// browser can retry an interrupted download.
async function removeOldJobs() {
  for (const name of await readdir(ROOT).catch(() => [])) {
    const dir = path.join(ROOT, name);
    const info = await stat(path.join(dir, "out")).catch(() => null);
    const workInfo = await stat(path.join(dir, "work")).catch(() => null);
    const touched = Math.max(info?.mtimeMs ?? 0, workInfo?.mtimeMs ?? 0);
    if (touched && Date.now() - touched > MAX_AGE)
      await rm(dir, { recursive: true, force: true });
  }
}
