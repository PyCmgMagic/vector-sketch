import { getElementAABB } from '../geometry/bounds';
import type { AnchorSide, CanvasElement, ConnectableShapeElement } from '../model/types';

const gap = 40;
const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];

export function getExtensionPlacement(source: ConnectableShapeElement, side: AnchorSide, elements: CanvasElement[]) {
  // The four buttons surround the world-space selection box, even after rotation.
  const horizontal = side === 'left' || side === 'right';
  const along = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  const length = horizontal ? 'width' : 'height';
  const breadth = horizontal ? 'height' : 'width';
  const box = getElementAABB(source);
  const forward = (box[length] + gap) * (side === 'left' || side === 'top' ? -1 : 1);
  const start = box[along] + forward;
  const end = start + box[length];

  // Keep the 40-unit gap in the chosen direction and find the nearest free
  // position on the perpendicular axis. A surrounding frame is a container.
  const blocked: { min: number; max: number }[] = [];
  for (const el of elements) {
    if (!el.visible || el === source || el.type === 'arrow' || el.type === 'line') continue;
    const obstacle = getElementAABB(el);
    if (obstacle[along] >= end || obstacle[along] + obstacle[length] <= start) continue;
    if (el.type === 'frame' && obstacle.x <= box.x && obstacle.y <= box.y
      && obstacle.x + obstacle.width >= box.x + box.width
      && obstacle.y + obstacle.height >= box.y + box.height) continue;
    blocked.push({
      min: obstacle[across] - (box[across] + box[breadth]) - gap,
      max: obstacle[across] + obstacle[breadth] - box[across] + gap,
    });
  }
  blocked.sort((a, b) => a.min - b.min);
  let positive = 0;
  let negative = 0;
  for (const { min, max } of blocked) {
    if (min < positive && positive < max) positive = max;
  }
  for (let i = blocked.length - 1; i >= 0; i--) {
    const { min, max } = blocked[i];
    if (min < negative && negative < max) negative = min;
  }
  const sideways = positive <= -negative ? positive : negative;
  const turn = Math.round((source.rotation % 360) / 90);
  const localSide = (sides.indexOf(side) - turn + 8) % 4;
  return {
    x: source.x + (horizontal ? forward : sideways),
    y: source.y + (horizontal ? sideways : forward),
    startSide: sides[localSide],
    endSide: sides[(localSide + 2) % 4],
  };
}
