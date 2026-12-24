// Whether a drawing read back from storage still makes sense: every part exists
// and every wire joins real pins. Storage can hold an old or damaged drawing.
import { parseEnd } from '../sim/flatten.js';

export function usableCircuit(library, inputs, outputs, circuit) {
  if (!circuit || !Array.isArray(circuit.parts) || !Array.isArray(circuit.wires)) return false;
  const parts = new Map();
  for (const part of circuit.parts) {
    if (!part || typeof part.id !== 'string' || parts.has(part.id) || !library.has(part.chip)) return false;
    if ([part.x, part.y].some((at) => at !== undefined && !Number.isFinite(at))) return false;
    parts.set(part.id, library.get(part.chip));
  }
  return circuit.wires.every((wire) => Array.isArray(wire) && wire.length === 2
    && wire.every((end, i) => {
      if (typeof end !== 'string') return false;
      let at;
      try { at = parseEnd(end); } catch { return false; }
      const source = i === 0;
      let pins;
      if (at.part === null) pins = source ? inputs : outputs;
      else {
        const def = parts.get(at.part);
        if (!def) return false;
        pins = source ? def.outputs : def.inputs;
      }
      const pin = pins.find((p) => p.name === at.pin);
      return Boolean(pin) && (at.lo === null || (at.lo <= at.hi && at.hi < pin.width));
    }));
}
