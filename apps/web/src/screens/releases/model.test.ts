import type { ReleasePart, ReleasePartKind } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { hers, MARC, NOW, release, YOU, ZONE } from './fixture';
import {
  approveLabel,
  askOf,
  herLineOf,
  herNote,
  isCurrent,
  releaseItems,
  statusOf,
  toggleAside,
  withdrawalWords,
  wordsOf,
} from './model';

type States = Partial<Record<ReleasePartKind, Partial<ReleasePart>>>;
const all = (part: Partial<ReleasePart>): States => ({ story: part, post: part, mass_dm: part });
/** « 12 h 30 » holds unbreakable spaces: read here as plain ones. */
const plain = (text: string): string => text.replaceAll(/[\u00a0\u202f]/gu, ' ');
const words = (states: States) => {
  const { title, detail, tone } = wordsOf(release(states), ZONE, NOW);
  return { title: plain(title), detail: plain(detail), tone };
};
const YESTERDAY_20H = '2027-03-09T19:00:00.000Z';

describe('what the card says and asks', () => {
  it('waits for one yes', () => {
    expect(askOf(release(), NOW)).toEqual({ kind: 'review' });
    expect(words({})).toEqual({
      title: 'Demain, la robe rouge',
      detail: 'Chez Lina. Rien ne sort sans ton oui',
      tone: null,
    });
  });

  it('then for a hand in Reveal, and says what is left when it stopped halfway', () => {
    expect(askOf(release(all({ state: 'approved' })), NOW)).toEqual({
      kind: 'schedule',
      part: 'story',
      resumed: false,
    });
    const half: States = { ...all({ state: 'scheduled', said: YOU }), mass_dm: { state: 'approved' } };
    expect(askOf(release(half), NOW)).toEqual({ kind: 'schedule', part: 'mass_dm', resumed: true });
    expect(words(half)).toMatchObject({ detail: 'Il manque le Mass DM', tone: 'warn' });
  });

  it('never says « programmé » without saying by whom', () => {
    expect(words(all({ state: 'scheduled', said: YOU })).detail).toBe(
      'Les trois sont programmés dans Reveal, d’après toi',
    );
    expect(words(all({ state: 'scheduled', said: MARC })).detail).toBe(
      'Les trois sont programmés dans Reveal, d’après Marc',
    );
    expect(
      words({ ...all({ state: 'scheduled', said: MARC }), story: { state: 'scheduled', said: YOU } }).detail,
    ).toBe('Les trois sont programmés dans Reveal, d’après l’équipe');
  });

  it('is amber on what is left only once the others are in Reveal', () => {
    const tone = (states: States) => {
      const view = release(states);
      const message = view.parts.find((part) => part.kind === 'mass_dm');
      return message && statusOf(view, message, NOW);
    };
    expect(tone(all({ state: 'approved' }))).toMatchObject({ text: 'À programmer', tone: null });
    expect(
      tone({ ...all({ state: 'scheduled', said: MARC }), mass_dm: { state: 'approved' } }),
    ).toMatchObject({ text: 'À programmer', tone: 'warn' });
  });

  it('names who did it to anyone else: « tu » is only for the one who did', () => {
    const due = (said: ReleasePart['said']): States => ({
      story: { state: 'removal_due', removalReason: 'withdrawn', said },
    });
    expect(words(due(YOU)).detail).toMatch(/^Tu l’avais déjà programmée\. /u);
    expect(words(due(MARC)).detail).toMatch(/^Marc l’avait déjà programmée\. /u);
    const deleted = (said: ReleasePart['said']) => {
      const view = release({
        story: { state: 'removed', removalReason: 'withdrawn', deletedInReveal: true, said },
      });
      const [story] = view.parts;
      return story && statusOf(view, story, NOW)?.text;
    };
    expect(deleted(YOU)).toBe('Supprimée, d’après toi');
    expect(deleted(MARC)).toBe('Supprimée, d’après Marc');
  });

  it('asks whether it is online once its hour passed', () => {
    const late: States = {
      story: { state: 'online', said: YOU },
      post: { state: 'scheduled', said: YOU, at: YESTERDAY_20H, unconfirmed: true },
      mass_dm: { state: 'scheduled', said: YOU },
    };
    expect(words(late)).toEqual({
      title: 'Le post est-il en ligne ?',
      detail: 'Il devait sortir hier à 20 h. Personne ne l’a confirmé',
      tone: 'warn',
    });
    const view = release(late);
    const message = view.parts.find((part) => part.kind === 'mass_dm');
    expect(message && statusOf(view, message, NOW)?.text).toBe('À retenir si le post n’est pas sorti');
  });

  it('puts what she took back before everything else, with the hour it goes out at', () => {
    const taken: States = {
      story: { state: 'removal_due', removalReason: 'withdrawn', said: YOU },
      post: { state: 'scheduled', said: YOU, at: YESTERDAY_20H, unconfirmed: true },
    };
    expect(askOf(release(taken), NOW)).toEqual({ kind: 'delete', parts: ['story'] });
    expect(words(taken)).toEqual({
      title: 'Lina a retiré la story',
      detail: 'Tu l’avais déjà programmée. Si personne ne supprime, elle sort demain à 12 h 30',
      tone: 'urgent',
    });
    expect(
      words({ story: { state: 'removal_due', removalReason: 'withdrawn', wasOnline: true, said: MARC } })
        .detail,
    ).toBe('Elle est déjà en ligne');
  });

  it('says the session is gone when the agency took it out, never that she did', () => {
    const gone: Partial<ReleasePart> = { state: 'removal_due', removalReason: 'media_gone', said: MARC };
    expect(words({ story: gone })).toEqual({
      title: 'Supprime la story dans Reveal',
      detail:
        'La séance n’est plus dans les dépôts de Lina. Marc l’avait déjà programmée. Si personne ne supprime, elle sort demain à 12 h 30',
      tone: 'urgent',
    });
    const removed: Partial<ReleasePart> = { state: 'removed', removalReason: 'media_gone' };
    expect(words(all(removed))).toEqual({
      title: 'La robe rouge',
      detail: 'La séance n’est plus dans les dépôts de Lina',
      tone: null,
    });
    expect(words(all({ ...removed, removalReason: 'withdrawn' })).detail).toBe(
      'Lina a retiré la story, le post et le Mass DM',
    );
  });

  it('says under each part who took it back, her only when she did (recette 24/12)', () => {
    const under = (removalReason: ReleasePart['removalReason']) => {
      const view = release(all({ state: 'removed', removalReason }));
      return view.parts.map((part) => statusOf(view, part, NOW)?.text);
    };
    expect(under('withdrawn')).toEqual(['Retirée par Lina', 'Retiré par Lina', 'Retiré par Lina']);
    expect(under('media_gone')).toEqual([
      'Retirée avec la séance',
      'Retiré avec la séance',
      'Retiré avec la séance',
    ]);
    expect(under('post_not_online')[2]).toBe('Retiré, le post n’est pas sorti');
  });

  it('lets the session speak as soon as the agency took one part out, whatever she took back before', () => {
    const hers: Partial<ReleasePart> = { removalReason: 'withdrawn', said: MARC };
    const agencys: Partial<ReleasePart> = { removalReason: 'media_gone', said: MARC };
    const mixed = (state: ReleasePart['state']): States => ({
      story: { ...hers, state },
      post: { ...agencys, state },
      mass_dm: { ...agencys, state },
    });
    const due = words(mixed('removal_due'));
    expect(due.title).toBe('Supprime la story, le post et le Mass DM dans Reveal');
    expect(due.detail).toContain('La séance n’est plus dans les dépôts de Lina');
    expect(words(mixed('removed')).detail).toBe('La séance n’est plus dans les dépôts de Lina');
  });

  it('never says she took back a message stopped because its post is not out', () => {
    expect(
      words({
        story: { state: 'removal_due', removalReason: 'withdrawn', said: MARC },
        post: { state: 'not_online', said: MARC, at: YESTERDAY_20H },
        mass_dm: { state: 'removal_due', removalReason: 'post_not_online', said: MARC },
      }).title,
    ).toBe('Lina a retiré la story');
    expect(words(all({ state: 'removed', removalReason: 'post_not_online' })).detail).toBe(
      'Tout est écarté, rien ne sort',
    );
  });

  it('stops the message that announces a post nobody sees, then asks another evening', () => {
    const missed: Partial<ReleasePart> = { state: 'not_online', said: YOU, at: YESTERDAY_20H };
    const story: Partial<ReleasePart> = { state: 'online', said: YOU };
    expect(
      words({
        story,
        post: missed,
        mass_dm: { state: 'removal_due', removalReason: 'post_not_online', said: YOU },
      }).title,
    ).toBe('Supprime le Mass DM dans Reveal');
    const after: States = { story, post: missed, mass_dm: { state: 'approved', said: YOU } };
    expect(askOf(release(after), NOW)).toEqual({ kind: 'new_hour', part: 'post' });
    expect(words(after).title).toBe('Le post n’est pas sorti');
  });

  it('asks another hour for a part nobody scheduled in time', () => {
    const late: States = { ...all({ state: 'approved' }), story: { state: 'approved', at: YESTERDAY_20H } };
    expect(askOf(release(late), NOW)).toEqual({ kind: 'new_hour', part: 'story' });
    expect(words(late)).toEqual({
      title: 'L’heure de la story est passée',
      detail: 'La robe rouge, chez Lina. Choisis un autre moment, puis programme-la',
      tone: null,
    });
  });

  it('keeps on screen what asks something, and lets go what left before yesterday', () => {
    const old = '2027-03-01T19:00:00.000Z';
    expect(isCurrent(release(all({ state: 'online', at: old })), ZONE, NOW)).toBe(false);
    expect(isCurrent(release(all({ state: 'online', at: YESTERDAY_20H })), ZONE, NOW)).toBe(true);
    expect(isCurrent(release(all({ state: 'removal_due', at: old })), ZONE, NOW)).toBe(true);
  });
});

