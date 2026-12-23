import { describe, expect, it } from 'vitest';

import {
  cameBeforeFinale,
  haggles,
  hagglesBefore,
  insistsForMore,
  mentionsOtherWoman,
  isBareMurmur,
  peakSeen,
  peakStepIndex,
  wantsMadeForHim,
  wantsOtherMan,
} from '../sexting-moves';

const AT = new Date('2026-11-26T21:00:00Z');
const step = (intensities?: string[]) => ({
  stepRef: 'ref',
  kind: 'paid' as const,
  priceMinor: 1000,
  mediaRefs: [],
  ...(intensities !== undefined && { carries: { intensities } }),
});
const sent = (
  stepIndex: number,
  kind: 'free' | 'paid',
  outcome: 'sent' | 'opened' | 'bought' | 'refused',
) => ({
  stepIndex,
  kind,
  outcome,
  priceMinor: null,
  sentAt: AT,
  at: AT,
});

describe('the frankest step of her script (Charles 26/11)', () => {
  it('is the step with the frankest tags, the last on a tie, else the last step', () => {
    expect(peakStepIndex({ steps: [step(['soft']), step(['hardcore']), step(['explicit'])] })).toBe(1);
    expect(peakStepIndex({ steps: [step(['explicit']), step(['explicit'])] })).toBe(1);
    expect(peakStepIndex({ steps: [step(), step(), step()] })).toBe(2);
    expect(peakStepIndex({ steps: [] })).toBeUndefined();
  });

  it('is seen once sent free, or bought or opened; not while paid and locked', () => {
    const script = { steps: [step(['soft']), step(['hardcore']), step(['explicit'])] };
    expect(peakSeen({ steps: [sent(0, 'free', 'sent')] }, script)).toBe(false);
    expect(peakSeen({ steps: [sent(1, 'paid', 'sent')] }, script)).toBe(false);
    expect(peakSeen({ steps: [sent(1, 'paid', 'bought')] }, script)).toBe(true);
    expect(peakSeen({ steps: [sent(1, 'free', 'sent')] }, script)).toBe(true);
    expect(peakSeen({ steps: [sent(1, 'paid', 'bought')] }, undefined)).toBe(false);
  });
});

describe('the moments of the sexting (Charles 26/11)', () => {
  it('he came before the end: his run was still open', () => {
    expect(cameBeforeFinale({ status: 'open' })).toBe(true);
    expect(cameBeforeFinale({ status: 'bought_out' })).toBe(false);
    expect(cameBeforeFinale(null)).toBe(false);
  });

  it('a bare murmur, nothing said', () => {
    for (const murmur of ['mmh', 'Mmmh…', 'hmm', 'oh', 'humm 🥵'])
      expect(isBareMurmur(murmur), murmur).toBe(true);
    for (const said of ['mmh j’adore', 'oh oui continue', 'ok', 'merci'])
      expect(isBareMurmur(said), said).toBe(false);
  });

  it('he haggles or asks for it free', () => {
    expect(haggles('price_objection', 'trop cher')).toBe(true);
    expect(haggles('sexting', 'tu me la fais gratuite ?')).toBe(true);
    expect(haggles('sexting', 'send it for free')).toBe(true);
    expect(haggles('sexting', 'continue, j’adore')).toBe(false);
  });

  it('another man only when a fantasy of his card asks for one', () => {
    expect(wantsOtherMan({ desires: ['candaulisme'] })).toBe(true);
    expect(wantsOtherMan({ desires: ['la regarder avec un autre'] })).toBe(true);
    expect(wantsOtherMan({ desires: ['lingerie noire'] })).toBe(false);
  });

  it('he insists for something more after a disappointing media', () => {
    expect(insistsForMore('bof, tu m’en envoies une autre ?')).toBe(true);
    expect(insistsForMore('il faut compenser là')).toBe(true);
    expect(insistsForMore('je m’attendais à mieux')).toBe(false);
  });

  it('he speaks of another woman', () => {
    expect(mentionsOtherWoman('ma copine dort à côté')).toBe(true);
    expect(mentionsOtherWoman('je parle à d’autres créatrices aussi')).toBe(true);
    expect(mentionsOtherWoman('my wife is away')).toBe(true);
    expect(mentionsOtherWoman('ma mère m’a appelé')).toBe(false);
    expect(mentionsOtherWoman('t’es la plus belle')).toBe(false);
  });
});

describe('wantsMadeForHim (Charles 27/11)', () => {
  it('reads a cam, a video for him, something else, further', () => {
    expect(wantsMadeForHim('Je suis trop chaud, j’ai trop envie d’une cam')).toBe(true);
    expect(wantsMadeForHim('Tu me ferais une vidéo personnalisée ?')).toBe(true);
    expect(wantsMadeForHim('Je voudrais voir autre chose que tes vidéos')).toBe(true);
    expect(wantsMadeForHim('On va plus loin ?')).toBe(true);
  });

  it('leaves the rest of the sexting alone', () => {
    expect(wantsMadeForHim('Mmh t’es trop bonne')).toBe(false);
    expect(wantsMadeForHim('On parle d’autre chose ?')).toBe(false);
    expect(wantsMadeForHim('Je camoufle rien')).toBe(false);
  });
});

describe('hagglesBefore', () => {
  const start = new Date('2030-01-01T20:00:00Z');
  const at = (minutes: number): Date => new Date(start.getTime() + minutes * 60_000);
  it('counts his haggles since her script started, before her last answer only', () => {
    const history = [
      { from: 'fan' as const, text: 'tu me la fais gratuite ?', at: at(-10) },
      { from: 'creator' as const, text: 'non mon cœur', at: at(-9) },
      { from: 'fan' as const, text: 'allez une petite réduc', at: at(1) },
      { from: 'creator' as const, text: 'nope', at: at(2) },
      { from: 'fan' as const, text: 'c’est trop cher', at: at(3) },
      { from: 'creator' as const, text: 'toujours pas', at: at(4) },
      { from: 'fan' as const, text: 'gratos stp', at: at(5) },
    ];
    expect(hagglesBefore(history, start)).toBe(2);
    expect(hagglesBefore(history.slice(0, 4), start)).toBe(1);
    expect(hagglesBefore([{ from: 'fan', text: 'j’adore', at: at(1) }], start)).toBe(0);
  });
});
