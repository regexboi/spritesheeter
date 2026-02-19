import { GoogleGenAI, type Part } from "@google/genai";
import { buildDataUrl } from "@/lib/image-utils";
import { DEFAULT_GEMINI_IMAGE_MODEL as FALLBACK_GEMINI_IMAGE_MODEL } from "@/lib/image-models";

export const DEFAULT_GEMINI_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL ?? FALLBACK_GEMINI_IMAGE_MODEL;

interface GenerateImageOptions {
  userPrompt: string;
  systemPrompt: string;
  model?: string;
  images?: Part[];
  temperature?: number;
  aspectRatio?: string;
  imageSize?: "1K" | "2K" | "4K";
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY environment variable.");
  }

  return new GoogleGenAI({ apiKey });
}

export async function generateGeminiImage({
  userPrompt,
  systemPrompt,
  model = DEFAULT_GEMINI_IMAGE_MODEL,
  images = [],
  temperature = 0.6,
  aspectRatio = "1:1",
  imageSize = "2K",
}: GenerateImageOptions): Promise<{ imageDataUrl: string; text?: string }> {
  const ai = getClient();

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }, ...images],
      },
    ],
    config: {
      systemInstruction: systemPrompt,
      responseModalities: ["IMAGE", "TEXT"],
      temperature,
      imageConfig: {
        aspectRatio,
        imageSize,
      },
    },
  });

  const candidates = response.candidates ?? [];
  const firstCandidate = candidates[0];
  if (!firstCandidate?.content?.parts) {
    const blockReason = response.promptFeedback?.blockReason;
    const reason = blockReason ? `Blocked: ${blockReason}` : "No candidate output.";
    throw new Error(`Gemini returned no usable result. ${reason}`);
  }

  const parts = firstCandidate.content.parts;
  const imagePart = parts.find((part) => part.inlineData?.data && part.inlineData.mimeType);

  if (!imagePart?.inlineData?.data || !imagePart.inlineData.mimeType) {
    throw new Error("Gemini did not return an image in the first candidate.");
  }

  const textPart = parts.find((part) => part.text?.trim());

  return {
    imageDataUrl: buildDataUrl(imagePart.inlineData.mimeType, imagePart.inlineData.data),
    text: textPart?.text,
  };
}
