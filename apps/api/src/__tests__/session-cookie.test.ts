import { describe, expect, it } from 'vitest';

import { sessionTokenOfSetCookies } from '../auth';

describe('sessionTokenOfSetCookies', () => {
  const name = 'app.session_token';

  it('reads the token of the session cookie, without its signature', () => {
    const cookies = [
      'app.session_data=abc; Path=/; HttpOnly',
      `${name}=${encodeURIComponent('newtoken.c2lnbmF0dXJl+/=')}; Max-Age=60; Path=/; HttpOnly`,
    ];
    expect(sessionTokenOfSetCookies(cookies, name)).toBe('newtoken');
  });

  it('reads nothing from a cookie that only expires the session, nor from another cookie', () => {
    expect(sessionTokenOfSetCookies([`${name}=; Max-Age=0; Path=/`], name)).toBeUndefined();
    expect(sessionTokenOfSetCookies(['other=token.sig; Path=/'], name)).toBeUndefined();
    expect(sessionTokenOfSetCookies([], name)).toBeUndefined();
  });
});
