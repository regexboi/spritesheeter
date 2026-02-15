import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { NextResponse } from "next/server";
import { base64ToBuffer, buildDataUrl, clampInteger, parseDataUrl } from "@/lib/image-utils";

export const runtime = "nodejs";

interface GifRequestBody {
  framesDataUrls?: string[];
  fps?: number;
  loopCount?: number;
}

let resolvedFfmpegExecutable: string | null = null;

async function canAccessPath(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveFfmpegExecutable(): Promise<string> {
  if (resolvedFfmpegExecutable) {
    return resolvedFfmpegExecutable;
  }

  const customPath = process.env.FFMPEG_PATH?.trim();
  if (customPath) {
    resolvedFfmpegExecutable = customPath;
    return resolvedFfmpegExecutable;
  }

  if (ffmpegPath && (await canAccessPath(ffmpegPath))) {
    resolvedFfmpegExecutable = ffmpegPath;
    return resolvedFfmpegExecutable;
  }

  // Fall back to PATH lookup for environments with system ffmpeg installed.
  resolvedFfmpegExecutable = "ffmpeg";
  return resolvedFfmpegExecutable;
}

async function runSingleFfmpeg(
  executable: string,
  args: string[],
  cwd: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`ffmpeg failed with code ${code}: ${stderr.trim()}`));
    });
  });
}

async function runFfmpeg(args: string[], cwd: string): Promise<void> {
  const executable = await resolveFfmpegExecutable();

  try {
    await runSingleFfmpeg(executable, args, cwd);
  } catch (error) {
    const nodeError = error as NodeJS.ErrnoException;

    // If ffmpeg-static path is missing, try system ffmpeg before failing.
    if (
      (nodeError.code === "ENOENT" || nodeError.code === "EACCES") &&
      executable !== "ffmpeg"
    ) {
      resolvedFfmpegExecutable = "ffmpeg";
      await runSingleFfmpeg("ffmpeg", args, cwd);
      return;
    }

    if (nodeError.code === "ENOENT" || nodeError.code === "EACCES") {
      throw new Error(
        "FFmpeg executable not found. Install system ffmpeg or set FFMPEG_PATH.",
      );
    }

    throw error;
  }
}

export async function POST(request: Request) {
  let tempDir: string | undefined;

  try {
    const body = (await request.json()) as GifRequestBody;
    const frames = body.framesDataUrls ?? [];

    if (frames.length < 2) {
      return NextResponse.json(
        { error: "At least 2 frames are required to render a GIF." },
        { status: 400 },
      );
    }

    const fps = clampInteger(body.fps ?? 10, 1, 60, 10);
    const loopCount = clampInteger(body.loopCount ?? 0, 0, 1000, 0);

    tempDir = await mkdtemp(join(tmpdir(), "spritesheeter-gif-"));

    for (let index = 0; index < frames.length; index += 1) {
      const framePath = join(tempDir, `frame_${String(index).padStart(4, "0")}.png`);
      const parsed = parseDataUrl(frames[index]);
      await writeFile(framePath, base64ToBuffer(parsed.data));
    }

    await runFfmpeg(
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        "frame_%04d.png",
        "-vf",
        "palettegen=reserve_transparent=on",
        "palette.png",
      ],
      tempDir,
    );

    await runFfmpeg(
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        "frame_%04d.png",
        "-i",
        "palette.png",
        "-lavfi",
        "paletteuse=dither=floyd_steinberg",
        "-loop",
        String(loopCount),
        "preview.gif",
      ],
      tempDir,
    );

    const gifBytes = await readFile(join(tempDir, "preview.gif"));

    return NextResponse.json({
      gifDataUrl: buildDataUrl("image/gif", gifBytes.toString("base64")),
      fps,
      frameCount: frames.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  }
}
