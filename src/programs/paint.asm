; A tiny drawing program. w a s d move the pen, 1 to 7 choose a colour,
; 0 lifts the pen (rubs out), x clears the screen.
    LDI r1, 0x77            ; r1 = pen position, r2 = colour
    LDI r2, 2
draw:
    ST r1, [SCREEN_XY]
    ST r2, [SCREEN]
    ST r0, [FRAME]
key:
    LD r3, [KEY]
    CMPI r3, 0
    JEQ key
    CMPI r3, 'w'
    JNE not_w
    SUBI r1, 16             ; wraps from the top row to the bottom
    JMP draw
not_w:
    CMPI r3, 's'
    JNE not_s
    ADDI r1, 16
    JMP draw
not_s:
    CMPI r3, 'a'
    JNE not_a
    MOV r4, r1              ; stay in the same row
    ANDI r4, 15
    JNE left
    ADDI r1, 16
left:
    DEC r1
    JMP draw
not_a:
    CMPI r3, 'd'
    JNE not_d
    INC r1
    MOV r4, r1
    ANDI r4, 15
    JNE draw
    SUBI r1, 16
    JMP draw
not_d:
    CMPI r3, 'x'
    JNE not_x
    LDI r4, 1
    ST r4, [CLEAR]
    JMP draw
not_x:
    CMPI r3, '0'
    JLO key
    CMPI r3, '8'
    JHS key
    MOV r2, r3
    SUBI r2, '0'
    JMP draw
