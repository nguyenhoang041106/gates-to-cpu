// Everything outside the processor: 256 bytes of data memory and the devices.
// These are ordinary JavaScript, not gates.
import { PORTS } from './isa.js';

export const CYCLES_PER_TICK = 1024;

export class Bus {
  constructor({ seed = 1 } = {}) {
    this.seed = seed;
    this.onFrame = null;
    this.reset();
  }

  reset() {
    this.ram = new Uint8Array(256);
    this.screen = new Uint8Array(256); // 16 x 16 pixels, colour 0..7
    this.cursor = 0;
    this.keys = [];
    this.number = 0;
    this.text = '';
    this.frames = 0;
    this.cycles = 0;
    this.lfsr = (this.seed & 0xffff) || 1;
  }

  pressKey(code) {
    if (this.keys.length < 64) this.keys.push(code & 0xff);
  }

  // A 16-bit shift register with feedback, stepped eight times for each byte.
  random() {
    for (let i = 0; i < 8; i++) {
      const bit = this.lfsr & 1;
      this.lfsr >>>= 1;
      if (bit) this.lfsr ^= 0xb400;
    }
    return this.lfsr & 0xff;
  }

  read(addr) {
    switch (addr) {
      case PORTS.SCREEN_XY: return this.cursor;
      case PORTS.SCREEN: return this.screen[this.cursor];
      case PORTS.KEY: return this.keys.length ? this.keys.shift() : 0;
      case PORTS.RANDOM: return this.random();
      case PORTS.TIMER: return Math.floor(this.cycles / CYCLES_PER_TICK) & 0xff;
      default: return addr >= 0xf0 ? 0 : this.ram[addr];
    }
  }

  write(addr, value) {
    switch (addr) {
      case PORTS.SCREEN_XY: this.cursor = value; break;
      case PORTS.SCREEN: this.screen[this.cursor] = value & 7; break;
      case PORTS.KEY: this.keys.length = 0; break;
      case PORTS.NUM_LO: this.number = (this.number & 0xff00) | value; break;
      case PORTS.NUM_HI: this.number = (this.number & 0x00ff) | (value << 8); break;
      case PORTS.CHAR:
        this.text += String.fromCharCode(value);
        if (this.text.length > 4000) this.text = this.text.slice(-2000);
        break;
      case PORTS.FRAME: this.frames++; if (this.onFrame) this.onFrame(this); break;
      case PORTS.CLEAR:
        if (value & 1) this.screen.fill(0);
        if (value & 2) this.text = '';
        break;
      default: if (addr < 0xf0) this.ram[addr] = value;
    }
  }

  snapshot() {
    return { ram: [...this.ram], screen: [...this.screen], number: this.number, text: this.text, frames: this.frames, keys: [...this.keys] };
  }
}
