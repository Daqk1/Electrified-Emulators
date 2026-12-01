import { getPinAbsolutePosition, getCircuitWireRoute } from './geometry';
import { getNextLabel } from './labels';
import { COMPONENT_TEMPLATES } from './templates';
import type { CircuitComponent, CircuitState, CircuitWire, ComponentType, PinRef, Point, Selection } from './types';

export function cloneCircuit(circuit: CircuitState): CircuitState {
  return {
    components: circuit.components.map((component) => ({ ...component })),
    wires: circuit.wires.map((wire) => ({ ...wire, from: { ...wire.from }, to: { ...wire.to },
      ...(wire.route ? { route: wire.route.map((point) => ({ ...point })) } : {}),
      ...(wire.fromPosition ? { fromPosition: { ...wire.fromPosition } } : {}),
      ...(wire.toPosition ? { toPosition: { ...wire.toPosition } } : {}),
    })),
  };
}

export function hasId(circuit: CircuitState, id: string): boolean {
  return circuit.components.some((component) => component.id === id)
    || circuit.wires.some((wire) => wire.id === id);
}

export function createComponent(
  circuit: CircuitState, type: ComponentType, position: Point, id: string,
): CircuitComponent {
  if (!id || hasId(circuit, id)) throw new Error('A new component requires a unique, nonempty ID.');
  const template = COMPONENT_TEMPLATES[type];
  return {
    id, type, label: getNextLabel(circuit.components, template.prefix), value: template.defaultValue,
    x: position.x, y: position.y, rotation: 0,
  };
}

export function addComponent(circuit: CircuitState, component: CircuitComponent): CircuitState {
  if (!component.id || hasId(circuit, component.id)) return circuit;
  return { ...circuit, wires: fixWirePositions(circuit), components: [...circuit.components, { ...component }] };
}

// Capture endpoints before any component transform so completed wires stay fixed.
function fixWirePositions(circuit: CircuitState): CircuitWire[] {
  return circuit.wires.map((wire) => {
    const fromPosition = wire.fromPosition ?? getPinAbsolutePosition(circuit, wire.from);
    const toPosition = wire.toPosition ?? getPinAbsolutePosition(circuit, wire.to);
    if (wire.fromPosition && wire.toPosition && wire.route) return wire;
    const route = getCircuitWireRoute(circuit, wire);
    return fromPosition && toPosition && route ? { ...wire, fromPosition, toPosition, route } : wire;
  });
}

export function moveComponent(circuit: CircuitState, id: string, position: Point): CircuitState {
  if (!circuit.components.some((component) => component.id === id)) return circuit;
  return {
    ...circuit,
    wires: fixWirePositions(circuit),
    components: circuit.components.map((component) => component.id === id
      ? { ...component, x: position.x, y: position.y } : component),
  };
}

export function updateComponent(
  circuit: CircuitState, id: string, fields: Partial<Pick<CircuitComponent, 'label' | 'value'>>,
): CircuitState {
  if (!circuit.components.some((component) => component.id === id)) return circuit;
  return {
    ...circuit,
    components: circuit.components.map((component) => component.id === id ? { ...component, ...fields } : component),
  };
}

export function rotateSelected(circuit: CircuitState, selection: Selection): CircuitState {
  if (selection?.type !== 'component') return circuit;
  const component = circuit.components.find((part) => part.id === selection.id);
  if (!component) return circuit;
  return {
    ...circuit,
    wires: fixWirePositions(circuit),
    components: circuit.components.map((part) => part.id === component.id
      ? { ...part, rotation: (part.rotation + 90) % 360 } : part),
  };
}

export function deleteSelected(circuit: CircuitState, selection: Selection): CircuitState {
  if (!selection) return circuit;
  if (selection.type === 'component') {
    if (!circuit.components.some((component) => component.id === selection.id)) return circuit;
    return {
      components: circuit.components.filter((component) => component.id !== selection.id),
      wires: fixWirePositions(circuit),
    };
  }
  if (!circuit.wires.some((wire) => wire.id === selection.id)) return circuit;
  return { ...circuit, wires: circuit.wires.filter((wire) => wire.id !== selection.id) };
}

export function samePin(a: PinRef, b: PinRef): boolean {
  return a.compId === b.compId && a.pinId === b.pinId;
}

export function hasPin(circuit: CircuitState, ref: PinRef): boolean {
  const component = circuit.components.find((part) => part.id === ref.compId);
  return component !== undefined && COMPONENT_TEMPLATES[component.type].pins.some((pin) => pin.id === ref.pinId);
}

export function isDuplicateWire(wires: readonly CircuitWire[], from: PinRef, to: PinRef): boolean {
  return wires.some((wire) => (samePin(wire.from, from) && samePin(wire.to, to))
    || (samePin(wire.from, to) && samePin(wire.to, from)));
}

export function canConnect(circuit: CircuitState, from: PinRef, to: PinRef): boolean {
  return hasPin(circuit, from) && hasPin(circuit, to) && !samePin(from, to)
    && !isDuplicateWire(circuit.wires, from, to);
}

export function addWire(circuit: CircuitState, wire: CircuitWire): CircuitState {
  // Deleted components leave fixed wire ends behind. They need saved geometry
  // to survive saving/loading; an invalid pin on an existing component is still rejected.
  const validEnd = (end: 'from' | 'to') => {
    const ref = wire[end];
    const position = end === 'from' ? wire.route?.[0] ?? wire.fromPosition : wire.route?.at(-1) ?? wire.toPosition;
    return hasPin(circuit, ref) || (!circuit.components.some((part) => part.id === ref.compId)
      && position !== undefined && Number.isFinite(position.x) && Number.isFinite(position.y));
  };
  if (!wire.id || hasId(circuit, wire.id) || samePin(wire.from, wire.to)
    || isDuplicateWire(circuit.wires, wire.from, wire.to) || !validEnd('from') || !validEnd('to')) return circuit;
  return {
    ...circuit,
    wires: [...circuit.wires, { ...wire, from: { ...wire.from }, to: { ...wire.to } }],
  };
}

export function isPinConnected(circuit: CircuitState, ref: PinRef): boolean {
  const position = getPinAbsolutePosition(circuit, ref);
  if (!position) return false;
  return circuit.wires.some((wire) => (['from', 'to'] as const).some((end) => {
    if (!samePin(wire[end], ref)) return false;
    const endpoint = end === 'from'
      ? wire.route?.[0] ?? wire.fromPosition
      : wire.route?.at(-1) ?? wire.toPosition;
    // Legacy wires without saved geometry still terminate at their pins.
    return !endpoint || Math.hypot(position.x - endpoint.x, position.y - endpoint.y) < 1e-6;
  }));
}
