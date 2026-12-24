; The first program: print a word and draw a face.
    LDI r1, 'H'
    ST r1, [CHAR]
    LDI r1, 'E'
    ST r1, [CHAR]
    LDI r1, 'L'
    ST r1, [CHAR]
    ST r1, [CHAR]           ; the second L is still in r1
    LDI r1, 'O'
    ST r1, [CHAR]

    LDI r2, 6               ; yellow
    LDI r1, 0x55            ; row 5, column 5: left eye
    CALL dot
    LDI r1, 0x5A            ; right eye
    CALL dot
    LDI r1, 0x94            ; the mouth
    CALL dot
    LDI r1, 0xAB
    CALL dot
    LDI r3, 0xA5            ; bottom of the smile, columns 5 to 10
mouth:
    MOV r1, r3
    ADDI r1, 16             ; one row further down
    CALL dot
    INC r3
    CMPI r3, 0xAB
    JNE mouth
    ST r0, [FRAME]
    HLT

; Lights the pixel at position r1 in colour r2.
dot:
    ST r1, [SCREEN_XY]
    ST r2, [SCREEN]
    RET
