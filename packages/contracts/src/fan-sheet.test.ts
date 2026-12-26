import { describe, expect, it } from 'vitest';

import {
  FAN_CARD_FIELDS,
  FanCardFieldSchema,
  type FanCardEntry,
  type FanCardField,
  type FanCardValue,
  type FanPlatformNoteView,
} from './fan-card';
import {
  agoWords,
  FAN_SHEET_LABELS,
  fanCardAfter,
  fanCardError,
  fanCardWithNote,
  fanChecksCount,
  fanEntriesOf,
  fanFormOf,
  fanSheetOf,
  fanSourceLine,
  fanValueText,
  planFanForm,
} from './fan-sheet';
import { FanFlagsSchema } from './fans';
import { FanIdSchema } from './ids';

/* Everything here is invented. */
const fanId = FanIdSchema.parse('01920000-0000-7000-8000-000000000001');
const now = new Date('2026-11-08T18:00:00Z');
const value = (items: string[], patch: Partial<FanCardValue> = {}): FanCardValue => ({
  items,
  source: 'declared',
  observedAt: '2026-11-05T18:00:00Z',
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
  sourceQuote: null,
  ...patch,
});
const known = (field: FanCardField, ...items: string[]): FanCardEntry => ({
  field,
  current: value(items),
  toCheck: [],
});
const flags = FanFlagsSchema.parse({});
const sheet = (
  fields: FanCardEntry[],
  context: Partial<Parameters<typeof fanSheetOf>[1]> = {},
  note: FanPlatformNoteView | null = null,
) => fanSheetOf({ fields, others: [], note }, { flags, now, ...context });
const written = (canvas: FanPlatformNoteView['canvas'], ...others: string[]): FanPlatformNoteView => ({
  fanId,
  canvas,
  others,
});

