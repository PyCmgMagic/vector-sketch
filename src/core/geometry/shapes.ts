export function cylinderCapRadius(height: number): number {
  return Math.min(14, height * 0.18);
}

export function parallelogramSkew(width: number, skewRatio = 0.16): number {
  return Math.min(width * skewRatio, width * 0.3);
}

export function documentWaveHeight(height: number): number {
  return Math.min(14, height * 0.16);
}
