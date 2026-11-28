// Die in der Referenz beschriebenen Flag-Regeln: vollständig je Sprache und passend zum Emulator
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { META, flagEffects } from '../src/reference/data.js';
import { BY_MNEMONIC } from '../src/core/opcodes.js';
import { Machine } from '../src/core/machine.js';

for (const loc of ['de', 'en']) {
  test(`Referenz ${loc}: zu genau den betroffenen Flags gibt es eine Regel`, () => {
    const d = JSON.parse(fs.readFileSync(new URL(`../content/${loc}/reference.json`, import.meta.url), 'utf8'));
    for (const [mn, meta] of Object.entries(META)) {
      const want = flagEffects(meta.flags).map((f) => f.flag).sort();
      const have = Object.keys(d.instructions[mn].flags ?? {}).sort();
      assert.deepEqual(have, want, mn);
    }
  });
}

test('Flag-Regeln stimmen mit dem Emulator überein (Binärmodus, alle Werte)', () => {
  const m = new Machine();
  const run = (mn, mode, a, v, c) => {
    const cpu = m.cpu;
    m.mem.poke(0x600, BY_MNEMONIC[mn][mode]);
    m.mem.poke(0x601, mode === 'imm' ? v : 0x10);
    m.mem.poke(0x602, 0);
    m.mem.poke(0x10, v);
    cpu.pc = 0x600; cpu.a = a; cpu.x = a; cpu.y = a; cpu.c = c; cpu.d = 0; cpu.halted = false;
    cpu.step();
    return cpu;
  };
  const signed = (x) => (x < 128 ? x : x - 256);
  const flags = (cpu) => [cpu.n, cpu.v, cpu.z, cpu.c];
  for (let a = 0; a < 256; a++) {
    for (let v = 0; v < 256; v++) {
      for (let c = 0; c < 2; c++) {
        let cpu = run('ADC', 'imm', a, v, c);
        const sum = signed(a) + signed(v) + c;
        const r = (a + v + c) & 255;
        assert.deepEqual(flags(cpu), [r >> 7, +(sum < -128 || sum > 127), +(r === 0), +(a + v + c > 255)]);
        cpu = run('SBC', 'imm', a, v, c);
        const diff = signed(a) - signed(v) - (1 - c);
        const q = (a - v - (1 - c)) & 255;
        assert.deepEqual(flags(cpu), [q >> 7, +(diff < -128 || diff > 127), +(q === 0), +(a >= v + (1 - c))]);
      }
      for (const mn of ['CMP', 'CPX', 'CPY']) {
        const cpu = run(mn, 'imm', a, v, 0);
        assert.deepEqual([cpu.n, cpu.z, cpu.c], [((a - v) & 255) >> 7, +(a === v), +(a >= v)]);
      }
      const b = run('BIT', 'zp', a, v, 0);
      assert.deepEqual([b.n, b.v, b.z], [v >> 7, (v >> 6) & 1, +((a & v) === 0)]);
    }
    for (let c = 0; c < 2; c++) {
      for (const [mn, n, carry] of [['ASL', (a >> 6) & 1, a >> 7], ['ROL', (a >> 6) & 1, a >> 7], ['LSR', 0, a & 1], ['ROR', c, a & 1]]) {
        const cpu = run(mn, 'acc', a, 0, c);
        assert.deepEqual([cpu.n, cpu.z, cpu.c], [n, +(cpu.a === 0), carry], mn);
      }
    }
  }
});