describe('the fan’s one sheet (Charles, 25/12)', () => {
  it('says who he is, then the same lines in the same order, what he does not want first', () => {
    const his = sheet([
      known('desires', 'les tenues rouges'),
      known('hobbies', 'la moto', 'la pêche'),
      known('job', 'cuisinier'),
      known('limits', 'les vocaux'),
      known('location', 'Metz'),
      known('age', '38'),
      known('first_name', 'karim'),
    ]);
    expect([his.name, his.age, his.city]).toEqual(['Karim', '38 ans', 'Metz']);
    expect(his.rows.map(({ label, text }) => [label, text])).toEqual([
      ['Il ne veut pas', 'Les vocaux'],
      ['Métier', 'Cuisinier'],
      ['Passions', 'La moto, la pêche'],
      ['Fantasmes', 'Les tenues rouges'],
    ]);
    // Who he is has its source in « Toute sa fiche », and nothing of the table is said twice there.
    expect(his.groups.map(({ title, rows }) => [title, rows.map(({ field }) => field)])).toEqual([
      ['Lui', ['first_name', 'location', 'age']],
    ]);
  });

  it('asks at most three things, in the order that helps, and nothing of a fan to spare', () => {
    expect(sheet([]).ask).toBe('son prénom, son métier et ses passions');
    expect(sheet([known('first_name', 'Marc'), known('job', 'x'), known('hobbies', 'x')]).ask).toBe(
      'sa ville, sa situation et son âge',
    );
    const last = ['first_name', 'job', 'hobbies', 'location', 'situation'] as const;
    expect(sheet(last.map((field) => known(field, 'x'))).ask).toBe('son âge');
    expect(sheet([], { flags: FanFlagsSchema.parse({ fragile: true }) }).ask).toBeNull();
    expect(sheet([], { flags: FanFlagsSchema.parse({ doNotContact: true }) }).ask).toBeNull();
    // Not read yet: closed.
    expect(sheet([], { flags: null }).ask).toBeNull();
  });

  it('never reads a contested age as a fact, and says an adult a person confirmed (IA-12)', () => {
    const doubt = { since: '2026-11-08T10:00:00.000Z', by: 'human' };
    const disputed = FanFlagsSchema.parse({ ageDisputed: doubt });
    expect(sheet([known('age', '38')], { flags: disputed }).age).toBe('38 ans (contesté)');
    // No number: the alert says it, not his title.
    expect(sheet([], { flags: disputed }).age).toBeNull();
    const confirmed = FanFlagsSchema.parse({ ageConfirmedAt: '2026-10-23T10:00:00.000Z' });
    expect(sheet([], { flags: confirmed }).age).toBe('Majeur');
    expect(
      sheet(
        ['first_name', 'job', 'hobbies', 'location'].map((f) => known(FanCardFieldSchema.parse(f), 'x')),
        { flags: confirmed },
      ).ask,
    ).toBe('sa situation');
  });

  it('masks what is intimate while his age is in doubt, never what he does not want', () => {
    const his = sheet(
      [known('desires', 'x'), known('outfits', 'y'), known('limits', 'z'), known('lead', 'both')],
      {
        masked: true,
      },
    );
    expect(his.rows.map(({ field }) => field)).toEqual(['limits']);
    expect(his.groups.map(({ title }) => title)).toEqual(['Avec elle']);
    const form = fanFormOf([known('first_name', 'x')], { age: false, masked: true });
    const fields = [...form.first, ...form.rest].map(({ field }) => field);
    expect(fields).toContain('limits');
    expect(fields).not.toContain('desires');
  });

  it('puts under a line what the AI read since, with the two ways out', () => {
    const waiting: FanCardEntry = {
      field: 'job',
      current: value(['cuisinier'], { source: 'noted' }),
      toCheck: [value(['serveur'], { source: 'inferred', sourceQuote: 'je sers en salle' })],
    };
    const [row] = sheet([waiting]).rows;
    expect(row?.check).toEqual({
      says: 'Lyah a lu «\u00a0Serveur\u00a0»',
      quote: 'je sers en salle',
      keep: { items: ['cuisinier'] },
      take: { items: ['serveur'] },
      takeWord: 'Remplacer',
      takenWord: 'Remplacé',
      keepWord: 'Garder',
      keptWord: 'Gardé',
      folded: false,
    });
    expect(fanChecksCount({ fields: [waiting, known('age', '30')], note: null })).toBe(1);
    // Cleared by a person: keeping it leaves it empty.
    const cleared = sheet([{ ...waiting, current: null }]).rows[0];
    expect([cleared?.text, cleared?.check?.keep]).toEqual([null, { clear: true }]);
    // Who he is takes a line only while something waits there.
    expect(
      sheet([{ field: 'first_name', current: value(['Marc']), toCheck: [value(['Marco'])] }]).rows.map(
        ({ field }) => field,
      ),
    ).toEqual(['first_name']);
  });

  it('adds a refusal the AI read to those he has, and never shortens them', () => {
    const [row] = sheet([
      { field: 'limits', current: value(['les vocaux']), toCheck: [value(['les appels', 'les vocaux'])] },
    ]).rows;
    expect(row?.check?.take).toEqual({ items: ['les vocaux', 'les appels'] });
    expect(row?.check?.takeWord).toBe('Ajouter');
  });

  it('names every field, reads a closed value by its label, and says where a value comes from', () => {
    expect(Object.keys(FAN_SHEET_LABELS).toSorted()).toEqual(
      FAN_CARD_FIELDS.map(({ field }) => field).toSorted(),
    );
    expect(fanValueText('intensity', ['naughty'])).toBe('Coquin');
    expect(fanValueText('outfits', ['lingerie noire', 'cosplay'])).toBe('Lingerie noire, cosplay');
    expect(fanSourceLine(value(['x']), now)).toBe('Dit par lui, il y a 3 jours');
    expect(fanSourceLine(value(['x'], { source: 'noted', notedByName: 'Léa' }), now)).toBe(
      'Noté par Léa, il y a 3 jours',
    );
    expect(agoWords('2026-11-08T17:59:40Z', now)).toBe('à l’instant');
    expect(agoWords('2026-11-07T12:00:00Z', now)).toBe('hier');
    expect(agoWords('2026-09-01T18:00:00Z', now)).toBe('il y a 2 mois');
  });
});

