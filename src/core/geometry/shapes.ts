import type { Bounds } from '../model/types';

export function rotatedShapeBounds({ x, y, width, height, rotation }: Bounds & { rotation: number }): Bounds {
  if (rotation % 180 === 0) return { x, y, width, height };
  const radians = rotation * Math.PI / 180;
  const cos = rotation % 90 === 0 ? 0 : Math.abs(Math.cos(radians));
  const sin = rotation % 90 === 0 ? 1 : Math.abs(Math.sin(radians));
  const w = cos * width + sin * height;
  const h = sin * width + cos * height;
  return { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h };
}

export function cylinderCapRadius(height: number): number {
  return Math.min(14, height * 0.18);
}

export function parallelogramSkew(width: number, skewRatio = 0.16): number {
  return Math.min(width * skewRatio, width * 0.3);
}

export function documentWaveHeight(height: number): number {
  return Math.min(14, height * 0.16);
}

export function cylinderPaths({ x, y, width, height }: Bounds, format: (value: number) => string = String) {
  const ry = cylinderCapRadius(height);
  const right = format(x + width);
  const capY = format(y + ry);
  const bottomY = format(y + height - ry);
  const rx = format(width / 2);
  const radiusY = format(ry);
  const topArc = `M ${format(x)} ${capY} A ${rx} ${radiusY} 0 0`;
  return {
    outer: `${topArc} 1 ${right} ${capY} L ${right} ${bottomY} A ${rx} ${radiusY} 0 0 1 ${format(x)} ${bottomY} Z`,
    inner: `${topArc} 0 ${right} ${capY}`,
  };
}

export function documentPath({ x, y, width, height }: Bounds, format: (value: number) => string = String): string {
  const wave = documentWaveHeight(height);
  const bottom = y + height;
  const right = format(x + width);
  const waveY = format(bottom - wave);
  return `M ${format(x)} ${format(y)} L ${right} ${format(y)} L ${right} ${waveY}`
    + ` Q ${format(x + 0.75 * width)} ${format(bottom - 2.1 * wave)} ${format(x + width / 2)} ${waveY}`
    + ` Q ${format(x + 0.25 * width)} ${format(bottom + 0.2 * wave)} ${format(x)} ${waveY} Z`;
}
