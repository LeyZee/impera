// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import type { GotoRow } from './model';
import { forgetRecents, readRecents, rememberRecent } from './recents';

const USER = '00000000-0000-4000-8000-000000000001';
const row = (key: string, kind: GotoRow['kind'], href: string | null = `/${key}`): GotoRow => ({
  key,
  kind,
  label: key,
  detail: null,
  href,
  memberId: kind === 'viewAs' ? 'm1' : null,
  page: null,
});

afterEach(() => {
  localStorage.clear();
});

describe('the recents of « Aller à… »', () => {
  it('keeps the last places first, five at most, once each', () => {
    for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'b']) rememberRecent(USER, row(key, 'page'));
    expect(readRecents(USER).map((one) => one.key)).toEqual(['b', 'f', 'e', 'd', 'c']);
  });

  it('never keeps a fan, nor a « Voir comme »', () => {
    rememberRecent(USER, row('fan:x', 'fan'));
    rememberRecent(USER, row('viewAs:x', 'viewAs', null));
    expect(readRecents(USER)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('belongs to one account, and is forgotten at sign-out', () => {
    rememberRecent(USER, row('a', 'creator'));
    expect(readRecents('00000000-0000-4000-8000-000000000002')).toEqual([]);
    localStorage.setItem('other', 'kept');
    forgetRecents();
    expect(readRecents(USER)).toEqual([]);
    expect(localStorage.getItem('other')).toBe('kept');
  });

  it('reads nothing from a store it does not recognise', () => {
    localStorage.setItem(`impera.goto.recents.${USER}`, '[{"key":"x","kind":"fan"}]');
    expect(readRecents(USER)).toEqual([]);
  });
});
