export interface ParsedDataUrl {
  mimeType: string;
  data: string;
}

const DATA_URL_PATTERN = /^data:(.+);base64,(.+)$/;

export function parseDataUrl(dataUrl: string): ParsedDataUrl {
  const match = dataUrl.match(DATA_URL_PATTERN);
  if (!match) {
    throw new Error("Expected a base64 data URL.");
  }

  return {
    mimeType: match[1],
    data: match[2],
  };
}

export function buildDataUrl(mimeType: string, base64Data: string): string {
  return `data:${mimeType};base64,${base64Data}`;
}

export function base64ToBuffer(base64Data: string): Buffer {
  return Buffer.from(base64Data, "base64");
}

export function clampInteger(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  const rounded = Math.round(value);
  return Math.max(min, Math.min(max, rounded));
}

export function toGeminiImagePart(dataUrl: string) {
  const { mimeType, data } = parseDataUrl(dataUrl);
  return {
    inlineData: {
      mimeType,
      data,
    },
  };
}
