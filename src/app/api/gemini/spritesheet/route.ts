import sharp from "sharp";
import { NextResponse } from "next/server";
import { generateGeminiImage } from "@/lib/gemini";
import {
  base64ToBuffer,
  buildDataUrl,
  clampInteger,
  parseDataUrl,
  toGeminiImagePart,
} from "@/lib/image-utils";
import {
  buildSpritesheetSystemPrompt,
  buildSpritesheetUserPrompt,
} from "@/lib/prompts";
import { nearestAspectRatio } from "@/lib/sizing";

export const runtime = "nodejs";

interface SpritesheetRequestBody {
  referenceImageDataUrl?: string;
  animationPrompt?: string;
  styleNotes?: string;
  model?: string;
  rows?: number;
  columns?: number;
  frameWidth?: number;
  frameHeight?: number;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SpritesheetRequestBody;
    const model = body.model?.trim();

    const animationPrompt = body.animationPrompt?.trim();
    if (!animationPrompt) {
      return NextResponse.json(
        { error: "`animationPrompt` is required." },
        { status: 400 },
      );
    }

    const rows = clampInteger(body.rows ?? 4, 1, 12, 4);
    const columns = clampInteger(body.columns ?? 4, 1, 12, 4);
    const frameWidth = clampInteger(body.frameWidth ?? 256, 32, 1024, 256);
    const frameHeight = clampInteger(body.frameHeight ?? 256, 32, 1024, 256);

    const totalWidth = columns * frameWidth;
    const totalHeight = rows * frameHeight;

    const images = body.referenceImageDataUrl
      ? [toGeminiImagePart(body.referenceImageDataUrl)]
      : [];

    const result = await generateGeminiImage({
      systemPrompt: buildSpritesheetSystemPrompt(
        rows,
        columns,
        frameWidth,
        frameHeight,
      ),
      userPrompt: buildSpritesheetUserPrompt(animationPrompt, body.styleNotes),
      images,
      model,
      aspectRatio: nearestAspectRatio(totalWidth, totalHeight),
      imageSize: "2K",
      temperature: 0.65,
    });

    const parsed = parseDataUrl(result.imageDataUrl);
    const resizedBuffer = await sharp(base64ToBuffer(parsed.data))
      .resize(totalWidth, totalHeight, {
        fit: "fill",
      })
      .png()
      .toBuffer();

    return NextResponse.json({
      ...result,
      imageDataUrl: buildDataUrl("image/png", resizedBuffer.toString("base64")),
      meta: {
        rows,
        columns,
        frameWidth,
        frameHeight,
        width: totalWidth,
        height: totalHeight,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
