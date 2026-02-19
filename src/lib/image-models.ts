export interface GeminiImageModelOption {
  id: string;
  label: string;
}

export const GEMINI_IMAGE_MODEL_OPTIONS: GeminiImageModelOption[] = [
  {
    id: "gemini-2.5-flash-image",
    label: "Gemini 2.5 Flash Image (Fast)",
  },
  {
    id: "gemini-2.5-flash-image-preview",
    label: "Gemini 2.5 Flash Image Preview",
  },
  {
    id: "gemini-3-pro-image-preview",
    label: "Gemini 3 Pro Image Preview",
  },
];

export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image";
