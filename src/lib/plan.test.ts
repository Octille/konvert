import assert from "node:assert/strict";
import { test } from "node:test";
import { centredRect, moveRect, resizeRect } from "./crop.ts";
import { compressAudioArgs, trimAudioArgs, trimVideoArgs } from "./ffmpeg-args.ts";
import { formatSize, formatTime, parseTime } from "./files.ts";
import { planAudio, planVideo } from "./plan.ts";

const clip = {
  size: 120e6, duration: 60, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true,
};
const bytes = (p: { video: number; audio: number }, seconds: number) => ((p.video + p.audio) * seconds) / 8;

test("video targets fit, and lower the resolution to match", () => {
  for (const [target, duration, side] of [[25e6, 60, 1080], [10e6, 60, 720], [10e6, 120, 480], [10e6, 240, 360]]) {
    const plan = planVideo({ ...clip, duration }, { target });
    assert.ok(bytes(plan, duration) < target, `${target} over ${duration}s`);
    assert.equal(plan.shortSide, side);
  }
});

test("refuses a target that would look terrible", () => {
  assert.throws(() => planVideo({ ...clip, duration: 3600 }, { target: 10e6 }), /Trim it first/);
});

test("stronger levels are smaller, and never above the source or upscaled", () => {
  const sizes = (["light", "balanced", "smallest"] as const).map((level) =>
    bytes(planVideo(clip, { level }), 60)
  );
  assert.ok(clip.size > sizes[0] && sizes[0] > sizes[1] && sizes[1] > sizes[2]);
  const small = { ...clip, width: 480, height: 854, size: 6e6 };
  assert.equal(planVideo(small, { level: "light" }).shortSide, 480);
  assert.ok(bytes(planVideo(small, { level: "light" }), 60) < small.size);
});

test("a silent video spends nothing on sound", () => {
  assert.equal(planVideo({ ...clip, hasAudio: false }, { target: 10e6 }).audio, 0);
});

test("audio targets fit, and impossible ones are refused", () => {
  const song = { size: 40e6, duration: 600 };
  assert.ok((planAudio(song, { target: 10e6 }) * 1000 * 600) / 8 < 10e6);
  assert.throws(() => planAudio({ size: 400e6, duration: 36000 }, { target: 10e6 }), /too long/);
  // Never raises the bitrate of something already small
  assert.ok(planAudio({ size: 96_000 * 75, duration: 600 }, { level: "light" }) <= 96);
});

test("trimming copies compressed sound and re-encodes the rest", () => {
  const cut = { start: 5, end: 12.5, mute: true };
  assert.ok(trimAudioArgs("a.mp3", "o.mp3", cut).join(" ").includes("-t 7.5 -vn -c copy"));
  assert.ok(!trimAudioArgs("a.wav", "o.wav", cut).includes("copy"));
  assert.ok(trimVideoArgs("a.avi", "o.mp4", cut).includes("-an"));
  assert.ok(compressAudioArgs("a.wav", "o.mp3", 64).join(" ").includes("-ac 1"));
});

test("times and sizes read naturally", () => {
  assert.equal(parseTime("1:02:03.5"), 3723.5);
  assert.equal(parseTime("75"), 75);
  for (const bad of ["", "abc", "1:2:3:4", "-5", "1:"]) assert.equal(parseTime(bad), null);
  for (const s of [0, 9.5, 59.96, 75, 3723.5]) assert.ok(Math.abs(parseTime(formatTime(s))! - s) < 0.06);
  assert.equal(formatTime(59.96), "1:00");
  assert.equal(formatSize(9_600_000), "9.6 MB");
});

test("the crop box stays inside the image and keeps its shape", () => {
  const start = centredRect(0.5);
  for (const corner of ["nw", "ne", "sw", "se"] as const)
    for (const [dx, dy] of [[2, 2], [-2, -2], [0.1, -0.2]]) {
      const r = resizeRect(start, corner, dx, dy, 0.5);
      assert.ok(Math.abs(r.w / r.h - 0.5) < 1e-9);
      assert.ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9);
    }
  assert.deepEqual(moveRect({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1, -1), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
});
