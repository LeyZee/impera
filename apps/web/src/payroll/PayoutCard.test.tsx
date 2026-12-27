// @vitest-environment jsdom
import { TeamMemberSchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyPayoutCard, PayoutLine, PayoutTo } from './PayoutCard';

import { THEO } from '@/test/pay';

/* Invented people and numbers (ADR 0010). */
const MEMBER = '0199f2a0-0000-7000-8000-000000000021';
const MOMO = {
  method: 'mobile_money',
  country: 'BJ',
  firstName: 'Basile',
  lastName: 'Inventé',
  city: 'Ville fictive',
  contactPhone: '+22900000002',
  email: null,
  phone: '+22900000001',
  operator: 'Opérateur fictif',
  note: null,
} as const;

let stored: Record<string, unknown> | null;
let reauthOnce: boolean;
let listFails: boolean;
let confirmedUntil: string | null;
const writes: { method: string; path: string; body: unknown }[] = [];
/** His country on the team's record; `null`: the list is not read. */
let home: string | null = null;

function serve(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const json = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        writes.push({ method, path: url.pathname, body });
        if (reauthOnce) {
          reauthOnce = false;
          return json(
            { error: { code: 'reauthentication_forbidden', message: 'x', details: {}, requestId: 'r' } },
            403,
          );
        }
        if (method === 'POST') {
          return json({
            memberId: MEMBER,
            method: 'mobile_money',
            changedAt: '2026-11-20T10:00:00.000Z',
            details: MOMO,
          });
        }
        stored = { ...MOMO, phone: '+22900000001' };
        return json(
          {
            memberId: MEMBER,
            method: 'mobile_money',
            changedAt: '2026-11-21T10:00:00.000Z',
            details: stored,
          },
          201,
        );
      }
      if (url.pathname === '/v1/auth/reauthenticate') return json({ confirmedUntil });
      if (url.pathname === '/v1/team/members' && home !== null)
        return json({ members: [TeamMemberSchema.parse({ ...THEO, id: MEMBER, country: home })] });
      if (url.pathname === '/v1/payroll/payout-destinations') {
        if (listFails) return json(null, 500);
        return json({ destinations: [{ memberId: MEMBER, method: null, changedAt: null }] });
      }
      if (url.pathname === `/v1/payroll/contractors/${MEMBER}/payout-destination`) {
        return json({
          memberId: MEMBER,
          method: stored === null ? null : 'mobile_money',
          changedAt: stored === null ? null : '2026-11-21T10:00:00.000Z',
          details: stored,
        });
      }
      return json(null, 404);
    }),
  );
}

const wrap = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>,
  );

