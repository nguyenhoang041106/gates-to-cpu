# Progress

Newest first. Each milestone ends with a local commit that passes its tests.

## Milestone 5: documents, review and fixes (2026-12-25)

- README, instruction set, how it works (with interview questions), verification, decisions.
- Added a test of the processor built with NAND flip-flops, a longest-gate-chain measure and a
  second game (bounce).
- A separate AI agent reviewed commit 0d1d913 on its own copy. It found no critical defect,
  eight important ones and several smaller ones. Each was fixed; `tests/review.test.js` and the
  `review:` browser tests hold them down. The main ones: the datapath level accepted a wrong
  address on loads; program levels could be passed by typing in the answers; watching a lesson
  run overwrote "My program"; several parts on the workbench had pins nothing could reach.
- Added a level on assembling by hand, so that the course teaches that stage too (30 levels).
- A second agent then reviewed everything changed since that commit. It found no critical
  defect, three important ones (the bounce game queued held keys, the keyboard level accepted
  a program that never waits, an old warning stayed on screen) and six smaller ones. All nine
  are fixed and the testable ones have tests. These last fixes have not been reviewed again.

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

- Put the repository on GitHub (`nguyenhoang041106/gates-to-cpu` was not reachable from the
  build session). The workflow files have never run.
- Try it on a real phone and in Firefox and Safari.
- Ideas not started: a timing view of the longest path, interrupts, saving drawings to a file.
