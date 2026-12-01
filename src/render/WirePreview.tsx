import { wireRouteVia, type WireObstacle } from '../core/geometry';
import type { Point } from '../core/types';

export function WirePreview({ from, to, obstacles = [], waypoints = [] }: { from: Point; to: Point; obstacles?: readonly WireObstacle[]; waypoints?: readonly Point[] }) {
  const route = wireRouteVia(from, to, obstacles, waypoints);
  return <path d={route.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')} className="circuit-wire-preview" stroke="#ffd166"
    strokeWidth="2" strokeDasharray="4,4" fill="none" pointerEvents="none" />;
}
