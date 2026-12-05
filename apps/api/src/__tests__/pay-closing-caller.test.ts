import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * `enterPayClosing` widens the pay read policies of an active manager to the whole team (migration 0313): the closing
 * of a period counts everyone's pay. Only the validation that closes it may enter it, once, under `payroll.close`; any
 * other caller fails here and goes through the security review.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '..');

const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//gu, ' ').replace(/(^|\s)\/\/.*$/gmu, '$1');

describe('the closing of pay is entered by the validation alone', () => {
  it('has one caller: the validation store', () => {
    const calls = readdirSync(src, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('.d.ts'))
      .filter((file) => !file.split(path.sep).includes('__tests__'))
      .flatMap((file) => {
        const found = withoutComments(readFileSync(path.join(src, file), 'utf8')).match(
          /\benterPayClosing\(/gu,
        );
        return Array.from({ length: found?.length ?? 0 }, () => file.split(path.sep).join('/'));
      });
    expect(calls).toEqual(['modules/payroll/infra/validation-store.ts']);
  });
});
