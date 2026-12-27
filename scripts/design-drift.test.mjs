import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rises, scan, scanMarkup, sharedClasses } from './design-drift.mjs';

const rules = (css) => scan(css).map((h) => h.rule);

test('a declaration that uses tokens is clean', () => {
  assert.deepEqual(
    rules(
      '.a { font-size: var(--nv-text-body); padding: var(--nv-space-4) 8px; border-radius: var(--nv-radius-sm); color: var(--nv-ink); }',
    ),
    [],
  );
});

test('hard-coded values are counted, one per rule', () => {
  assert.deepEqual(rules('.a { font-size: 15px; }'), ['font-size']);
  assert.deepEqual(rules('.a { font-weight: 700; }'), ['font-weight']);
  assert.deepEqual(rules('.a { border-radius: 14px; }'), ['radius']);
  assert.deepEqual(rules('.a { gap: 10px; }'), ['spacing']);
  assert.deepEqual(rules('.a { color: #5fd4ff; }'), ['color']);
  assert.deepEqual(rules('.a { box-shadow: 0 1px 2px black; }'), ['shadow']);
  assert.deepEqual(rules('.a { backdrop-filter: blur(8px); }'), ['blur']);
});

test('the 4-px grid and allowed weights pass', () => {
  assert.deepEqual(rules('.a { gap: 12px; margin: 0 -16px; font-weight: 600; }'), []);
});

test('a custom property may hold a raw colour, comments are ignored, lines are reported', () => {
  assert.deepEqual(rules('.a { --local: #fff; }'), []);
  assert.deepEqual(rules('/* color: #fff; */'), []);
  assert.deepEqual(scan('.a {\n  font-size: 13px;\n}'), [{ rule: 'font-size', line: 2 }]);
});

test('hand-made markup in a screen is counted', () => {
  assert.deepEqual(
    scanMarkup('<svg viewBox="0 0 24 24"/><select></select><Select />').map((h) => h.rule),
    ['svg', 'native-select'],
  );
});

test('the ratchet refuses any count that rises, and accepts one that falls', () => {
  assert.deepEqual(rises({ color: 4, svg: 2 }, { color: 5, svg: 1 }), [{ id: 'color', was: 4, now: 5 }]);
  assert.deepEqual(rises({ color: 4 }, { color: 3, blur: 1 }), [{ id: 'blur', was: 0, now: 1 }]);
});

test('a class defined by two stylesheets is a collision, state and design-system classes are not', () => {
  assert.deepEqual(
    sharedClasses([
      ['a.css', '.st-row { gap: 8px } .is-open { } .nv-btn { }'],
      ['b.css', '.st-row:hover { } .is-open { } .nv-btn { } .st-cell { }'],
    ]),
    [{ name: 'st-row', files: ['a.css', 'b.css'] }],
  );
});

test('a coloured bar on the left edge and a bare native control are counted', () => {
  assert.deepEqual(
    scan(
      '.a { border-left: 3px solid var(--nv-warning); } .b { border-left: 1px solid var(--nv-hairline); }',
    ).map((h) => h.rule),
    ['left-bar'],
  );
  // A local variable, a thick border, an inset shadow on the left (relecture Design du lot 0b).
  assert.deepEqual(
    scan(
      '.a::before { border-left: 3px solid var(--_c); } .b { border-inline-start: 2px solid var(--nv-hairline); } .c { box-shadow: inset 3px 0 0 var(--nv-danger); } .d { box-shadow: inset 0 0 0 1px var(--nv-hairline); } .e { border-left: 0; }',
    ).map((h) => h.rule),
    ['left-bar', 'left-bar', 'shadow', 'left-bar', 'shadow'],
  );
  assert.deepEqual(
    scanMarkup('<input type="checkbox" /><input type="text" /><input className="x" type="range" />').map(
      (h) => h.rule,
    ),
    ['native-control', 'native-control'],
  );
  // Our own box and switch are bricks, wherever their class is written.
  assert.deepEqual(
    scanMarkup(
      '<input className="nv-check" type="checkbox" /><input type="checkbox" className="nv-switch" />',
    ),
    [],
  );
});
