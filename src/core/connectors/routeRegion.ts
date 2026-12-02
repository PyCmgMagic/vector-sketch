import type { Point } from '../model/types';

export interface Region { left: number; top: number; right: number; bottom: number }

// Include every candidate that could influence the chosen path, even a rejected
// detour. A node moving away from that detour can make it the best route again.
export class RouteRegion implements Region {
  left = Infinity;
  top = Infinity;
  right = -Infinity;
  bottom = -Infinity;

  include(points: Point[]) {
    for (const { x, y } of points) {
      this.left = Math.min(this.left, x);
      this.top = Math.min(this.top, y);
      this.right = Math.max(this.right, x);
      this.bottom = Math.max(this.bottom, y);
    }
  }

  touches(box: Region, padding = 0) {
    return box.left <= this.right + padding && box.right >= this.left - padding
      && box.top <= this.bottom + padding && box.bottom >= this.top - padding;
  }
}
