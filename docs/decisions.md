# Decisions

The build ran unattended on 25 December 2026, with no design approval in between. These
are the choices made and why.

| Decision | Why | Cost |
|---|---|---|
| Plain JavaScript modules, no framework, no build step | Anyone can read it and host it as static files; nothing to keep up to date | More hand-written interface code, no type checking |
| NAND is the only gate; D flip-flop, constant 0 and 1 are the other primitives | One rule that the course can teach from | Gate counts are larger than with real cell libraries |
| Flip-flop is a primitive in the processor, although the course builds it from NAND | A feedback loop would rule out the fast simulator | The processor is not NAND all the way down; a separate test covers the NAND version |
| Memory, screen, keyboard, timer and random numbers are JavaScript | 4096 × 16 bits of ROM out of gates would be too slow and teach nothing new | The "computer from gates" is the processor only |
| Two simulators: levelized and event-driven | Speed for the processor, feedback for the lessons | Two pieces of code to keep consistent |
| Single-cycle, separate program and data memory | The easiest design to follow one instruction at a time | A slow critical path in real hardware |
| 8-bit data, 16-bit instructions, 8 registers | Small enough to draw; 16-bit arithmetic in programs still shows carry | Calculator code is longer |
| Call stack of 8 registers in hardware | No stack pointer to explain | Fixed depth |
| `r0` always zero | Gives `MOV`, `CMP`, `TST` and device addresses without extra instructions | One register fewer |
| Carry means "no borrow" after subtraction | It is what the adder produces | The opposite of x86, so it must be documented |
| Exported gates are checked in Icarus Verilog | A referee that shares no code with this project's simulators | Needs an extra tool; skipped when absent |
| Level checks compare behaviour, not wiring | Any correct design passes | A check is only as good as its test inputs |
| Hand-placed positions for the processor blocks, automatic layout elsewhere | The automatic one made the processor unreadable | Positions must be updated if the processor changes |
| Dark theme only, system fonts, no external assets | Works offline, one look to test | No light theme |
| Program levels with input add three random tests at each check | Typed-in answers must not pass | A failure may show different values on the next try |
| The keyboard level types one key at a time | A program that never waits for a key must not pass | The check runs a few more cycles |
| The subroutine level wants one address called three times, with returns | Its point is the subroutine, not the numbers | A correct answer without `CALL` is refused |
| Watching a lesson run has its own page, with memory and a box to type in | "My program" must not be overwritten, and the lesson's values need to be visible | It starts from the first test values only |
| Saved drawings are checked before loading | An old or damaged one broke the page | A drawing that fails the check is dropped for the starting one |
| Progress kept in the browser's local storage | No server or account | Lost if the browser data is cleared |

## Not done on purpose

- No pipeline, interrupts or writable program memory.
- No account, sharing or cloud save.
- Nothing was pushed or published during the unattended build; both happened after approval.
