import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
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

export function isJobId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
}

/** Moves a finished job's file into a batch, numbered so the original order is kept. */
export async function addToBatch(
  job: { dir: string; out: string },
  batch: string,
  position: number
) {
  const out = path.join(ROOT, batch, "out");
  await mkdir(out, { recursive: true });
  for (const name of await readdir(job.out))
    await rename(
      path.join(job.out, name),
      path.join(out, `${String(position).padStart(2, "0")} - ${name}`)
    );
  await rm(job.dir, { recursive: true, force: true });
}

export async function finishedFiles(id: string): Promise<string[]> {
  if (!isJobId(id)) return [];
  const out = path.join(ROOT, id, "out");
  const names = await readdir(out).catch(() => []);
  return names.sort().map((name) => path.join(out, name));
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
