import { NextResponse } from "next/server";
import { generateGeminiImage } from "@/lib/gemini";
import { CHARACTER_GENERATION_SYSTEM_PROMPT } from "@/lib/prompts";

export const runtime = "nodejs";

interface CharacterRequestBody {
  prompt?: string;
  model?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CharacterRequestBody;
    const prompt = body.prompt?.trim();
    const model = body.model?.trim();

    if (!prompt) {
      return NextResponse.json(
        { error: "`prompt` is required." },
        { status: 400 },
      );
    }

    const result = await generateGeminiImage({
      systemPrompt: CHARACTER_GENERATION_SYSTEM_PROMPT,
      userPrompt: `Create a game-ready character image from this request:\n${prompt}`,
      model,
      aspectRatio: "1:1",
      imageSize: "2K",
      temperature: 0.7,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