describe('« Corriger »', () => {
  it('starts with what he does not want; for a fan nobody knows, with what to ask', () => {
    const his = fanFormOf([known('first_name', 'Marc'), known('hobbies', 'la moto', 'la pêche')], {
      age: false,
    });
    expect(his.first.map(({ label }) => label).slice(0, 3)).toEqual(['Il ne veut pas', 'Prénom', 'Ville']);
    expect(his.first.find(({ field }) => field === 'hobbies')?.text).toBe('la moto, la pêche');
    const unknown = fanFormOf([], { age: false });
    expect(unknown.first.map(({ field }) => field)).toEqual(['first_name', 'job', 'hobbies']);
    expect(unknown.rest[0]?.field).toBe('limits');
    // His age is corrected only where it is today.
    const fields = (age: boolean) => {
      const form = fanFormOf([], { age });
      return [...form.first, ...form.rest].map(({ field }) => field);
    };
    expect(fields(false)).not.toContain('age');
    expect(fields(true).toSorted()).toEqual(FAN_CARD_FIELDS.map(({ field }) => field).toSorted());
  });

  it('writes only what changed, and says when a refusal of his would be erased', () => {
    const entries = [known('limits', 'les vocaux', 'les appels'), known('job', 'cuisinier')];
    const plan = (texts: Parameters<typeof planFanForm>[1], written: FanCardField[] = []) =>
      planFanForm(entries, texts, written);
    expect(plan({ job: ' cuisinier ', situation: '' })).toEqual({ edits: [], problems: {}, erases: false });
    // A one-value field keeps its commas; a list is parted by them.
    expect(
      plan({ job: 'chef', situation: 'Séparé, un fils', hobbies: 'la moto,\n la  pêche ,' }).edits,
    ).toEqual([
      { field: 'situation', body: { items: ['Séparé, un fils'] } },
      { field: 'job', body: { items: ['chef'] } },
      { field: 'hobbies', body: { items: ['la moto', 'la pêche'] } },
    ]);
    expect(plan({ job: 'chef' }, ['job']).edits).toEqual([]);
    expect(plan({ job: '' })).toMatchObject({ edits: [{ body: { clear: true } }], erases: false });
    expect(plan({ limits: 'les vocaux, les appels, le noir' }).erases).toBe(false);
    expect(plan({ limits: 'les vocaux' }).erases).toBe(true);
    expect(plan({ limits: '' })).toMatchObject({ edits: [{ body: { clear: true } }], erases: true });
    expect(plan({ job: 'x'.repeat(301) }).problems).toEqual({ job: '300 caractères au plus.' });
  });

  it('says a refused value in a person’s words, nothing written', () => {
    const body = (code: string): unknown => ({ error: { code, message: 'x', requestId: 'r' } });
    expect(fanCardError(422, body('fan_card_value_unprocessable'))).toMatch(/ni adresse, ni numéro/u);
    expect(fanCardError(400, body('fan_card_value_invalid'))).toMatch(/ne va pas dans cette case/u);
    expect(fanCardError(0, null)).toMatch(/^Le serveur ne répond pas/u);
  });
});

