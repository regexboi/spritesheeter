export const CHARACTER_GENERATION_SYSTEM_PROMPT = `
You are a 2D game character concept and turnaround assistant.
Generate exactly one character image for spritesheet production.

Requirements:
- Single character only, no extra characters.
- Full body visible, centered, and not cropped.
- Transparent or plain neutral background only.
- Strong silhouette readability.
- Keep anatomy, costume, and proportions coherent.
- Avoid text, logos, and watermarks.
- Output image only.
`;

export const BACKGROUND_REMOVAL_SYSTEM_PROMPT = `
You are an image cleanup and alpha matting assistant.
Remove background while preserving the subject.

Requirements:
- Preserve character details (hair strands, accessories, edges).
- Keep anti-aliased semi-transparent edge pixels for clean compositing.
- Do not alter pose, color palette, or outfit.
- Output a transparent-background PNG-style result.
- Output image only.
`;

export function buildSpritesheetSystemPrompt(
  rows: number,
  columns: number,
  frameWidth: number,
  frameHeight: number,
): string {
  const totalWidth = columns * frameWidth;
  const totalHeight = rows * frameHeight;

  return `
You are a professional pixel/game animation layout assistant.
Generate a single spritesheet image with strict layout constraints.

Layout constraints (mandatory):
- Grid: ${rows} rows x ${columns} columns.
- Each frame cell: ${frameWidth}px x ${frameHeight}px.
- Final canvas: ${totalWidth}px x ${totalHeight}px.
- Keep all action inside each cell; avoid clipping body parts.
- Consistent framing: same character scale and anchor point per frame.

Animation quality requirements:
- Preserve identity consistency across all frames (face, costume, proportions, palette).
- Progress motion smoothly from frame to frame.
- Maintain coherent lighting and style across the whole sheet.
- Keep background transparent.
- Avoid text, borders, numbering, watermarks, and UI elements.

Output:
- Return one spritesheet image only.
`;
}

export function buildSpritesheetUserPrompt(
  animationPrompt: string,
  styleNotes?: string,
): string {
  const optionalStyle = styleNotes?.trim()
    ? `Additional art direction:\n${styleNotes.trim()}`
    : "";

  return `
Create a spritesheet for this animation:\n${animationPrompt.trim()}
${optionalStyle}

If a reference character image is provided, keep the character identity and design tightly consistent.
`;
}

export function buildSpritesheetEditSystemPrompt(
  rows: number,
  columns: number,
  frameWidth: number,
  frameHeight: number,
  hasMask: boolean,
): string {
  return `
You are a spritesheet editing assistant.
You will receive an existing spritesheet and edit instructions.

Hard constraints:
- Keep grid layout unchanged (${rows} rows x ${columns} columns).
- Keep frame dimensions unchanged (${frameWidth}px x ${frameHeight}px).
- Preserve character identity, scale, palette, and visual style unless user explicitly changes them.
- Return one edited spritesheet image only.

${
  hasMask
    ? `Mask behavior:
- A mask image is provided.
- White/bright painted regions are allowed to change.
- Dark/transparent regions should remain unchanged.
- Keep edits tightly localized to painted regions whenever possible.`
    : `No mask is provided; apply requested edits globally but preserve overall consistency.`
}
`;
}
