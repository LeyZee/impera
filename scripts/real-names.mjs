// The real names the public repository must never carry (CLAUDE.md, rule 8 bis: no creator named, nor the agency's
// former scripts tool, ADR 0179), used by check 11 of
// scripts/check-repo.mjs. Each is kept as the SHA-256 of the lowercased word, so that the check does not write them
// itself. A name to add: `printf %s <word> | sha256sum`, lowercased, one word per entry.
import { createHash } from 'node:crypto';

const REAL_NAME_DIGESTS = new Set([
  '203b8f4f543a3752bd0257b849fbcec563bef32952c1ab0d4814a5de27988821',
  '62564f81f6e657862e1fd01c56f758f78d0155c465bcd6a64e4fbdef8ea1fe6b',
  '846fe21a9603a6bcef5989fb95bed4ed84d60cad3bb9a1e0c7d653a562da21c5',
]);

const digestOf = (word) => createHash('sha256').update(word).digest('hex');

/**
 * The words of a text, lowercased: runs of letters and digits, camelCase split (`herNameVoice` gives `her`, `name`,
 * `voice`), so that a name glued to code or to a path (`name_tg`, `name/v0.yaml`, `@name`) is still a word.
 */
export function wordsOf(text) {
  return text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const WORD = /[\p{L}\p{N}]+/gu;

/**
 * Returns a checker that answers whether a text holds a real name. Each distinct token is looked at once across every
 * call, so a whole repository costs about one hash per word of its vocabulary.
 */
export function createRealNameFinder(digests = REAL_NAME_DIGESTS) {
  const seen = new Map();
  const holdsName = (token) => {
    let found = seen.get(token);
    if (found === undefined) {
      // The token whole (`OnlyName`), then its camelCase parts (`herNameVoice`).
      found = [token.toLowerCase(), ...wordsOf(token)].some((word) => digests.has(digestOf(word)));
      seen.set(token, found);
    }
    return found;
  };
  return (text) => {
    for (const [token] of text.matchAll(WORD)) if (holdsName(token)) return true;
    return false;
  };
}
