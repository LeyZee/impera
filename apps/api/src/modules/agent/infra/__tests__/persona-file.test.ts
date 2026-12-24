import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { StoredPersonaSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { guardSettingsOf, personaForModels, readPersonaFile } from '../persona-file';

const demo = (version: string) =>
  readPersonaFile(
    readFileSync(
      fileURLToPath(new URL(`../../../../../../../personas/demo/${version}.yaml`, import.meta.url)),
      'utf8',
    ),
    'Demo',
    '2026-11-26',
  );

describe('the demo read by the playground, the evals and the simulated fans', () => {
  it('carries the invented resumed-fan settings', () => {
    expect(demo('v0.8.0').resumedKyc).toEqual({
      linesPerDay: 1,
      detour: 'en passant, à propos d’autre chose',
    });
  });
});

describe('her portrait (Charles 24/12/2026)', () => {
  it('opens the sheet the models read, once, never in the middle of it', () => {
    const { personaSheet } = demo('v0.8.0');
    expect(personaSheet.startsWith('"Son portrait : ')).toBe(true);
    expect(personaSheet.split('Son portrait').length).toBe(2);
    expect(personaSheet).not.toContain('Description de la conversation');
  });
});

describe('her switch spaced out (Charles 04/12)', () => {
  const demoText = readFileSync(
    fileURLToPath(new URL('../../../../../../../personas/demo/v0.8.0.yaml', import.meta.url)),
    'utf8',
  );
  const withPause = (pause: Readonly<Record<string, number>>) => {
    const lines = Object.entries(pause).map(([key, value]) => `      ${key}: ${String(value)}`);
    const text = demoText.replace(
      '      min_desire_to_open: 45\n',
      ['      min_desire_to_open: 45', ...lines, ''].join('\n'),
    );
    return readPersonaFile(text, 'Demo', '2026-11-26').sexualizationLimits.switchPause;
  };

  it('carries her pause only with both of her settings (invented values)', () => {
    expect(withPause({ dodges_before_pause: 3, pause_days_after_dodges: 5 })).toEqual({
      afterDodges: 3,
      days: 5,
    });
    expect(withPause({ dodges_before_pause: 3 })).toBeUndefined();
    expect(withPause({})).toBeUndefined();
  });
});

describe('her first-sale lines learnt first with active selling on (ADR 0196, lot 2)', () => {
  const demoText = readFileSync(
    fileURLToPath(new URL('../../../../../../../personas/demo/v0.8.0.yaml', import.meta.url)),
    'utf8',
  );
  // Invented values: the six settings on together, and two lines to know before his first script.
  const ACTIVE = [
    '      first_sale_kyc: [job, situation]',
    '      moment_threshold: 50',
    '      moment_weight_desire: 1',
    '      moment_weight_sexting: 1',
    '      moment_weight_availability: 1',
    '      moment_weight_card: 1',
    '      moment_unknown_percent: 50',
  ];
  const read = (lines: readonly string[]) =>
    readPersonaFile(
      demoText.replace('      min_desire: 75\n', ['      min_desire: 75', ...lines, ''].join('\n')),
      'Demo',
      '2026-11-26',
    );

  it('puts them first in what the brain reads, only once active selling is on', () => {
    expect(read(ACTIVE).kycSlots).toEqual(['job', 'situation', 'first_name', 'age', 'location', 'hobbies']);
    expect(read(ACTIVE).personaSheet).toMatch(/kyc_collect:\n\s+- Métier/u);
    expect(read(ACTIVE.slice(0, 1)).kycSlots).toEqual([
      'first_name',
      'age',
      'location',
      'job',
      'situation',
      'hobbies',
    ]);
  });
});

describe('the bridge after a silent purchase behind her setting (avenant du 24/12/2026)', () => {
  const demoText = readFileSync(
    fileURLToPath(new URL('../../../../../../../personas/demo/v0.8.0.yaml', import.meta.url)),
    'utf8',
  );

  it('is off until Charles enters its minutes', () => {
    expect(readPersonaFile(demoText, 'Demo', '2026-11-26').offerLimits.silentBridgeMinutes).toBeUndefined();
    const on = readPersonaFile(
      demoText.replace('      min_desire: 75\n', '      min_desire: 75\n      silent_bridge_minutes: 25\n'),
      'Demo',
      '2026-11-26',
    );
    expect(on.offerLimits.silentBridgeMinutes).toBe(25);
  });
});

describe('« devine mon âge » behind her switch (Charles 04/12)', () => {
  const demoText = readFileSync(
    fileURLToPath(new URL('../../../../../../../personas/demo/v0.8.0.yaml', import.meta.url)),
    'utf8',
  );

  it('leaves the game off by default, and carries her age to the guards', () => {
    const settings = guardSettingsOf(demo('v0.8.0'));
    expect(settings.ageGame).toBeUndefined();
    expect(settings.herAge).toBeGreaterThanOrEqual(18);
  });

  it('turns it on only when her persona says so', () => {
    const text = demoText.replace(
      '      min_hours_before_following:',
      '      age_game: true\n      min_hours_before_following:',
    );
    expect(text).not.toBe(demoText);
    expect(guardSettingsOf(readPersonaFile(text, 'Demo', '2026-11-26')).ageGame).toBe(true);
  });
});

describe('her close-only words and emoji streak, to the guards (Charles 26/11)', () => {
  it('carries them from her persona to the guards', () => {
    const settings = guardSettingsOf(demo('v0.7.0'));
    expect(settings.closeOnlyWords).toEqual([
      { words: ['Mon cœur'], minTier: 4 },
      { words: ['Mon trésor', 'Ma moitié'], minTier: 5 },
    ]);
    expect(settings.emojiStreakMax).toBe(3);
  });

  it('leaves them out of a persona without them: none kept, the code’s default streak', () => {
    const settings = guardSettingsOf(demo('v0.5.0'));
    expect(settings.closeOnlyWords).toBeUndefined();
    expect(settings.emojiStreakMax).toBeUndefined();
  });

  it('takes her form from her persona first, then her agency’s base style, then the code (ADR 0173)', () => {
    const settings = guardSettingsOf(demo('v0.7.0'), {
      capitalization: 'capital',
      mark_spacing: 'space',
      emoji_streak_max: 5,
    });
    expect(settings.emojiStreakMax).toBe(3);
    expect(settings.form).toEqual({
      capitalization: 'capital',
      stripFinalPeriod: true,
      markSpacing: 'space',
    });
    expect(guardSettingsOf(demo('v0.5.0')).form).toEqual({
      capitalization: 'free',
      stripFinalPeriod: true,
      markSpacing: 'free',
    });
  });

  it('never tells the model her close-only words: code applies them', () => {
    expect(demo('v0.7.0').personaSheet).not.toContain('close_only_words');
  });
});

describe('her own accounts, to the guards only (Charles 27/11)', () => {
  const withAccounts = (own_accounts: unknown) => {
    const raw: unknown = parse(
      readFileSync(
        fileURLToPath(new URL('../../../../../../../personas/demo/v0.7.0.yaml', import.meta.url)),
        'utf8',
      ),
    );
    const stored = StoredPersonaSchema.parse(raw);
    if (!('agent' in stored)) throw new Error('the demo v0.7.0 is at format 2');
    return personaForModels(
      StoredPersonaSchema.parse({
        ...stored,
        agent: { ...stored.agent, rules: { ...stored.agent.rules, own_accounts } },
      }),
      'Demo',
      '2026-11-27',
    );
  };

  it('carries her typed handles to the guards, never into her sheet for the models (invented handles)', () => {
    const persona = withAccounts({ instagram: '@Exemple.Fictif', tiktok: null });
    expect(guardSettingsOf(persona).ownAccounts).toEqual({ instagram: 'exemple.fictif' });
    expect(persona.personaSheet).not.toContain('exemple.fictif');
    expect(persona.personaSheet).not.toContain('own_accounts');
  });

  it('gives none when none is typed', () => {
    expect(guardSettingsOf(withAccounts({ instagram: null })).ownAccounts).toBeUndefined();
    expect(guardSettingsOf(demo('v0.7.0')).ownAccounts).toBeUndefined();
  });
});
