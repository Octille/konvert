import assert from "node:assert/strict";
import { test } from "node:test";
import { pickMatch } from "./match.ts";
import { findMediaUrl, parseMediaUrl } from "./platforms.ts";

const track = { title: "Karma Police - Remastered", artists: ["Radiohead"], duration: 261 };
const c = (id: string, title: string, channel: string, duration: number) => ({
  id, title, channel, duration,
});

test("prefers the artist's upload over re-uploads and live versions", () => {
  const match = pickMatch(track, [
    c("live", "Radiohead - Karma Police (Live)", "Radiohead", 261),
    c("reup", "Radiohead - Karma Police lyrics", "LyricsHub", 261),
    c("real", "Karma Police", "Radiohead - Topic", 262),
  ]);
  assert.equal(match?.id, "real");
});

test("rejects wrong songs, wrong artists and wrong lengths", () => {
  assert.equal(
    pickMatch(track, [
      c("song", "Radiohead - Creep", "Radiohead", 261),
      c("artist", "Karma Police", "Some Band", 261),
      c("length", "Radiohead - Karma Police", "Radiohead", 400),
    ]),
    null
  );
});

test("accepts a variant when the track itself is that variant", () => {
  const live = { ...track, title: "Karma Police (Live)" };
  const match = pickMatch(live, [
    c("live", "Radiohead - Karma Police (Live)", "Radiohead", 261),
  ]);
  assert.equal(match?.id, "live");
});

test("only accepts supported hosts", () => {
  assert.equal(parseMediaUrl("https://vm.tiktok.com/abc")?.platform, "tiktok");
  assert.equal(parseMediaUrl("https://twitter.com/a/status/1")?.platform, "x");
  for (const bad of [
    "http://localhost:3000",
    "https://netflix.com.evil.com",
    "https://evilx.com/a",
    "https://x.com:8080/a",
    "https://x.com@evil.com/",
    "file:///etc/passwd",
    "--exec=id",
    null,
  ])
    assert.equal(parseMediaUrl(bad), null, String(bad));
});

test("finds links in pasted text", () => {
  const url = "https://vm.tiktok.com/abc";
  assert.equal(findMediaUrl(`Look at this! ${url} lol`), url);
  assert.equal(findMediaUrl(" vm.tiktok.com/abc "), url);
  for (const text of ["", "hello", "https://example.com/a"]) assert.equal(findMediaUrl(text), null);
});