describe('what is set aside before the yes', () => {
  const kinds = ['story', 'post', 'mass_dm'] as const;
  it('takes the Mass DM with the post it announces, and brings the post back with it', () => {
    const without = toggleAside('fans', kinds, new Set(), 'post');
    expect([...without]).toEqual(['post', 'mass_dm']);
    expect([...toggleAside('fans', kinds, without, 'mass_dm')]).toEqual([]);
  });

  it('leaves the trial message to visitors on its own', () => {
    expect([...toggleAside('everyone', kinds, new Set(), 'post')]).toEqual(['post']);
  });

  it('names what the yes sends out', () => {
    expect(approveLabel(kinds)).toBe('Valider les trois');
    expect(approveLabel(['story', 'post'])).toBe('Valider la story et le post');
    expect(approveLabel([])).toBe('Tout écarter');
  });
});

describe('« À toi »', () => {
  const lines = (states: States) =>
    releaseItems([release(states)], ZONE, NOW).map((one) => ({ ...one, detail: one.detail.map(plain) }));

  it('says one line per release, red only for what she took back', () => {
    expect(lines({})).toMatchObject([
      {
        tone: 'warn',
        title: 'Relis la sortie de demain',
        detail: ['Chez Lina : la story, le post et le Mass DM. Un seul oui suffit'],
      },
    ]);
    expect(lines({ story: { state: 'removal_due', removalReason: 'withdrawn', said: MARC } })).toMatchObject([
      {
        tone: 'danger',
        title: 'Supprime la story dans Reveal',
        detail: [
          'Lina a retiré la story. Marc l’avait déjà programmée. Si personne ne supprime, elle sort demain à 12 h 30',
        ],
      },
    ]);
  });

  it('says nothing once every part is scheduled, but her own words', () => {
    expect(lines(all({ state: 'scheduled', said: YOU }))).toEqual([]);
    expect(
      lines({
        ...all({ state: 'scheduled', said: YOU }),
        story: { state: 'scheduled', said: YOU, herWords: 'Rouge ou jean ?' },
      }),
    ).toMatchObject([{ title: 'Lina dirait la story autrement' }]);
  });
});

