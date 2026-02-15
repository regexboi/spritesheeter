const SUPPORTED_ASPECT_RATIOS = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "9:16",
  "16:9",
  "21:9",
] as const;

function ratioStringToNumber(ratio: string): number {
  const [w, h] = ratio.split(":").map(Number);
  return w / h;
}

export function nearestAspectRatio(width: number, height: number): string {
  const target = width / height;

  let best: string = SUPPORTED_ASPECT_RATIOS[0];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const ratio of SUPPORTED_ASPECT_RATIOS) {
    const distance = Math.abs(ratioStringToNumber(ratio) - target);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = ratio;
    }
  }

  return best;
}
