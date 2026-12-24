// The workbench's parts and pins, apart from the page so that they can be checked.
const pins = (spec) => spec.map(([name, width]) => ({ name, width }));

export const WORKBENCH = {
  parts: ['NAND', 'NOT', 'AND', 'OR', 'XOR', 'MUX', 'HA', 'FA', 'DLATCH', 'DFF', 'BIT', 'LOW', 'HIGH',
    'SPLIT4', 'JOIN4', 'ADD4', 'INC4', 'REG4', 'MUX4B', 'ADD8', 'REG8', 'MUX8B', 'ALU'],
  // Every width that some part takes or gives has a pin here to meet it.
  inputs: pins([['a', 1], ['b', 1], ['c', 1], ['clk', 1], ['op', 3], ['n', 4], ['p', 8], ['q', 8]]),
  outputs: pins([['x', 1], ['y', 1], ['z', 1], ['m', 4], ['r', 8]]),
};
