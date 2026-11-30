import { wirePath, type WireObstacle } from '../core/geometry';
import type { Point } from '../core/types';

export function WirePreview({ from, to, obstacles = [] }: { from: Point; to: Point; obstacles?: readonly WireObstacle[] }) {
  return <path d={wirePath(from, to, obstacles)} className="circuit-wire-preview" stroke="#ffd166"
    strokeWidth="2" strokeDasharray="4,4" fill="none" pointerEvents="none" />;
}
