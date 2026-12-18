import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { graphic } from "./art.js";
export async function renderReel(doc) {
  const dir = await mkdtemp(join(tmpdir(), "politest-reel-")),
    out = join(dir, "reel.mp4");
  try {
    const encoder = spawn(
      ffmpeg.path,
      [
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        "8",
        "-vcodec",
        "png",
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-threads",
        "2",
        "-movflags",
        "+faststart",
        out,
      ],
      { stdio: ["pipe", "ignore", "ignore"], timeout: 85000 },
    );
    const closed = once(encoder, "close");
    async function* frames() {
      const first = graphic(doc, 0, 0).toBuffer("image/png"),
        answer = graphic(doc, 0, 6).toBuffer("image/png");
      for (let i = 0; i < 96; i++)
        yield i < 8 ? first : i >= 48 ? answer : graphic(doc, 0, i / 8).toBuffer("image/png");
    }
    try {
      const [[code]] = await Promise.all([closed, pipeline(frames(), encoder.stdin)]);
      if (code !== 0) throw Error("MP4");
      return await readFile(out);
    } finally {
      if (encoder.exitCode === null) encoder.kill();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
