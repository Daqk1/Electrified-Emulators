import { COMPONENT_TEMPLATES } from './templates';
import type { CircuitState, CircuitWire, ComponentType, PinRef, Point } from './types';

export function snap(value: number, enabled = true, gridSize = 20): number {
  return enabled ? Math.round(value / gridSize) * gridSize : value;
}

export function rotatePoint(point: Point, degrees: number): Point {
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

export function getPinAbsolutePosition(circuit: CircuitState, ref: PinRef): Point | null {
  const component = circuit.components.find((part) => part.id === ref.compId);
  if (!component) return null;
  const pin = COMPONENT_TEMPLATES[component.type].pins.find((item) => item.id === ref.pinId);
  if (!pin) return null;
  const rotated = rotatePoint({ x: pin.relX, y: pin.relY }, component.rotation);
  return { x: component.x + rotated.x, y: component.y + rotated.y };
}

export type WireObstacle = { left: number; top: number; right: number; bottom: number };
export type WireRoute = Point[];
const WIRE_CLEARANCE = 4;
const GEOMETRY_EPSILON = 1e-8;

const COMPONENT_BODY_BOUNDS: Record<ComponentType, WireObstacle> = {
  resistor: { left: -20, top: -11, right: 20, bottom: 11 },
  capacitor: { left: -9, top: -15, right: 9, bottom: 15 },
  inductor: { left: -20, top: -9, right: 20, bottom: 9 },
  switch: { left: -14, top: -12, right: 14, bottom: 3 },
  led: { left: -12, top: -12, right: 12, bottom: 12 },
  diode: { left: -12, top: -12, right: 12, bottom: 12 },
  dc_source: { left: -17, top: -17, right: 17, bottom: 17 },
  ground: { left: -16, top: 4, right: 16, bottom: 18 },
  and_gate: { left: -18, top: -16, right: 16, bottom: 16 },
  or_gate: { left: -18, top: -16, right: 16, bottom: 16 },
};

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function routeClear(route: readonly Point[], obstacles: readonly WireObstacle[]): boolean {
  for (let index = 0; index < route.length - 1; index += 1) {
    const start = route[index]!;
    const end = route[index + 1]!;
    if (samePoint(start, end)) continue;
    for (const obstacle of obstacles) {
      if (start.y === end.y) {
        const overlapsX = Math.max(start.x, end.x) > obstacle.left + GEOMETRY_EPSILON
          && Math.min(start.x, end.x) < obstacle.right - GEOMETRY_EPSILON;
        if (overlapsX && start.y > obstacle.top + GEOMETRY_EPSILON && start.y < obstacle.bottom - GEOMETRY_EPSILON) return false;
      } else if (start.x === end.x) {
        const overlapsY = Math.max(start.y, end.y) > obstacle.top + GEOMETRY_EPSILON
          && Math.min(start.y, end.y) < obstacle.bottom - GEOMETRY_EPSILON;
        if (overlapsY && start.x > obstacle.left + GEOMETRY_EPSILON && start.x < obstacle.right - GEOMETRY_EPSILON) return false;
      }
    }
  }
  return true;
}

export function getWireObstacles(circuit: CircuitState): WireObstacle[] {
  return circuit.components
    .map((component) => {
      const symbol = COMPONENT_BODY_BOUNDS[component.type];
      const pins = COMPONENT_TEMPLATES[component.type].pins;
      // Include terminal leads. Routing adds clearance below, putting the final
      // boundary at each pin so only exterior or perpendicular approaches fit.
      const body = {
        left: Math.min(symbol.left, ...pins.map((pin) => pin.relX + WIRE_CLEARANCE)),
        right: Math.max(symbol.right, ...pins.map((pin) => pin.relX - WIRE_CLEARANCE)),
        top: Math.min(symbol.top, ...pins.map((pin) => pin.relY + WIRE_CLEARANCE)),
        bottom: Math.max(symbol.bottom, ...pins.map((pin) => pin.relY - WIRE_CLEARANCE)),
      };
      const radians = component.rotation * Math.PI / 180;
      const cos = Math.abs(Math.cos(radians));
      const sin = Math.abs(Math.sin(radians));
      const halfWidth = ((body.right - body.left) * cos + (body.bottom - body.top) * sin) / 2;
      const halfHeight = ((body.right - body.left) * sin + (body.bottom - body.top) * cos) / 2;
      const centerOffset = rotatePoint({
        x: (body.left + body.right) / 2,
        y: (body.top + body.bottom) / 2,
      }, component.rotation);
      return {
        left: component.x + centerOffset.x - halfWidth,
        top: component.y + centerOffset.y - halfHeight,
        right: component.x + centerOffset.x + halfWidth,
        bottom: component.y + centerOffset.y + halfHeight,
      };
    });
}

export function wireRoute(
  from: Point,
  to: Point,
  obstacles: readonly WireObstacle[] = [],
  preferElbow = false,
): WireRoute {
  // Leave room for both the wire stroke and the symbol stroke.
  obstacles = obstacles.map(({ left, top, right, bottom }) => ({
    left: left - WIRE_CLEARANCE, top: top - WIRE_CLEARANCE,
    right: right + WIRE_CLEARANCE, bottom: bottom + WIRE_CLEARANCE,
  }));
  const inside = (point: Point) => obstacles.some((obstacle) =>
    point.x > obstacle.left + GEOMETRY_EPSILON && point.x < obstacle.right - GEOMETRY_EPSILON
    && point.y > obstacle.top + GEOMETRY_EPSILON && point.y < obstacle.bottom - GEOMETRY_EPSILON);
  if (inside(from) || inside(to)) return [];
  const xCandidates = [
    ...(preferElbow ? [to.x, from.x] : []),
    (from.x + to.x) / 2,
    ...obstacles.flatMap((obstacle) => [obstacle.left, obstacle.right]),
  ];
  const yCandidates = [
    (from.y + to.y) / 2,
    ...obstacles.flatMap((obstacle) => [obstacle.top, obstacle.bottom]),
  ];
  const candidates = [
    ...xCandidates.map((x) => [from, { x, y: from.y }, { x, y: to.y }, to] as [Point, Point, Point, Point]),
    ...yCandidates.map((y) => [from, { x: from.x, y }, { x: to.x, y }, to] as [Point, Point, Point, Point]),
  ].filter((route) => routeClear(route, obstacles));
  const simpleRoute = candidates.sort((a, b) => routeLength(a) - routeLength(b))[0];
  if (simpleRoute) return simpleRoute;

  const clearance = 12;
  const detourCandidates = [
    ...obstacles.flatMap((obstacle) => [
      [from, { x: obstacle.left - clearance, y: from.y }, { x: obstacle.left - clearance, y: to.y }, to],
      [from, { x: obstacle.right + clearance, y: from.y }, { x: obstacle.right + clearance, y: to.y }, to],
      [from, { x: from.x, y: obstacle.top - clearance }, { x: to.x, y: obstacle.top - clearance }, to],
      [from, { x: from.x, y: obstacle.bottom + clearance }, { x: to.x, y: obstacle.bottom + clearance }, to],
    ] as [Point, Point, Point, Point][]),
  ].filter((route) => routeClear(route, obstacles));
  const detour = detourCandidates.sort((a, b) => routeLength(a) - routeLength(b))[0];
  if (detour) return detour;

  // Search a rectilinear grid through obstacle edges when more bends are needed.
  const xs = [...new Set([from.x, to.x, ...obstacles.flatMap((o) => [o.left, o.right])])].sort((a, b) => a - b);
  const ys = [...new Set([from.y, to.y, ...obstacles.flatMap((o) => [o.top, o.bottom])])].sort((a, b) => a - b);
  const width = xs.length;
  const start = ys.indexOf(from.y) * width + xs.indexOf(from.x);
  const goal = ys.indexOf(to.y) * width + xs.indexOf(to.x);
  const pointAt = (id: number): Point => ({ x: xs[id % width]!, y: ys[Math.floor(id / width)]! });
  const parents = new Map<number, number>([[start, start]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    if (current === goal) {
      const route = [pointAt(current)];
      let previous = current;
      while (previous !== start) {
        previous = parents.get(previous)!;
        route.push(pointAt(previous));
      }
      route.reverse();
      return route.filter((point, index) => {
        const before = route[index - 1];
        const after = route[index + 1];
        return !before || !after || !((before.x === point.x && point.x === after.x)
          || (before.y === point.y && point.y === after.y));
      });
    }
    const x = current % width;
    const y = Math.floor(current / width);
    const neighbors = [
      ...(x > 0 ? [current - 1] : []), ...(x + 1 < width ? [current + 1] : []),
      ...(y > 0 ? [current - width] : []), ...(y + 1 < ys.length ? [current + width] : []),
    ];
    for (const next of neighbors) {
      if (parents.has(next) || !routeClear([pointAt(current), pointAt(next)], obstacles)) continue;
      parents.set(next, current);
      queue.push(next);
    }
  }
  return []; // Never fall back to a path through a component.

}

// Preserve every clicked point while routing each leg around component bodies.
export function wireRouteVia(from: Point, to: Point, obstacles: readonly WireObstacle[], waypoints: readonly Point[] = []): Point[] {
  if (!waypoints.length) return wireRoute(from, to, obstacles);
  const points = [from, ...waypoints, to];
  const route: Point[] = [from];
  for (let index = 1; index < points.length; index++) {
    const leg = wireRoute(points[index - 1]!, points[index]!, obstacles, true);
    if (!leg.length) return [];
    for (const point of leg) if (!samePoint(route.at(-1)!, point)) route.push(point);
  }
  return route;
}

function routeLength(route: readonly Point[]): number {
  return route.slice(1).reduce((total, point, index) => {
    const previous = route[index]!;
    return total + Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y);
  }, 0);
}

export function wirePath(
  from: Point,
  to: Point,
  obstacles: readonly WireObstacle[] = [],
): string {
  return wireRoute(from, to, obstacles)
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
}

export function distToSegment(point: Point, start: Point, end: Point): number {
  const lengthSquared = (start.x - end.x) ** 2 + (start.y - end.y) ** 2;
  if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const projection = ((point.x - start.x) * (end.x - start.x)
    + (point.y - start.y) * (end.y - start.y)) / lengthSquared;
  const t = Math.max(0, Math.min(1, projection));
  return Math.hypot(
    point.x - (start.x + t * (end.x - start.x)),
    point.y - (start.y + t * (end.y - start.y)),
  );
}

// Completed wires reuse their saved geometry instead of following live obstacles.
export function getCircuitWireRoute(circuit: CircuitState, wire: CircuitWire): Point[] | null {
  if (wire.route) return wire.route;
  const from = wire.fromPosition ?? getPinAbsolutePosition(circuit, wire.from);
  const to = wire.toPosition ?? getPinAbsolutePosition(circuit, wire.to);
  return from && to ? wireRoute(from, to, getWireObstacles(circuit)) : null;
}