describe('what she reads', () => {
  const line = (kind: ReleasePartKind, part: Partial<ReleasePart>) => {
    const view = hers({ [kind]: part });
    const found = view.parts.find((one) => one.kind === kind);
    if (found === undefined) throw new Error('no part');
    return { ...herLineOf(found, ZONE, NOW), ...withdrawalWords(view, found) };
  };

  it('tells the truth on a removal asked: it may still go out, or is out already', () => {
    const due: Partial<ReleasePart> = { state: 'removal_due', removalReason: 'withdrawn' };
    expect(line('story', due)).toMatchObject({
      asked: 'Retrait demandé, l’agence doit encore la supprimer dans Reveal',
      text: 'Tant que ce n’est pas fait, elle peut sortir à l’heure prévue.',
      canWithdraw: false,
    });
    expect(line('story', { ...due, wasOnline: true }).text).toBe('Elle est déjà en ligne.');
  });

  it('says it is deleted in Reveal only when it was there', () => {
    expect(line('story', { state: 'removed', deletedInReveal: true })).toMatchObject({
      text: 'Retirée, l’agence l’a supprimée de Reveal',
      out: true,
    });
    expect(line('story', { state: 'removed' }).text).toBe('Retirée, elle ne sortira pas');
    // Gone, not taken back: her message stays plain to read.
    expect(line('mass_dm', { state: 'online' }).out).toBe(false);
  });

  it('never offers to take back a message already gone', () => {
    expect(line('mass_dm', { state: 'online' }).canWithdraw).toBe(false);
    expect(line('mass_dm', { state: 'scheduled', at: YESTERDAY_20H, unconfirmed: true }).canWithdraw).toBe(
      false,
    );
    expect(line('story', { state: 'online' }).canWithdraw).toBe(true);
  });

  it('says her message goes with her post, and what the agency still has to do', () => {
    expect(line('post', { state: 'scheduled' })).toMatchObject({
      effect: 'Ton message l’annonce : il est retiré aussi.',
      then: 'C’est déjà programmé dans Reveal. L’agence doit le supprimer à la main, et tu verras ici quand c’est fait.',
    });
    const both = hers({ post: { state: 'scheduled' }, mass_dm: { state: 'scheduled' } });
    const post = both.parts.find((one) => one.kind === 'post');
    expect(post && withdrawalWords(both, post).then).toContain('L’agence doit les supprimer');
    expect(line('post', { state: 'not_online' }).then).toBe(
      'Il est peut-être encore dans Reveal. L’agence doit le supprimer à la main, et tu verras ici quand c’est fait.',
    );
    expect(line('story', {})).toMatchObject({
      effect: 'Le reste sort comme prévu.',
      then: 'Rien n’est encore programmé : elle ne sortira pas.',
    });
  });

  it('says the agency reads it only while it still does', () => {
    expect(herNote(hers(), NOW)).toMatch(/^L’agence relit/u);
    expect(herNote(hers(all({ state: 'approved' })), NOW)).toMatch(/^L’agence a relu, ça sort à ces heures/u);
    const missed: States = { ...all({ state: 'approved' }), post: { state: 'not_online' } };
    expect(herNote(hers(missed), NOW)).toMatch(/^L’agence a relu ta séance\./u);
  });
});
