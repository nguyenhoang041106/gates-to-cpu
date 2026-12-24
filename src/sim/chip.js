// A chip is plain data: pins, parts and wires. The same shape is used for the
// built-in library, the guided levels and circuits drawn in the editor.
//
//   { name, inputs:[{name,width}], outputs:[{name,width}],
//     parts:[{id, chip, x?, y?}], wires:[[source, destination]] }
//
// A wire end is "pin" (a pin of this chip) or "part.pin", optionally followed by
// a bit slice "[hi:lo]" or "[bit]". Bit 0 is the least significant.

export const PRIMITIVES = {
  NAND: { inputs: [{ name: 'a', width: 1 }, { name: 'b', width: 1 }], outputs: [{ name: 'out', width: 1 }] },
  DFF: { inputs: [{ name: 'd', width: 1 }, { name: 'clk', width: 1 }], outputs: [{ name: 'q', width: 1 }] },
  LOW: { inputs: [], outputs: [{ name: 'out', width: 1 }] },
  HIGH: { inputs: [], outputs: [{ name: 'out', width: 1 }] },
};

export function createLibrary(base) {
  const lib = new Map(base || []);
  for (const [name, p] of Object.entries(PRIMITIVES)) {
    lib.set(name, { name, primitive: true, inputs: p.inputs, outputs: p.outputs });
  }
  return lib;
}

export function getChip(lib, name) {
  const def = lib.get(name);
  if (!def) throw new Error(`unknown chip "${name}"`);
  return def;
}

export function pinOf(def, pin) {
  return def.inputs.find((p) => p.name === pin) || def.outputs.find((p) => p.name === pin);
}

const pins = (spec) => Object.entries(spec).map(([name, width]) => ({ name, width }));

// A signal is a run of bits on some pin: { ref, lo, width, full }.
const sig = (ref, width) => ({ ref, lo: 0, width, full: width });

export function sliceText(s) {
  if (s.lo === 0 && s.width === s.full) return s.ref;
  if (s.width === 1) return `${s.ref}[${s.lo}]`;
  return `${s.ref}[${s.lo + s.width - 1}:${s.lo}]`;
}

// Builds a chip definition with code and adds it to the library.
export function define(lib, name, inputs, outputs, build) {
  const def = { name, inputs: pins(inputs), outputs: pins(outputs), parts: [], wires: [] };
  const counts = {};
  const widthIn = (list, pin) => {
    const p = list.find((x) => x.name === pin);
    if (!p) throw new Error(`${name}: no pin "${pin}"`);
    return p.width;
  };

  // value: a signal, or an array of signals joined least significant first.
  const drive = (value, destRef, destWidth) => {
    const list = Array.isArray(value) ? value : [value];
    let offset = 0;
    for (const s of list) {
      const dest = { ref: destRef, lo: offset, width: s.width, full: destWidth };
      def.wires.push([sliceText(s), sliceText(dest)]);
      offset += s.width;
    }
    if (offset !== destWidth) throw new Error(`${name}: ${destRef} is ${destWidth} bits, given ${offset}`);
  };

  const c = {
    in: (pin) => sig(pin, widthIn(def.inputs, pin)),
    bit: (s, i) => ({ ref: s.ref, lo: s.lo + i, width: 1, full: s.full }),
    bits: (s, hi, lo) => ({ ref: s.ref, lo: s.lo + lo, width: hi - lo + 1, full: s.full }),
    out: (pin, value) => drive(value, pin, widthIn(def.outputs, pin)),
    part(chipName, conn = {}, id) {
      const child = getChip(lib, chipName);
      const base = chipName.toLowerCase();
      counts[base] = (counts[base] || 0) + 1;
      const partId = id || `${base}${counts[base]}`;
      def.parts.push({ id: partId, chip: chipName });
      const handle = {
        id: partId,
        pin: (p) => ({ ref: `${partId}.${p}`, width: widthIn(child.inputs, p) }),
      };
      for (const p of child.outputs) handle[p.name] = sig(`${partId}.${p.name}`, p.width);
      for (const [p, value] of Object.entries(conn)) {
        drive(value, `${partId}.${p}`, widthIn(child.inputs, p));
      }
      return handle;
    },
    // The first output of a new part.
    gate(chipName, conn, id) {
      const h = c.part(chipName, conn, id);
      return h[getChip(lib, chipName).outputs[0].name];
    },
    connect: (value, dest) => drive(value, dest.ref, dest.width),
    low: () => c.gate('LOW'),
    high: () => c.gate('HIGH'),
  };

  build(c);
  lib.set(name, def);
  return def;
}
