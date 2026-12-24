// Drives the real page in Chrome at desktop and phone sizes: npm run e2e
// CHROME_CHANNEL picks the browser (default: the installed Google Chrome),
// SHOTS=dir keeps screenshots.
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';
import { LEVELS } from '../../src/levels/levels.js';

const PORT = Number(process.env.PORT) || 8137;
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.SHOTS;
const SIZES = {
  desktop: { viewport: { width: 1366, height: 850 } },
  phone: { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
};

const server = await serve(PORT);
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let failures = 0;
let passes = 0;

async function session(size, name, body) {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  try {
    await body(page);
    assert.deepEqual(problems, [], 'the console stays clean');
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(extra <= 0, `the page is ${extra}px wider than the screen`);
    passes++;
    console.log(`ok    ${size.padEnd(8)}${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${size.padEnd(8)}${name}\n      ${e.message.split('\n').join('\n      ')}`);
  } finally {
    await context.close();
  }
}

const open = async (page, hash) => {
  await page.goto(`${BASE}#${hash}`);
  await page.waitForSelector('#view > :not(p)');
  await page.waitForTimeout(120);
};
const shot = (page, name, options) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, ...options }) : null);
const text = (page, selector) => page.locator(selector).first().textContent();
const centre = async (page, selector) => {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, `${selector} is on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const pin = (page, end) => centre(page, `.stage [data-pin="${end}"] .dot`);
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}
const scrollToStage = (page) => page.locator('.stage').first().scrollIntoViewIfNeeded();
const wires = (page) => page.locator('.stage path.wire').count();

await session('desktop', 'build NOT by dragging wires, then delete, undo and check', async (page) => {
  await open(page, 'learn/not');
  await page.click('[data-part="NAND"]');
  await page.click('.check');
  assert.match(await text(page, '.result.fail'), /./);
  const id = await page.locator('.stage .part').getAttribute('data-node');
  await drag(page, await pin(page, 'a'), await pin(page, `${id}.a`));
  await drag(page, await pin(page, 'a'), await pin(page, `${id}.b`));
  // Wires may be drawn from either end.
  await drag(page, await pin(page, 'out'), await pin(page, `${id}.out`));
  assert.equal(await wires(page), 3);

  const mid = await page.evaluate(() => {
    const path = document.querySelector('.stage .wire-hit');
    const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.press('Delete');
  assert.equal(await wires(page), 2, 'Delete removes the selected wire');
  await page.click('[data-tool="undo"]');
  assert.equal(await wires(page), 3, 'Undo brings it back');

  const before = await page.locator('.stage .part').boundingBox();
  await drag(page, { x: before.x + before.width / 2, y: before.y + 8 }, { x: before.x + before.width / 2 + 60, y: before.y + 58 });
  const after = await page.locator('.stage .part').boundingBox();
  assert.ok(after.x - before.x > 40, 'a part can be dragged');

  await page.click('[data-input="a"]');
  assert.equal((await text(page, '.readout')).trim(), 'out = 0', 'NOT 1 is 0');
  await page.click('.check');
  assert.match(await text(page, '.result.pass'), /correct/);

  await page.reload();
  await page.waitForSelector('.stage .part');
  assert.equal(await wires(page), 3, 'the drawing survives a reload');
  assert.equal(await text(page, '[data-level="not"] .tick'), '✓', 'progress survives a reload');
  await shot(page, 'desktop-level-not');
});

await session('desktop', 'a wire between two outputs or two widths is refused with a reason', async (page) => {
  await open(page, 'workbench');
  await page.click('[data-part="NOT"]');
  await page.click('[data-part="REG4"]');
  const [not, reg] = await page.locator('.stage .part').evaluateAll((els) => els.map((e) => e.getAttribute('data-node')));
  await drag(page, await pin(page, 'a'), await pin(page, 'b'));
  assert.match(await text(page, '.editor-message'), /output/);
  await drag(page, await pin(page, `${reg}.q`), await pin(page, `${not}.a`));
  assert.match(await text(page, '.editor-message'), /4-bit/);
  assert.equal(await wires(page), 0);
});

await session('desktop', 'a latch built on the workbench remembers', async (page) => {
  await open(page, 'workbench');
  await page.click('[data-part="NAND"]');
  await page.click('[data-part="NAND"]');
  const [p, q] = await page.locator('.stage .part').evaluateAll((els) => els.map((e) => e.getAttribute('data-node')));
  for (const [from, to] of [['a', `${p}.a`], ['b', `${q}.b`], [`${q}.out`, `${p}.b`], [`${p}.out`, `${q}.a`], [`${p}.out`, 'x']]) {
    await drag(page, await pin(page, from), await pin(page, to));
  }
  const x = async () => Number((await text(page, '.readout')).match(/x = (\d)/)[1]);
  const set = async (name, value) => {
    if (!(await text(page, `button[data-input="${name}"]`)).endsWith(String(value))) await page.click(`button[data-input="${name}"]`);
  };
  await set('b', 1); await set('a', 1);
  await set('a', 0); await set('a', 1);
  assert.equal(await x(), 1, 'set');
  await set('b', 0); await set('b', 1);
  assert.equal(await x(), 0, 'reset');
});

await session('phone', 'build AND by tapping pins, including slightly beside them', async (page) => {
  await open(page, 'learn/and');
  await page.tap('[data-part="NAND"]');
  await page.tap('[data-part="NOT"]');
  await scrollToStage(page);
  const [nand, not] = await page.locator('.stage .part').evaluateAll((els) => els.map((e) => e.getAttribute('data-node')));
  const tapPin = async (end, off = 0) => { const at = await pin(page, end); await page.touchscreen.tap(at.x + off, at.y + off); };
  // A finger is not a mouse pointer: 8px away from a pin must still count.
  for (const [from, to] of [['a', `${nand}.a`], ['b', `${nand}.b`], [`${nand}.out`, `${not}.a`], [`${not}.out`, 'out']]) {
    await tapPin(from, -7);
    await tapPin(to, -7);
  }
  assert.equal(await wires(page), 4);
  await page.tap('.check');
  assert.match(await text(page, '.result.pass'), /correct/);
  await shot(page, 'phone-level-and');
});

for (const size of ['desktop', 'phone']) {
  await session(size, 'new parts never land on a pin or on each other', async (page) => {
    await open(page, 'workbench');
    for (const part of ['NAND', 'NOT', 'AND', 'NAND', 'FA', 'REG4']) await page.click(`[data-part="${part}"]`);
    const boxes = await page.locator('.stage .part > rect, .stage .io > rect').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'two boxes overlap');
      }
    }
    await shot(page, `${size}-workbench-parts`);
  });

  await session(size, `every one of the ${LEVELS.length} level solutions passes in the page`, async (page) => {
    for (const level of LEVELS) {
      await open(page, `learn/${level.id}`);
      await page.click('.solution');
      await page.click('.check');
      const message = await text(page, '.result');
      assert.equal(await page.locator('.result.pass').count(), 1, `${level.id}: ${message}`);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(extra <= 0, `${level.id}: ${extra}px too wide`);
      if (['flip-flop', 'datapath', 'asm-screen', 'mini-alu', 'asm-encode'].includes(level.id)) {
        await page.waitForTimeout(100);
        await shot(page, `${size}-level-${level.id}`, { fullPage: true });
      }
    }
  });

  await session(size, 'calculator: on-screen keys, then the real keyboard', async (page) => {
    await open(page, 'computer/calculator');
    for (const key of '123*45=') await page.click(`[data-key="${key}"]`);
    await page.waitForFunction(() => document.querySelector('.terminal').textContent.includes('123*45=5535'));
    assert.equal(await text(page, '.number-display'), '5535');
    await page.click('[data-key="c"]');
    await page.locator('h2').first().click();
    await page.keyboard.type('7-9');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.number-display').textContent === '-2');
    await shot(page, `${size}-calculator`, { fullPage: true });
  });

  await session(size, 'snake: waits, starts on a key, turns and crashes', async (page) => {
    await open(page, 'computer/snake');
    const picture = () => page.evaluate(() => document.querySelector('canvas.screen').toDataURL());
    await page.waitForTimeout(600);
    const still = await picture();
    await page.waitForTimeout(600);
    assert.equal(await picture(), still, 'nothing moves before a key');
    await page.click('[data-key="s"]');
    await page.waitForTimeout(700);
    assert.notEqual(await picture(), still, 'the snake moves');
    await shot(page, `${size}-snake`);
    await page.waitForFunction(() => document.querySelector('.terminal').textContent.includes('OUCH'), null, { timeout: 20000 });
  });

  await session(size, 'processor: open blocks all the way down to NAND gates', async (page) => {
    await open(page, 'computer/calculator');
    const into = async (id) => {
      await page.click('.cpu-host button:text-is("Fit")');
      await page.locator(`.cpu-stage [data-node="${id}"] .part-name`).click({ force: true });
      await page.waitForTimeout(150);
    };
    await page.locator('.cpu-stage').scrollIntoViewIfNeeded();
    await shot(page, `${size}-processor`);
    await into('alu');
    assert.match(await text(page, '.trail'), /CPU › ALU/);
    await shot(page, `${size}-processor-alu`);
    for (let depth = 0; depth < 6; depth++) {
      const names = await page.locator('.cpu-stage .part:not(.primitive)').evaluateAll((els) => els.map((e) => e.getAttribute('data-node')));
      if (!names.length) break;
      await into(names[0]);
    }
    assert.ok(await page.locator('.cpu-stage .part.primitive').count() > 0, 'reached NAND gates');
    assert.equal(await page.locator('.cpu-stage .part:not(.primitive)').count(), 0, 'nothing left to open');
    await page.locator('.trail button').first().click();
    assert.ok(await page.locator('.cpu-stage [data-node="alu"]').count() === 1);
  });

  await session(size, 'pause, step, reset, errors and your own program', async (page) => {
    await open(page, 'computer/mine');
    await page.fill('textarea.code', '    LDI r1, 5\n    LDI r2, 6\n    ADD r3, r1, r2\n    ST r3, [NUM_LO]\n    HLT\n');
    await page.click('.assemble');
    await page.waitForFunction(() => document.querySelector('.status').textContent.startsWith('Halted'), null, { timeout: 10000 });
    assert.equal(await text(page, '.number-display'), '11');
    await page.click('.restart');
    await page.click('.step');
    assert.match(await text(page, '.instruction'), /LDI r2, 6/);
    assert.match(await text(page, '.registers'), /r1 5/);
    await page.fill('textarea.code', 'LDI r1, 1\nFLY r1\n');
    await page.click('.assemble');
    assert.match(await text(page, '.errors'), /line 2/i);
    await page.reload();
    await page.waitForSelector('textarea.code');
    assert.match(await page.inputValue('textarea.code'), /FLY/, 'your program is remembered');
  });

  await session(size, 'every demonstration program loads and runs; other pages open', async (page) => {
    await open(page, 'computer/hello');
    for (const id of ['hello', 'fibonacci', 'primes', 'sort', 'bounce', 'paint']) {
      await page.selectOption('.program-picker', id);
      await page.waitForFunction(() => Number(document.querySelector('.status').textContent.replace(/[^0-9]/g, '')) > 0, null, { timeout: 10000 });
      await page.waitForTimeout(id === 'sort' ? 2500 : 700);
      await shot(page, `${size}-program-${id}`);
    }
    for (const hash of ['reference', 'workbench']) {
      await open(page, hash);
      await shot(page, `${size}-${hash}`, { fullPage: true });
    }
  });
}

for (const size of ['desktop', 'phone']) {
  await session(size, 'review: clicking a key or button leaves the keyboard free', async (page) => {
    await open(page, 'computer/calculator');
    await page.click('.assemble');
    await page.click('[data-key="7"]');
    await page.keyboard.type('+3');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.terminal').textContent.includes('='), null, { timeout: 10000 });
    assert.match(await text(page, '.terminal'), /^7\+3=10/);
    await open(page, 'computer/snake');
    await page.locator('.speed').click();
    await page.locator('.speed').selectOption('1000');
    assert.notEqual(await page.evaluate(() => document.activeElement.className), 'speed');
  });

  await session(size, 'review: watching a lesson run shows its memory and keeps your program', async (page) => {
    await open(page, 'computer/mine');
    await page.fill('textarea.code', '; keep me\nHLT\n');
    await open(page, 'learn/asm-add');
    await page.click('.solution');
    await page.click('.try');
    await page.waitForFunction(() => document.querySelector('.status')?.textContent.startsWith('Halted'), null, { timeout: 10000 });
    assert.match(await text(page, '.memory'), /\[0\] 3.*\[1\] 4.*\[2\] 7/s);
    await shot(page, `${size}-lesson-memory`);
    await open(page, 'computer/mine');
    assert.match(await page.inputValue('textarea.code'), /keep me/);
    await open(page, 'learn/asm-keys');
    await page.click('.solution');
    await page.click('.try');
    await page.selectOption('.speed', '20000');
    await page.fill('.typing', 'hi.');
    await page.waitForFunction(() => document.querySelector('.terminal').textContent === 'HI', null, { timeout: 10000 });
  });

  await session(size, 'review: workbench clears for good, and messages do not linger', async (page) => {
    await open(page, 'workbench');
    await page.click('[data-part="NOT"]');
    const id = await page.locator('.stage .part').getAttribute('data-node');
    await drag(page, await pin(page, `${id}.out`), await pin(page, `${id}.a`));
    await drag(page, await pin(page, 'a'), await pin(page, 'b'));
    await page.click('text=Clear the board');
    // A warning about the old circuit goes with the circuit.
    await page.click('[data-part="NAND"]');
    const nand = await page.locator('.stage .part').getAttribute('data-node');
    await scrollToStage(page);
    await drag(page, await pin(page, 'a'), await pin(page, `${nand}.a`));
    await drag(page, await pin(page, `${nand}.out`), await pin(page, `${nand}.b`));
    await page.click('button[data-input="a"]');
    assert.match(await text(page, '.editor-message'), /never settles/);
    await page.click('text=Clear the board');
    assert.equal(await text(page, '.editor-message'), '');
    await page.reload();
    await page.waitForSelector('.stage');
    assert.equal(await page.locator('.stage .part').count(), 0);
  });

  await session(size, 'review: an oscillator warns, and the warning goes when it is broken', async (page) => {
    await open(page, 'workbench');
    await page.click('[data-part="NAND"]');
    const id = await page.locator('.stage .part').getAttribute('data-node');
    await scrollToStage(page);
    await drag(page, await pin(page, 'a'), await pin(page, `${id}.a`));
    await drag(page, await pin(page, `${id}.out`), await pin(page, `${id}.b`));
    await page.click('button[data-input="a"]');
    assert.match(await text(page, '.editor-message'), /never settles/);
    await page.click('button[data-input="a"]');
    assert.equal(await text(page, '.editor-message'), '');
  });

  await session(size, 'review: damaged saved data does not break a page', async (page) => {
    await open(page, 'learn/not');
    await page.evaluate(() => {
      localStorage.setItem('g2c:done', 'null');
      localStorage.setItem('g2c:draft:not', JSON.stringify({ parts: [{ id: 'x1', chip: 'GONE' }], wires: [] }));
      localStorage.setItem('g2c:workbench', JSON.stringify({ parts: 5 }));
      localStorage.setItem('g2c:draft:asm-add', '{"a":1}');
    });
    for (const hash of ['learn/not', 'workbench', 'learn/asm-add']) {
      await page.goto(`${BASE}#${hash}`);
      await page.reload();
      await page.waitForSelector('.work > *', { timeout: 5000 });
    }
  });

  await session(size, 'review: the processor levels stay readable and ticks appear', async (page) => {
    await open(page, 'learn/cpu');
    await page.click('.solution');
    await page.waitForTimeout(200);
    const width = (await page.locator('.stage [data-node="control"] > rect').boundingBox()).width;
    assert.ok(width >= 60, `CONTROL is drawn only ${Math.round(width)}px wide`);
    await page.click('.check');
    assert.match(await page.locator('.level-picker option:checked').textContent(), /✓/);
    await shot(page, `${size}-cpu-level`, { fullPage: true });
    // Adding a part brings it into view without shrinking the whole drawing again.
    await page.locator('.palette .chip-btn').first().click();
    const after = (await page.locator('.stage [data-node="control"] > rect').boundingBox()).width;
    assert.ok(after >= 60, `after adding a part CONTROL is ${Math.round(after)}px wide`);
    const stage = await page.locator('.stage svg').boundingBox();
    const added = await page.locator('.stage .part.selected > rect').boundingBox();
    assert.ok(added.x >= stage.x && added.y >= stage.y && added.x + added.width <= stage.x + stage.width + 1
      && added.y + added.height <= stage.y + stage.height + 1, 'the new part is out of sight');
  });
  await session(size, 'review: adding parts to a big drawing keeps it readable', async (page) => {
    const scale = () => page.evaluate(() => Number(/scale\(([\d.]+)\)/.exec(document.querySelector('.stage').innerHTML)[1]));
    await open(page, 'learn/not');
    assert.equal(await page.locator('.editor-note').isVisible(), false);
    await open(page, 'learn/datapath');
    await page.waitForTimeout(200);
    const least = Math.min(await scale(), size === 'phone' ? 0.69 : 0.54);
    for (const chip of ['FIELDS', 'CONTROL', 'REGFILE', 'ALU', 'FLAGS', 'MUX3B']) {
      await page.click(`.palette [data-part="${chip}"]`);
    }
    assert.ok(await scale() >= least - 0.001, `zoom fell to ${await scale()}`);
    const stage = await page.locator('.stage svg').boundingBox();
    const added = await page.locator('.stage .part.selected > rect').boundingBox();
    assert.ok(added.x >= stage.x - 1 && added.y >= stage.y - 1 && added.x + added.width <= stage.x + stage.width + 1
      && added.y + added.height <= stage.y + stage.height + 1, 'the new part is out of sight');
    if (size === 'phone') {
      await open(page, 'learn/cpu');
      await page.waitForTimeout(200);
      assert.match(await text(page, '.editor-note'), /Fit/);
      await page.click('[data-tool="fit"]');
      assert.equal(await page.locator('.editor-note').isVisible(), false);
    }
  });

  await session(size, 'review: a lesson run shows memory without scrolling past the program', async (page) => {
    await open(page, 'computer/lesson-asm-add');
    const memory = await page.locator('.memory').boundingBox();
    if (size === 'phone') {
      assert.ok(memory.y + memory.height <= 780, `memory ends at ${Math.round(memory.y + memory.height)}px`);
    }
  });

}

await browser.close();
server.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
