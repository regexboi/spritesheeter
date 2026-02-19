import { NextResponse } from "next/server";
import { generateGeminiImage } from "@/lib/gemini";
import { toGeminiImagePart } from "@/lib/image-utils";
import { BACKGROUND_REMOVAL_SYSTEM_PROMPT } from "@/lib/prompts";

export const runtime = "nodejs";

interface BackgroundRemoveRequestBody {
  imageDataUrl?: string;
  model?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as BackgroundRemoveRequestBody;
    const imageDataUrl = body.imageDataUrl;
    const model = body.model?.trim();

    if (!imageDataUrl) {
      return NextResponse.json(
        { error: "`imageDataUrl` is required." },
        { status: 400 },
      );
    }

    const result = await generateGeminiImage({
      systemPrompt: BACKGROUND_REMOVAL_SYSTEM_PROMPT,
      userPrompt:
        "Remove the background from this character image and keep the subject unchanged.",
      images: [toGeminiImagePart(imageDataUrl)],
      model,
      aspectRatio: "1:1",
      imageSize: "2K",
      temperature: 0.2,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
