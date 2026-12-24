; Bubble sort, drawn as bars. Sixteen random heights (1 to 16) are kept in RAM at
; addresses 64 to 79, and each column is redrawn when its value moves.
DATA = 64

    LDI r1, 3
    ST r1, [CLEAR]
    CLR r6                  ; column
fill:
    LD r1, [RANDOM]
    ANDI r1, 15
    INC r1
    LDI r7, DATA
    ADD r7, r7, r6
    ST r1, [r7]
    CALL bar
    INC r6
    CMPI r6, 16
    JNE fill
    ST r0, [FRAME]

    LDI r5, 15              ; comparisons still to make in this pass
pass:
    CLR r6
compare:
    LDI r7, DATA
    ADD r7, r7, r6
    LD r1, [r7]
    LD r2, [r7 + 1]
    CMP r2, r1
    JHS ordered             ; already the right way round
    ST r2, [r7]
    ST r1, [r7 + 1]
    MOV r1, r2
    CALL bar
    INC r6
    LDI r7, DATA
    ADD r7, r7, r6
    LD r1, [r7]
    CALL bar
    ST r0, [FRAME]
    JMP advance
ordered:
    INC r6
advance:
    CMP r6, r5
    JNE compare
    DEC r5
    JNE pass
    HLT

; Draws column r6 with height r1 (rows count from the top, so fill from below).
; Uses r2 to r4.
bar:
    LDI r2, 0xF0            ; row 15
    ADD r2, r2, r6
    MOV r3, r1              ; pixels still to light
    LDI r4, 16
cell:
    ST r2, [SCREEN_XY]
    CMPI r3, 0
    JEQ dark
    DEC r3
    ST r4, [31]             ; keep the row counter
    LDI r4, 5
    ST r4, [SCREEN]
    LD r4, [31]
    JMP up
dark:
    ST r0, [SCREEN]
up:
    SUBI r2, 16
    DEC r4
    JNE cell
    RET
