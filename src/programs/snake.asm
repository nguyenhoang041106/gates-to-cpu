; Snake on a 16 x 16 screen. Press w, s or d to start, then steer with w a s d.
; After a crash, press r.
;
; A position is one byte: row in the high four bits, column in the low four.
; The body is a ring of positions in RAM, from the tail to the head.

HEAD = 0            ; place of the head in the ring
TAIL = 1            ; place of the tail in the ring
DIR = 2             ; 'w' 'a' 's' or 'd'
NEXT = 3            ; direction asked for by the last key
LEN = 4
SCORE = 5
LAST = 6            ; timer value at the last move

RING = 64           ; 128 bytes of RAM, from 64 to 191
BODY = 2            ; colours
FACE = 3
FOOD = 4
STEP = 4            ; timer ticks between moves

start:
    LDI r1, 3
    ST r1, [CLEAR]          ; wipe screen and text
    ST r0, [NUM_LO]
    ST r0, [NUM_HI]
    ST r0, [SCORE]
    ST r0, [TAIL]
    LDI r1, 'd'
    ST r1, [DIR]
    ST r1, [NEXT]
    LDI r1, 3
    ST r1, [LEN]
    LDI r1, 2
    ST r1, [HEAD]
    ; three cells in row 8, columns 3 to 5
    LDI r6, RING
    LDI r1, 0x83
    ST r1, [r6]
    ST r1, [SCREEN_XY]
    LDI r2, BODY
    ST r2, [SCREEN]
    LDI r1, 0x84
    ST r1, [r6 + 1]
    ST r1, [SCREEN_XY]
    ST r2, [SCREEN]
    LDI r1, 0x85
    ST r1, [r6 + 2]
    ST r1, [SCREEN_XY]
    LDI r2, FACE
    ST r2, [SCREEN]
    CALL food
    ST r0, [FRAME]

ready:                      ; nothing moves until the first key
    LD r1, [KEY]
    CMPI r1, 0
    JEQ ready
    CMPI r1, 'w'
    JEQ turn
    CMPI r1, 's'
    JNE begin               ; any other key starts the snake going right
turn:
    ST r1, [NEXT]
begin:
    LD r1, [TIMER]
    ST r1, [LAST]

wait:
    CALL read_key
    LD r1, [TIMER]
    LD r2, [LAST]
    SUB r1, r1, r2
    CMPI r1, STEP
    JLO wait
    LD r1, [TIMER]
    ST r1, [LAST]
    CALL read_key

; ---- one move ----
    LD r1, [NEXT]
    ST r1, [DIR]
    LD r2, [HEAD]
    ANDI r2, 127
    LDI r3, RING
    ADD r2, r2, r3
    LD r4, [r2]             ; r4 = head position
    CMPI r1, 'w'
    JEQ up
    CMPI r1, 's'
    JEQ down
    CMPI r1, 'a'
    JEQ left
    MOV r5, r4              ; right
    ANDI r5, 15
    CMPI r5, 15
    JEQ crash
    INC r4
    JMP moved
up:
    CMPI r4, 16
    JLO crash
    SUBI r4, 16
    JMP moved
down:
    CMPI r4, 240
    JHS crash
    ADDI r4, 16
    JMP moved
left:
    MOV r5, r4
    ANDI r5, 15
    JEQ crash
    DEC r4

moved:                      ; r4 = new head position
    ST r4, [SCREEN_XY]
    LD r5, [SCREEN]
    CMPI r5, FOOD
    JEQ eat
    CALL drop_tail          ; the tail moves first, so its cell is free again
    ST r4, [SCREEN_XY]
    LD r5, [SCREEN]
    CMPI r5, 0
    JNE crash
    CALL push_head
    ST r0, [FRAME]
    JMP wait

eat:
    LD r1, [SCORE]
    INC r1
    ST r1, [SCORE]
    ST r1, [NUM_LO]
    LD r1, [LEN]
    CMPI r1, 127            ; the ring is full: stay this long
    JEQ eat_full
    INC r1
    ST r1, [LEN]
    JMP eat_grow
eat_full:
    CALL drop_tail
eat_grow:
    CALL push_head
    CALL food
    ST r0, [FRAME]
    JMP wait

; Removes the last cell of the body. Uses r1 to r3.
drop_tail:
    LD r1, [TAIL]
    MOV r2, r1
    ANDI r2, 127
    LDI r3, RING
    ADD r2, r2, r3
    LD r2, [r2]
    ST r2, [SCREEN_XY]
    ST r0, [SCREEN]
    INC r1
    ST r1, [TAIL]
    RET

; Adds the position in r4 as the new head. Uses r1 to r3 and r5.
push_head:
    LD r1, [HEAD]
    MOV r2, r1              ; repaint the old head as body
    ANDI r2, 127
    LDI r3, RING
    ADD r2, r2, r3
    LD r2, [r2]
    ST r2, [SCREEN_XY]
    LDI r5, BODY
    ST r5, [SCREEN]
    INC r1
    ST r1, [HEAD]
    ANDI r1, 127
    ADD r1, r1, r3
    ST r4, [r1]
    ST r4, [SCREEN_XY]
    LDI r5, FACE
    ST r5, [SCREEN]
    RET

; Puts food on a random empty cell. Uses r1 and r2.
food:
    LD r1, [RANDOM]
    ST r1, [SCREEN_XY]
    LD r2, [SCREEN]
    CMPI r2, 0
    JNE food
    LDI r2, FOOD
    ST r2, [SCREEN]
    RET

; Keeps the newest direction key, ignoring a turn straight back. Uses r1 to r3.
read_key:
    LD r1, [KEY]
    CMPI r1, 0
    JEQ key_done
    LD r2, [DIR]
    CMPI r1, 'w'
    JNE not_w
    CMPI r2, 's'
    JEQ read_key
    JMP keep
not_w:
    CMPI r1, 's'
    JNE not_s
    CMPI r2, 'w'
    JEQ read_key
    JMP keep
not_s:
    CMPI r1, 'a'
    JNE not_a
    CMPI r2, 'd'
    JEQ read_key
    JMP keep
not_a:
    CMPI r1, 'd'
    JNE read_key
    CMPI r2, 'a'
    JEQ read_key
keep:
    ST r1, [NEXT]
    JMP read_key
key_done:
    RET

crash:
    LDI r1, 'O'
    ST r1, [CHAR]
    LDI r1, 'U'
    ST r1, [CHAR]
    LDI r1, 'C'
    ST r1, [CHAR]
    LDI r1, 'H'
    ST r1, [CHAR]
    ST r0, [FRAME]
over:
    LD r1, [KEY]
    CMPI r1, 'r'
    JNE over
    JMP start