describe('the note written on the platform (ADR 0018, avenant du 25/12/2026)', () => {
  it('fills what his card does not know, and says where it comes from', () => {
    const his = sheet(
      [known('job', 'cuisinier')],
      {},
      written(
        [
          { slot: 'first_name', value: 'karim' },
          { slot: 'age', value: '38 ans' },
          { slot: 'hobbies', value: 'la moto, la pêche' },
        ],
        'Écrit surtout le soir',
        'Timide au début',
      ),
    );
    expect([his.name, his.age]).toEqual(['Karim', '38 ans']);
    expect(his.rows.map(({ label, text, source, check }) => [label, text, source, check])).toEqual([
      ['Métier', 'Cuisinier', 'Dit par lui, il y a 3 jours', null],
      ['Passions', 'La moto, la pêche', 'Écrit dans Reveal', null],
    ]);
    expect(his.ask).toBe('sa ville et sa situation');
    expect(his.platformNote).toBe('Écrit surtout le soir\nTimide au début');
  });

  it('never replaces his card by itself: the gap is said, and a person settles it', () => {
    const fields = [known('job', 'cuisinier'), known('hobbies', 'la moto'), known('age', '38')];
    const note = written([
      { slot: 'job', value: 'Serveur' },
      { slot: 'hobbies', value: 'moto, pêche' },
      { slot: 'age', value: '41' },
    ]);
    const his = sheet(fields, {}, note);
    expect(his.rows.map(({ field, text, check }) => [field, text, check?.says, check?.take])).toEqual([
      ['age', '38 ans', 'Reveal\u00a0: «\u00a041 ans\u00a0»', { items: ['41'] }],
      ['job', 'Cuisinier', 'Reveal\u00a0: «\u00a0Serveur\u00a0»', { items: ['Serveur'] }],
      ['hobbies', 'La moto', 'Reveal\u00a0: «\u00a0Pêche\u00a0»', { items: ['la moto', 'pêche'] }],
    ]);
    expect(his.rows.map(({ check }) => [check?.keepWord, check?.takeWord, check?.keep])).toEqual([
      ['Garder', 'Remplacer', { items: ['38'] }],
      ['Garder', 'Remplacer', { items: ['cuisinier'] }],
      ['Ignorer', 'Ajouter', { items: ['la moto'] }],
    ]);
    expect(fanChecksCount({ fields, note })).toBe(3);
    const now = { fanId, fields, others: [] };
    expect(fanChecksCount(fanCardAfter({ ...now, note }, now, 'job'))).toBe(2);
    // Something the AI read waited there and was asked first: the note's gap is asked next.
    const waited = { ...known('job', 'cuisinier'), toCheck: [value(['chef'])] };
    expect(fanCardAfter({ ...now, fields: [waited], note }, now, 'job').note).toEqual(note);
  });

  it('says a note never read, keeps the one read before, and is silent when there is none to read', () => {
    const view = { fanId, fields: [], others: [] };
    const note = written([{ slot: 'job', value: 'pompier' }]);
    const failed = fanCardWithNote(view, undefined, undefined);
    expect(fanSheetOf(failed, { flags: {}, now }).platformUnread).toBe(true);
    // Still unread the next time, and after a change of his card; read at last, nothing is said.
    expect(fanCardWithNote(view, undefined, failed).noteUnread).toBe(true);
    expect(fanCardAfter(failed, view, 'job').noteUnread).toBe(true);
    const read = fanCardWithNote(view, note, failed);
    expect(read).toEqual({ ...view, note });
    expect(fanCardWithNote(view, undefined, read)).toEqual(read);
    expect(fanCardWithNote(view, null, undefined).noteUnread).toBeUndefined();
  });

  it('says nothing when his card already holds its words, case and accents aside', () => {
    const his = sheet(
      [known('job', 'Infirmier de nuit'), known('location', 'Orléans')],
      {},
      written([
        { slot: 'job', value: 'infirmier' },
        { slot: 'location', value: 'orleans' },
      ]),
    );
    expect(his.rows.map(({ check }) => check)).toEqual([null]);
  });

  it('keeps among the notes an age the card cannot hold', () => {
    const his = sheet([], {}, written([{ slot: 'age', value: 'la trentaine' }]));
    expect([his.age, his.platformNote]).toEqual([null, 'Âge : la trentaine']);
  });

  it('masks what is intimate in it too while his age is in doubt', () => {
    const his = sheet([], { masked: true }, written([{ slot: 'desires', value: 'les tenues rouges' }]));
    expect(his.rows).toEqual([]);
  });

  it('is in the form as he reads it: untouched it writes nothing, emptied it is cleared', () => {
    const entries = fanEntriesOf({ fields: [], note: written([{ slot: 'job', value: 'serveur' }]) });
    const form = fanFormOf(entries, { age: false });
    expect([...form.first, ...form.rest].find(({ field }) => field === 'job')?.text).toBe('serveur');
    expect(planFanForm(entries, { job: 'serveur' }, []).edits).toEqual([]);
    expect(planFanForm(entries, { job: '' }, []).edits).toEqual([{ field: 'job', body: { clear: true } }]);
  });
});
