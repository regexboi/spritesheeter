import sharp from "sharp";
import { NextResponse } from "next/server";
import {
  base64ToBuffer,
  buildDataUrl,
  clampInteger,
  parseDataUrl,
} from "@/lib/image-utils";

export const runtime = "nodejs";

interface SplitRequestBody {
  spritesheetDataUrl?: string;
  rows?: number;
  columns?: number;
  frameWidth?: number;
  frameHeight?: number;
  order?: "row-major" | "column-major";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SplitRequestBody;

    if (!body.spritesheetDataUrl) {
      return NextResponse.json(
        { error: "`spritesheetDataUrl` is required." },
        { status: 400 },
      );
    }

    const rows = clampInteger(body.rows ?? 4, 1, 12, 4);
    const columns = clampInteger(body.columns ?? 4, 1, 12, 4);
    const frameWidth = clampInteger(body.frameWidth ?? 256, 32, 1024, 256);
    const frameHeight = clampInteger(body.frameHeight ?? 256, 32, 1024, 256);
    const totalWidth = columns * frameWidth;
    const totalHeight = rows * frameHeight;

    const { data } = parseDataUrl(body.spritesheetDataUrl);

    const normalizedSpritesheet = await sharp(base64ToBuffer(data))
      .resize(totalWidth, totalHeight, {
        fit: "fill",
      })
      .png()
      .toBuffer();

    const frames: Array<{
      index: number;
      row: number;
      column: number;
      dataUrl: string;
    }> = [];

    const order = body.order ?? "row-major";

    if (order === "column-major") {
      for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
          const frameBuffer = await sharp(normalizedSpritesheet)
            .extract({
              left: column * frameWidth,
              top: row * frameHeight,
              width: frameWidth,
              height: frameHeight,
            })
            .png()
            .toBuffer();

          frames.push({
            index: frames.length,
            row,
            column,
            dataUrl: buildDataUrl("image/png", frameBuffer.toString("base64")),
          });
        }
      }
    } else {
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const frameBuffer = await sharp(normalizedSpritesheet)
            .extract({
              left: column * frameWidth,
              top: row * frameHeight,
              width: frameWidth,
              height: frameHeight,
            })
            .png()
            .toBuffer();

          frames.push({
            index: frames.length,
            row,
            column,
            dataUrl: buildDataUrl("image/png", frameBuffer.toString("base64")),
          });
        }
      }
    }

    return NextResponse.json({
      rows,
      columns,
      frameWidth,
      frameHeight,
      count: frames.length,
      frames,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
