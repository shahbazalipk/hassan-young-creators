import { spawn } from "child_process";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import os from "os";
import path from "path";

export type FfmpegProgress = (percent: number) => void;

function runFfmpeg(args: string[], onProgress?: FfmpegProgress): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      const text = String(chunk);
      stderr += text;
      const timeMatch = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (timeMatch && onProgress) {
        const seconds =
          Number(timeMatch[1]) * 3600 + Number(timeMatch[2]) * 60 + Number(timeMatch[3]);
        onProgress(Math.max(5, Math.min(95, Math.round(seconds * 8))));
      }
    });
    child.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        reject(new Error("FFmpeg is not installed on the server."));
        return;
      }
      reject(error);
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.slice(-400) || "FFmpeg could not finish that edit."));
    });
  });
}

export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "niko-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function writeTemp(dir: string, name: string, data: Buffer): Promise<string> {
  const file = path.join(dir, name);
  await writeFile(file, data);
  return file;
}

export async function readTemp(file: string): Promise<Buffer> {
  return readFile(file);
}

export async function trimVideo(
  input: Buffer,
  start: number,
  end: number,
  onProgress?: FfmpegProgress
): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "in.mp4", input);
    const out = path.join(dir, "out.mp4");
    await runFfmpeg(
      ["-ss", String(Math.max(0, start)), "-to", String(Math.max(start + 0.2, end)), "-i", src, "-c:v", "libx264", "-c:a", "aac", out],
      onProgress
    );
    return readTemp(out);
  });
}

export async function mergeVideos(inputs: Buffer[], onProgress?: FfmpegProgress): Promise<Buffer> {
  if (inputs.length < 2) throw new Error("Upload at least two videos to merge.");
  return withTempDir(async (dir) => {
    const listLines: string[] = [];
    for (let i = 0; i < inputs.length; i += 1) {
      const file = await writeTemp(dir, `clip-${i}.mp4`, inputs[i]);
      listLines.push(`file '${file.replace(/'/g, "'\\''")}'`);
    }
    const list = path.join(dir, "list.txt");
    await writeFile(list, listLines.join("\n"));
    const out = path.join(dir, "out.mp4");
    await runFfmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c:v", "libx264", "-c:a", "aac", out], onProgress);
    return readTemp(out);
  });
}

export async function resizeVideo(
  input: Buffer,
  width: number,
  height: number,
  onProgress?: FfmpegProgress
): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "in.mp4", input);
    const out = path.join(dir, "out.mp4");
    const w = Math.max(16, Math.min(1920, Math.round(width)));
    const h = Math.max(16, Math.min(1920, Math.round(height)));
    await runFfmpeg(
      ["-i", src, "-vf", `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`, "-c:v", "libx264", "-c:a", "aac", out],
      onProgress
    );
    return readTemp(out);
  });
}

export async function compressVideo(input: Buffer, onProgress?: FfmpegProgress): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "in.mp4", input);
    const out = path.join(dir, "out.mp4");
    await runFfmpeg(["-i", src, "-c:v", "libx264", "-crf", "28", "-preset", "veryfast", "-c:a", "aac", "-b:a", "96k", out], onProgress);
    return readTemp(out);
  });
}

export async function addSubtitles(
  input: Buffer,
  srt: string,
  onProgress?: FfmpegProgress
): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "in.mp4", input);
    const sub = path.join(dir, "subs.srt");
    await writeFile(sub, srt);
    const out = path.join(dir, "out.mp4");
    const escaped = sub.replace(/\\/g, "/").replace(/:/g, "\\:");
    await runFfmpeg(["-i", src, "-vf", `subtitles=${escaped}`, "-c:v", "libx264", "-c:a", "aac", out], onProgress);
    return readTemp(out);
  });
}

export async function replaceAudio(
  video: Buffer,
  audio: Buffer,
  onProgress?: FfmpegProgress
): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "in.mp4", video);
    const sound = await writeTemp(dir, "in.mp3", audio);
    const out = path.join(dir, "out.mp4");
    await runFfmpeg(
      ["-i", src, "-i", sound, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-shortest", out],
      onProgress
    );
    return readTemp(out);
  });
}

export async function animateStill(image: Buffer, onProgress?: FfmpegProgress): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const src = await writeTemp(dir, "still.png", image);
    const out = path.join(dir, "out.mp4");
    await runFfmpeg(
      [
        "-loop",
        "1",
        "-i",
        src,
        "-vf",
        "scale=1024:1024:force_original_aspect_ratio=decrease,zoompan=z='min(zoom+0.0015,1.12)':d=90:s=1024x1024:fps=30",
        "-t",
        "3",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        out,
      ],
      onProgress
    );
    return readTemp(out);
  });
}

export async function ffmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}
