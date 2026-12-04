// Tests of scripts/real-names.mjs. Run: pnpm test:scripts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { createRealNameFinder, wordsOf } from './real-names.mjs';

const digest = (word) => createHash('sha256').update(word).digest('hex');
// An invented name, never a real one: the finder is tested with its own list.
const holdsName = createRealNameFinder(new Set([digest('zelphine')]));

test('splits words on anything but letters and digits, and on camelCase', () => {
  assert.deepEqual(wordsOf('personas/zelphine/v0.yaml'), ['personas', 'zelphine', 'v0', 'yaml']);
  assert.deepEqual(wordsOf('voiceOfZelphine @zelphine_tg'), ['voice', 'of', 'zelphine', 'zelphine', 'tg']);
  assert.deepEqual(wordsOf('« Écrit » à côté'), ['écrit', 'à', 'côté']);
});

test('finds the name whatever its case, alone or glued to code', () => {
  for (const text of [
    'Tu es Zelphine.',
    'ZELPHINE',
    'bit.ly/zelphine',
    "name: 'Zelphine'",
    'herZelphineVoice',
    'ZelPhine',
  ]) {
    assert.equal(holdsName(text), true, text);
  }
});

test('leaves a word that only starts or ends like the name', () => {
  for (const text of ['Zelphines', 'azelphine', 'zelphinette', 'zelph', '']) {
    assert.equal(holdsName(text), false, text);
  }
});

test('the real list leaves the vocabulary of the repository alone', () => {
  const holdsRealName = createRealNameFinder();
  assert.equal(holdsRealName('message messages MessageId messagerie la créatrice Lina placeholder'), false);
});
