// Runs Konvert as a download server for a copy of the site hosted elsewhere
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const SETTINGS = ".env.serve.local";
const PORT = "3333";

const read = () => (existsSync(SETTINGS) ? parseEnv(readFileSync(SETTINGS, "utf8")) : {});
if (!read().KONVERT_KEY) {
  appendFileSync(SETTINGS, `KONVERT_KEY=${randomBytes(18).toString("base64url")}\n`);
  chmodSync(SETTINGS, 0o600);
}
const settings = read();

const env = { ...process.env, ...settings, KONVERT_DIST: ".next-serve" };
const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: "inherit", env });
  if (status) process.exit(status);
};

run("npm", ["run", "build"]);
console.log(`
Access key:    ${settings.KONVERT_KEY}
Allowed site:  ${settings.KONVERT_ORIGIN ?? `none yet. Add KONVERT_ORIGIN=https://your-site.vercel.app to ${SETTINGS}`}
`);

// Only reachable from this computer, so the tunnel is the one way in
const start = ["node_modules/.bin/next", "start", "-H", "127.0.0.1", "-p", PORT];
if (process.platform === "darwin") run("caffeinate", ["-i", ...start]);
else run(start[0], start.slice(1));