beforeEach(() => {
  home = null;
  stored = null;
  reauthOnce = false;
  listFails = false;
  confirmedUntil = new Date(Date.now() + 9 * 60_000).toISOString();
  writes.length = 0;
  serve();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Moi › Dossier : « Où te verser » (ADR 0165)', () => {
  const fillWho = (): void => {
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Basile' } });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Inventé' } });
    fireEvent.change(screen.getByLabelText('Ville'), { target: { value: 'Ville fictive' } });
  };

  it('asks what WorldRemit asks, the country’s code already in both phones, and sends them as typed', async () => {
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    expect(await screen.findByText(/^Sans ça, l’agence ne peut pas/u)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Mobile money' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Téléphone de contact')).toHaveProperty('value', '+229 ');
    expect(screen.getByLabelText('Numéro mobile money')).toHaveProperty('value', '+229 ');
    fillWho();
    fireEvent.change(screen.getByLabelText('Téléphone de contact'), {
      target: { value: '+229 00 00 00 02' },
    });
    fireEvent.change(screen.getByLabelText('Numéro mobile money'), { target: { value: '+229 00 00 00 01' } });
    fireEvent.change(screen.getByLabelText('Opérateur'), { target: { value: 'Opérateur fictif' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]).toEqual({
      method: 'PUT',
      path: `/v1/payroll/contractors/${MEMBER}/payout-destination`,
      body: { ...MOMO, phone: '+229 00 00 00 01', contactPhone: '+229 00 00 00 02' },
    });
    expect(await screen.findByText('+229 00 00 00 01')).toBeTruthy();
    expect(screen.getByText('Inventé')).toBeTruthy();
    // His own view copies nothing: the copy buttons are the owner's, for WorldRemit.
    expect(screen.queryByRole('button', { name: /^Copier/u })).toBe(null);
  });

  it('opens a first form on his country from the team’s record, on a bank account in France (L03-26)', async () => {
    home = 'FR';
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    expect(await screen.findByText(/^Sans ça, l’agence ne peut pas/u)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Compte bancaire' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Téléphone de contact')).toHaveProperty('value', '+33 ');
    // The IBAN starts empty: the phone's prefix is no IBAN's (recette finale 12/12).
    expect(screen.getByLabelText('IBAN ou RIB')).toHaveProperty('value', '');
    // Its hints speak of his country, never of the Bénin's RIB (L08-E10).
    expect(screen.queryByText(/Bénin/u)).toBeNull();
  });

  it('asks nothing more for cash than who he is and where, and refuses an email in the wrong form', async () => {
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    await screen.findByText(/^Sans ça, l’agence ne peut pas/u);
    fireEvent.click(screen.getByRole('radio', { name: 'Retrait en espèces' }));
    expect(screen.queryByLabelText('Numéro mobile money')).toBe(null);
    expect(screen.queryByLabelText('IBAN ou RIB')).toBe(null);
    fillWho();
    fireEvent.change(screen.getByLabelText('Téléphone de contact'), { target: { value: '+22900000002' } });
    fireEvent.change(screen.getByLabelText(/E-mail/u), { target: { value: 'pas une adresse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Une adresse e-mail, ou rien.')).toBeTruthy();
    expect(writes).toEqual([]);
    fireEvent.change(screen.getByLabelText(/E-mail/u), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]?.body).toEqual({
      method: 'cash_pickup',
      country: 'BJ',
      firstName: 'Basile',
      lastName: 'Inventé',
      city: 'Ville fictive',
      contactPhone: '+22900000002',
      email: null,
      note: null,
    });
  });

  it('refuses a number in the wrong form without sending, and asks the password again when the server says so', async () => {
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    await screen.findByText(/^Sans ça, l’agence ne peut pas/u);
    fillWho();
    fireEvent.change(screen.getByLabelText('Téléphone de contact'), { target: { value: '+22900000002' } });
    fireEvent.change(screen.getByLabelText('Numéro mobile money'), { target: { value: '0102' } });
    fireEvent.change(screen.getByLabelText('Opérateur'), { target: { value: 'Opérateur fictif' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Un numéro au format +229…')).toBeTruthy();
    expect(writes).toEqual([]);

    reauthOnce = true;
    fireEvent.change(screen.getByLabelText('Numéro mobile money'), { target: { value: '+22900000001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/touche à l’argent/u)).toBeTruthy();
  });

  it('asks the password and the code at the click, before sending, when the confirmation is old (recette PARC-02)', async () => {
    confirmedUntil = null;
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    await screen.findByText(/^Sans ça, l’agence ne peut pas/u);
    fillWho();
    fireEvent.change(screen.getByLabelText('Téléphone de contact'), { target: { value: '+22900000002' } });
    fireEvent.change(screen.getByLabelText('Numéro mobile money'), { target: { value: '+22900000001' } });
    fireEvent.change(screen.getByLabelText('Opérateur'), { target: { value: 'Opérateur fictif' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/touche à l’argent/u)).toBeTruthy();
    expect(writes).toEqual([]);
  });
  it('refuses a wrong IBAN at its field, before the password, and says why (recette L08-E01)', async () => {
    confirmedUntil = null;
    wrap(<MyPayoutCard memberId={MEMBER} zone="Europe/Paris" />);
    await screen.findByText(/^Sans ça, l’agence ne peut pas/u);
    fireEvent.click(screen.getByRole('radio', { name: 'Compte bancaire' }));
    fillWho();
    fireEvent.change(screen.getByLabelText('Téléphone de contact'), { target: { value: '+22900000002' } });
    fireEvent.change(screen.getByLabelText('IBAN ou RIB'), { target: { value: 'FR76 1234 5678 9012' } });
    fireEvent.change(screen.getByLabelText('Banque'), { target: { value: 'Banque imaginaire' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Un IBAN FR a 27 caractères : il en manque 11.')).toBeTruthy();
    expect(screen.queryByText(/touche à l’argent/u)).toBe(null);
    expect(writes).toEqual([]);

    fireEvent.change(screen.getByLabelText('IBAN ou RIB'), {
      target: { value: 'FR76 1234 5678 9012 3456 7890 123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/un caractère est faux/u)).toBeTruthy();
    expect(writes).toEqual([]);

    fireEvent.change(screen.getByLabelText('IBAN ou RIB'), {
      target: { value: 'fr14 2004 1010 0505 0001 3m02 606' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/touche à l’argent/u)).toBeTruthy();
  });
});

describe('Paie › « Marquer payé » : où le verser (ADR 0165)', () => {
  it('says a recent change in amber, shows the details only on « Afficher », each with its own copy', async () => {
    wrap(
      <PayoutTo
        memberId={MEMBER}
        memberName="Basile"
        summary={{ method: 'mobile_money', changedAt: '2026-11-20T10:00:00.000Z' }}
        zone="Europe/Paris"
        now={new Date('2026-11-21T12:00:00Z')}
      />,
    );
    expect(screen.getByText('Mobile money')).toBeTruthy();
    expect(screen.getByText(/Changé récemment/u).getAttribute('data-tone')).toBe('warn');
    expect(screen.queryByText('+229 00 00 00 01')).toBe(null);
    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }));
    expect(await screen.findByText('+229 00 00 00 01')).toBeTruthy();
    expect(screen.getByText('+229 00 00 00 02')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copier numéro mobile money' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copier nom' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /tout/u })).toBe(null);
    expect(writes).toEqual([
      { method: 'POST', path: `/v1/payroll/contractors/${MEMBER}/payout-destination/reveal`, body: null },
    ]);
  });

  it('says in amber that he has not filled it, and that the owner cannot', () => {
    wrap(
      <PayoutTo memberId={MEMBER} memberName="Basile" summary={null} zone="Europe/Paris" now={new Date()} />,
    );
    expect(screen.getByText('Où le verser : pas encore rempli')).toBeTruthy();
    expect(screen.getByText(/tu ne peux pas le saisir pour lui/u)).toBeTruthy();
  });

  it('says a failed read with « Réessayer », never « pas encore rempli »', async () => {
    listFails = true;
    wrap(<PayoutLine memberId={MEMBER} memberName="Basile" zone="Europe/Paris" />);
    expect(await screen.findByText('Où le verser : pas lu')).toBeTruthy();
    expect(screen.queryByText('Où le verser : pas encore rempli')).toBe(null);
    listFails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Où le verser : pas encore rempli')).toBeTruthy();
  });
});
