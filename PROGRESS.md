# Progress

Newest first. Each milestone ends with a local commit that passes its tests.

## Milestone 4: browser app (2026-12-25)

- Course view with 29 levels, a circuit editor (mouse and touch), and an assembly editor.
- Computer view: assembler, screen, number and text displays, keys, registers, listing,
  and a live drawing of the processor that opens down to NAND gates.
- Workbench for free building, and a reference page.
- Browser tests in Chrome at 1366 px and 375 px (`npm run e2e`): 18 of 18 pass.
- Found by looking and by the browser tests, then fixed: new parts landed on top of the
  input pins; pins were too small for a finger; snake crashed before the player could
  press a key; the arithmetic unit and wide selectors were drawn as unreadably tall
  columns.

## Milestone 3: programs (2026-12-25)

- Calculator, snake, paint, hello, fibonacci, primes and bubble sort, run on the gate CPU.
- 29 levels with checks against specifications written separately from the solutions.
- Exported netlist simulated in Icarus Verilog and compared cycle by cycle.

## Milestone 2: processor (2026-12-25)

- Instruction set, assembler, emulator and gate-level CPU that agree in lockstep.

## Milestone 1: simulator (2026-12-25)

- Gate-level simulator (compiled and event-driven) and a chip library built from NAND.

## Next

Documentation, an independent review by a separate agent, fixes and improvements.
