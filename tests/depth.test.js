import test from 'node:test';
import assert from 'node:assert/strict';
import { standardLibrary } from '../src/sim/library.js';
import { flatten } from '../src/sim/flatten.js';
import { longestChain } from '../src/sim/depth.js';

const lib = standardLibrary();

// The same answer found the slow and obvious way: walk back from every end.
function walk(net) {
  const producer = new Map(net.gates.map((g) => [g[2], g]));
  const known = new Map();
  const depth = (n) => {
    if (!producer.has(n)) return 0;
    if (!known.has(n)) known.set(n, 1 + Math.max(depth(producer.get(n)[0]), depth(producer.get(n)[1])));
    return known.get(n);
  };
  return Math.max(...[...Object.values(net.outputs).flat(), ...net.dffs.map((f) => f.d)].map(depth));
}

test('longest chain of gates in small circuits worked out by hand', () => {
  assert.equal(longestChain(flatten(lib, 'NOT')), 1);
  assert.equal(longestChain(flatten(lib, 'AND')), 2);
  assert.equal(longestChain(flatten(lib, 'XOR')), 3);
});

test('longest chain agrees with a plain walk, and grows along a ripple adder', () => {
  for (const name of ['FA', 'ADD4', 'ADD8', 'ALU', 'CPU']) {
    const net = flatten(lib, name);
    assert.equal(longestChain(net), walk(net), name);
  }
  assert.ok(longestChain(flatten(lib, 'ADD8')) > longestChain(flatten(lib, 'ADD4')));
});
