import {
  AGENCY_SETUP_STEPS,
  CREATOR_SETUP_STEPS,
  CreatorIdSchema,
  MEMBER_SETUP_STEPS,
  TeamMemberIdSchema,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { agencyLines, byGroup, creatorLines, memberLines, nextInGroups, nextOf, progressOf } from './model';

const ANNA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
const THEO = TeamMemberIdSchema.parse('0192f3a0-0000-7000-8000-0000000000d1');

describe('« Mise en route » words', () => {
  it('names every creator step and says where it is done', () => {
    const lines = creatorLines(
      ANNA,
      CREATOR_SETUP_STEPS.map((key) => ({ key, state: 'todo' as const, note: null })),
    );
    expect(lines.every((line) => line.label.length > 0 && line.target !== null)).toBe(true);
    expect(lines.find((line) => line.key === 'persona')?.target).toEqual({
      kind: 'sheet',
      sheet: 'persona',
      creatorId: ANNA,
    });
    expect(lines.find((line) => line.key === 'agent_mode')?.target).toEqual({
      kind: 'dashboard',
      creatorId: ANNA,
    });
  });

  it('says an expired agent session as an avertissement, and how many media wait for a description', () => {
    const [expired, soon] = creatorLines(ANNA, [
      {
        key: 'agent_session',
        state: 'todo',
        note: { kind: 'agent_session', session: 'expired', keyAnswers: false },
      },
      {
        key: 'agent_session',
        state: 'done',
        note: { kind: 'agent_session', session: 'warning', keyAnswers: false },
      },
    ]);
    expect(expired?.warning).toBe(true);
    // Red, not amber: nothing reaches her fans, as her header says it (Design, 12/12).
    expect(expired?.urgent).toBe(true);
    expect(expired?.verb).toBe('Le guide');
    expect(soon?.warning).toBe(false);
    expect(soon?.urgent).toBeUndefined();
    expect(soon?.hint).toContain('expire bientôt');
    const [media] = creatorLines(ANNA, [
      { key: 'media_described', state: 'todo', note: { kind: 'media', total: 5, waiting: 2 } },
    ]);
    expect(media?.hint).toBe('2 sur 5 attendent une description validée : Lyah ne les envoie pas.');
  });

  it('names every agency step', () => {
    const lines = agencyLines(
      AGENCY_SETUP_STEPS.map((key) => ({ key, state: 'todo' as const, note: null, blocking: false })),
    );
    expect(lines.map((line) => line.key)).toEqual([...AGENCY_SETUP_STEPS]);
    expect(lines.every((line) => line.label.length > 0 && line.hint !== null && line.target !== null)).toBe(
      true,
    );
    expect(lines.find((line) => line.key === 'platform_key')?.label).toBe('La clé Reveal de l’agence');
    expect(lines.find((line) => line.key === 'ai_key')?.target).toEqual({
      kind: 'page',
      to: '/reglages/modeles-ia',
    });
  });

  it('groups a creator’s steps, and keeps a list without groups as it is', () => {
    const lines = creatorLines(
      ANNA,
      CREATOR_SETUP_STEPS.map((key) => ({ key, state: 'todo' as const, note: null })),
    );
    expect([...new Set(byGroup(lines).map((line) => line.group))]).toEqual([
      'Son compte',
      'Lyah',
      'Contenu',
      'Argent',
    ]);
    expect(byGroup(lines)).toHaveLength(lines.length);
    const members = memberLines(THEO, [{ key: 'extension', state: 'todo', note: null }]);
    expect(byGroup(members)).toEqual(members);
  });

  it('names the same next step on her card as on her sheet: the first of its groups’ order (audit UI 21/12)', () => {
    // The server's order puts a « Contenu » step before a « Son compte » one: the sheet reads groups first.
    const lines = creatorLines(ANNA, [
      { key: 'media_described', state: 'todo', note: null },
      { key: 'night_alerts', state: 'todo', note: null },
    ]);
    expect(nextOf(lines)?.key).toBe('media_described');
    expect(nextInGroups(lines)?.key).toBe('night_alerts');
  });

  it('asks to launch the reliability check, and to follow the guide for the extension', () => {
    const [check] = creatorLines(ANNA, [{ key: 'reliability_check', state: 'todo', note: null }]);
    expect(check?.verb).toBe('Lancer');
    const [extension] = memberLines(THEO, [{ key: 'extension', state: 'todo', note: null }]);
    expect(extension?.verb).toBe('Le guide');
  });

  it('says the mode in force, and the notifications off', () => {
    const [mode, night, none] = creatorLines(ANNA, [
      { key: 'agent_mode', state: 'done', note: { kind: 'agent_mode', mode: 'copilot' } },
      { key: 'night_alerts', state: 'todo', note: { kind: 'push_off' } },
      { key: 'night_alerts', state: 'todo', note: null },
    ]);
    expect(mode?.hint).toBe('Copilote');
    expect(night?.hint).toBe(
      'Les notifications ne sont pas branchées sur ce serveur : personne n’est prévenu la nuit.',
    );
    expect(none?.hint).toBe(
      'Aucun propriétaire n’a activé les notifications sur un appareil : personne n’est prévenu la nuit.',
    );
  });

  it('takes the agency’s share read at Reveal for the percentage, or asks for one of the two (ADR 0054 § 7)', () => {
    const [read, todo] = creatorLines(ANNA, [
      { key: 'agency_rate', state: 'done', note: { kind: 'share_read_on_platform' } },
      { key: 'agency_rate', state: 'todo', note: null },
    ]);
    expect(read?.label).toBe('La part de l’agence');
    expect(read?.hint).toBe('Lue chez Reveal : le pourcentage est facultatif.');
    expect(todo?.hint).toBe('Relie son compte Reveal pour la lire, ou règle le pourcentage.');
  });

  it('says how many scripts the agent has to offer, against her rhythm, and sends to her sheet', () => {
    const [both, short, none] = creatorLines(ANNA, [
      { key: 'scripts', state: 'done', note: { kind: 'scripts', day: 2, night: 2, total: 3, wanted: 3 } },
      { key: 'scripts', state: 'todo', note: { kind: 'scripts', day: 2, night: 0, total: 2, wanted: 5 } },
      { key: 'scripts', state: 'todo', note: { kind: 'scripts', day: 0, night: 0, total: 0, wanted: null } },
    ]);
    expect(both?.label).toBe('Ses scripts prêts dans Reveal');
    expect(both?.hint).toBe('3 scripts prêts dans Reveal, dont 1 jour et nuit.');
    expect(short?.hint).toBe(
      '2 scripts prêts dans Reveal sur 5 voulus dans son rythme. Aucun ne joue la nuit.',
    );
    expect(none?.hint).toBe('Aucun script prêt dans Reveal : Lyah discute, mais n’a rien à vendre.');
    expect(both?.target).toEqual({ kind: 'sheet', sheet: 'scripts', creatorId: ANNA });
    const [grid] = creatorLines(ANNA, [{ key: 'custom_prices', state: 'todo', note: null }]);
    expect(grid?.target).toEqual({ kind: 'sheet', sheet: 'custom', creatorId: ANNA });
  });

  it('names every member step', () => {
    const lines = memberLines(
      THEO,
      MEMBER_SETUP_STEPS.map((key) => ({ key, state: 'done' as const, note: null })),
    );
    expect(lines.map((line) => line.hint)).toEqual([null, null, null, null, null, null, null]);
    expect(progressOf(lines)).toEqual({ done: 7, total: 7 });
    expect(nextOf(lines)).toBeUndefined();
  });

  it('puts a step to do before one that waits on someone else', () => {
    const lines = memberLines(THEO, [
      { key: 'invitation', state: 'waiting', note: null },
      { key: 'creators', state: 'todo', note: null },
    ]);
    expect(nextOf(lines)?.key).toBe('creators');
  });

  it('puts a link that died unused first', () => {
    const lines = memberLines(THEO, [
      { key: 'second_factor', state: 'todo', note: null },
      { key: 'invitation', state: 'todo', note: { kind: 'invitation_expired' } },
    ]);
    expect(nextOf(lines)?.key).toBe('invitation');
  });

  it('says what holds his first invoice and where it is settled', () => {
    const [file, agency] = memberLines(THEO, [
      {
        key: 'billing',
        state: 'todo',
        note: { kind: 'billing', reason: 'no_mandate', reasons: ['no_mandate'] },
      },
      {
        key: 'billing',
        state: 'todo',
        note: { kind: 'billing', reason: 'agency_missing', reasons: ['agency_missing'] },
      },
    ]);
    expect(file?.hint).toBe(
      'Sa première facture ne partirait pas : le membre n’a pas encore accepté son mandat de facturation.',
    );
    expect(file?.target).toEqual({ kind: 'file', memberId: THEO });
    expect(agency?.target).toEqual({ kind: 'page', to: '/reglages/facturation' });
    const [residence] = memberLines(THEO, [
      {
        key: 'billing',
        state: 'todo',
        note: { kind: 'billing', reason: 'tax_residence_missing', reasons: ['tax_residence_missing'] },
      },
    ]);
    expect(residence?.hint).toBe(
      'Son premier versement serait bloqué : son attestation de résidence fiscale manque.',
    );
    expect(residence?.target).toEqual({ kind: 'file', memberId: THEO });
  });

  it('asks a new link once an invitation died unused', () => {
    const [member] = memberLines(THEO, [
      { key: 'invitation', state: 'todo', note: { kind: 'invitation_expired' } },
    ]);
    expect(member).toMatchObject({
      hint: 'Son lien a expiré sans être ouvert.',
      verb: 'Nouveau lien',
      warning: true,
      target: { kind: 'anchor', id: `acces-${THEO}` },
    });
    const [creator] = creatorLines(ANNA, [
      { key: 'access', state: 'todo', note: { kind: 'invitation_expired' } },
    ]);
    expect(creator).toMatchObject({
      verb: 'Nouveau lien',
      warning: true,
      target: { kind: 'sheet', sheet: 'access', creatorId: ANNA },
    });
  });
});
