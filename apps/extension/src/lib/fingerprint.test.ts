import { describe, expect, it } from 'vitest';

import { fingerprintOf, type BuiltFile } from './fingerprint';

const text = (path: string, value: string): BuiltFile => ({ path, content: new TextEncoder().encode(value) });
const manifest = (version: string): BuiltFile =>
  text('manifest.json', JSON.stringify({ name: 'Impera', version }));

describe('fingerprintOf', () => {
  const head = manifest('0.1.2');
  const page = text('popup.html', '<p>a</p>\n');
  const script = text('assets/x.js', 'a();\n');
  const base = [head, page, script];

  it('leaves the manifest’s number out of the sum', () => {
    expect(fingerprintOf([manifest('0.1.3'), page, script])).toBe(fingerprintOf(base));
  });

  it('moves with any other change of the manifest', () => {
    const other = text('manifest.json', JSON.stringify({ name: 'Impera Lyah', version: '0.1.2' }));
    expect(fingerprintOf([other, page, script])).not.toBe(fingerprintOf(base));
  });

  it('moves with a file’s content, its path, or a file added', () => {
    const sum = fingerprintOf(base);
    expect(fingerprintOf([head, text('popup.html', '<p>b</p>\n'), script])).not.toBe(sum);
    expect(fingerprintOf([head, text('panel.html', '<p>a</p>\n'), script])).not.toBe(sum);
    expect(fingerprintOf([...base, text('assets/y.css', 'p{}')])).not.toBe(sum);
  });

  it('does not depend on the order files are read, nor on Windows line ends', () => {
    const windows = [script, text('popup.html', '<p>a</p>\r\n'), head];
    expect(fingerprintOf(windows)).toBe(fingerprintOf(base));
  });
});
