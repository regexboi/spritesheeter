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
import { buildSpritesheetEditSystemPrompt } from "@/lib/prompts";
import { nearestAspectRatio } from "@/lib/sizing";

export const runtime = "nodejs";

interface EditSpritesheetRequestBody {
  spritesheetDataUrl?: string;
  editPrompt?: string;
  maskDataUrl?: string;
  model?: string;
  rows?: number;
  columns?: number;
  frameWidth?: number;
  frameHeight?: number;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as EditSpritesheetRequestBody;
    const model = body.model?.trim();

    if (!body.spritesheetDataUrl) {
      return NextResponse.json(
        { error: "`spritesheetDataUrl` is required." },
        { status: 400 },
      );
    }

    const editPrompt = body.editPrompt?.trim();
    if (!editPrompt) {
      return NextResponse.json(
        { error: "`editPrompt` is required." },
        { status: 400 },
      );
    }

    const rows = clampInteger(body.rows ?? 4, 1, 12, 4);
    const columns = clampInteger(body.columns ?? 4, 1, 12, 4);
    const frameWidth = clampInteger(body.frameWidth ?? 256, 32, 1024, 256);
    const frameHeight = clampInteger(body.frameHeight ?? 256, 32, 1024, 256);
    const totalWidth = columns * frameWidth;
    const totalHeight = rows * frameHeight;

    const parts = [
      { text: "Base spritesheet image:" },
      toGeminiImagePart(body.spritesheetDataUrl),
    ];

    if (body.maskDataUrl) {
      parts.push({ text: "Mask image. White regions are editable." });
      parts.push(toGeminiImagePart(body.maskDataUrl));
    }

    const result = await generateGeminiImage({
      systemPrompt: buildSpritesheetEditSystemPrompt(
        rows,
        columns,
        frameWidth,
        frameHeight,
        Boolean(body.maskDataUrl),
      ),
      userPrompt: `Apply this spritesheet edit request:\n${editPrompt}`,
      images: parts,
      model,
      aspectRatio: nearestAspectRatio(totalWidth, totalHeight),
      imageSize: "2K",
      temperature: 0.55,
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
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
