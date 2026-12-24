; Keep the ball up. Press any key to start, move the paddle with a and d.
; A hit with the end of the paddle sends the ball that way. After a miss, press r.

X = 0
Y = 1
DX = 2              ; 1 or 255, which is -1
DY = 3
PADDLE = 4          ; column of its left end, 0 to 13
SCORE = 5
LAST = 6            ; timer value at the last move
NX = 7              ; where the ball is about to go
NY = 8

BALL = 6            ; colours
BAT = 1
STEP = 4            ; timer ticks between moves

start:
    LDI r1, 3
    ST r1, [CLEAR]
    ST r0, [NUM_LO]
    ST r0, [NUM_HI]
    ST r0, [SCORE]
    LDI r1, 7
    ST r1, [X]
    LDI r1, 1
    ST r1, [Y]
    ST r1, [DX]
    ST r1, [DY]
    LDI r1, 6
    ST r1, [PADDLE]
    CALL paint_paddle
    LDI r2, BALL
    CALL paint_ball
    ST r0, [FRAME]

ready:
    LD r1, [KEY]
    CMPI r1, 0
    JEQ ready
    LD r1, [TIMER]
    ST r1, [LAST]

wait:
    LD r1, [TIMER]
    LD r2, [LAST]
    SUB r3, r1, r2
    CMPI r3, STEP
    JLO wait
    ST r1, [LAST]

    ; ---- the paddle: only the newest key counts, so a held key cannot pile up ----
    LD r1, [KEY]
newer:
    LD r2, [KEY]
    CMPI r2, 0
    JEQ steer
    MOV r1, r2
    JMP newer
steer:
    LD r2, [PADDLE]
    CMPI r1, 'a'
    JNE not_left
    CMPI r2, 0
    JEQ moved
    DEC r2
    JMP moved
not_left:
    CMPI r1, 'd'
    JNE moved
    CMPI r2, 13
    JEQ moved
    INC r2
moved:
    ST r2, [PADDLE]

    CLR r2                  ; rub out the ball
    CALL paint_ball

    ; ---- sideways, turning at the walls ----
    LD r1, [X]
    LD r2, [DX]
    ADD r3, r1, r2
    CMPI r3, 16             ; -1 is 255, so this catches both sides
    JLO x_ok
    SUB r2, r0, r2
    ST r2, [DX]
    ADD r3, r1, r2
x_ok:
    ST r3, [NX]

    ; ---- up and down ----
    LD r1, [Y]
    LD r2, [DY]
    ADD r3, r1, r2
    CMPI r3, 255
    JNE y_ok
    LDI r2, 1
    ST r2, [DY]
    ADD r3, r1, r2
y_ok:
    ST r3, [NY]
    CMPI r3, 15
    JNE place

    ; ---- the paddle row: hit or miss ----
    LD r1, [NX]
    LD r2, [PADDLE]
    SUB r3, r1, r2          ; 0, 1 or 2 on a hit; anything else wraps or is larger
    CMPI r3, 3
    JHS miss
    CMPI r3, 0
    JNE not_left_end
    LDI r4, 255
    ST r4, [DX]
not_left_end:
    CMPI r3, 2
    JNE not_right_end
    LDI r4, 1
    ST r4, [DX]
not_right_end:
    LDI r4, 255
    ST r4, [DY]
    LD r4, [SCORE]
    INC r4
    ST r4, [SCORE]
    ST r4, [NUM_LO]
    LD r4, [Y]
    DEC r4
    ST r4, [NY]

place:
    LD r1, [NX]
    ST r1, [X]
    LD r1, [NY]
    ST r1, [Y]
    CALL paint_paddle
    LDI r2, BALL
    CALL paint_ball
    ST r0, [FRAME]
    JMP wait

miss:
    LD r1, [NX]
    ST r1, [X]
    LD r1, [NY]
    ST r1, [Y]
    CALL paint_paddle
    LDI r2, BALL
    CALL paint_ball
    ST r0, [FRAME]
    LDI r1, 'M'
    ST r1, [CHAR]
    LDI r1, 'I'
    ST r1, [CHAR]
    LDI r1, 'S'
    ST r1, [CHAR]
    ST r1, [CHAR]
over:
    LD r1, [KEY]
    CMPI r1, 'r'
    JNE over
    JMP start

; Paints the ball's square in colour r2.
paint_ball:
    LD r1, [Y]
    SHL r1
    SHL r1
    SHL r1
    SHL r1
    LD r3, [X]
    ADD r1, r1, r3
    ST r1, [SCREEN_XY]
    ST r2, [SCREEN]
    RET

; Redraws the whole bottom row.
paint_paddle:
    CLR r1                  ; column
    LD r3, [PADDLE]
row:
    LDI r2, 240
    ADD r2, r2, r1
    ST r2, [SCREEN_XY]
    SUB r4, r1, r3
    CMPI r4, 3
    JHS empty
    LDI r4, BAT
    JMP put
empty:
    CLR r4
put:
    ST r4, [SCREEN]
    INC r1
    CMPI r1, 16
    JNE row
    RET
