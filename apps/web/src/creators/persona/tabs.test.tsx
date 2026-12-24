// @vitest-environment jsdom
import type { PersonaV2 } from '@impera/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import demoYaml from '../../../../../personas/demo/v0.3.0.yaml?raw';

import { scoped, validate } from './model';
import { ageLine } from './sheet';
import { parsePersonaYaml } from './source';
import {
  AgentBehaviorTab,
  AlertKeywordsBlock,
  FollowUpsTab,
  ObjectionRepliesTab,
  orNull,
  RulesTab,
  StrategiesTab,
} from './tabs';

afterEach(() => {
  cleanup();
});

describe('Comportement › her short silence (Charles 23/12/2026)', () => {
  it('is empty by default, and each number empties back to off', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['behavior']) => void>();
    render(<AgentBehaviorTab value={agent.behavior} onChange={onChange} issues={[]} />);
    const hours = screen.getByLabelText('Silence court');
    expect(hours).toHaveProperty('value', '');
    fireEvent.change(hours, { target: { value: '5' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ short_silence_hours: 5 });
    fireEvent.change(screen.getByLabelText('Au plus un silence court tous les'), { target: { value: '31' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ short_silence_gap_hours: 31 });
  });
});

describe('Stratégies › the desire thresholds (P3-12)', () => {
  it('says the band each threshold falls in, and empties to the default', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    const opening = screen.getByLabelText('Elle ne l’ouvre qu’à partir d’une note de désir de');
    expect(opening).toHaveProperty('value', '45');
    expect(screen.getByText('À partir de 45 : dès qu’il devient joueur.')).toBeDefined();
    expect(screen.getByText('À partir de 75 : dès qu’il devient chaud.')).toBeDefined();

    fireEvent.change(opening, { target: { value: '' } });
    const [emptied] = onChange.mock.lastCall ?? [];
    expect(emptied).toMatchObject({ sexualization: { initiate_after_hours: 36 } });
    expect(JSON.stringify(emptied)).not.toContain('min_desire_to_open');
  });

  it('sets her pause after his dodges, empty by default (switch spaced out, 04/12)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    const dodges = screen.getByLabelText('Elle fait une pause après');
    expect(dodges).toHaveProperty('value', '');
    fireEvent.change(dodges, { target: { value: '3' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ sexualization: { dodges_before_pause: 3 } });
    fireEvent.change(screen.getByLabelText('Elle retente après'), { target: { value: '4' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ sexualization: { pause_days_after_dodges: 4 } });
  });

  it('sets the step her prices rise lightly from, empty by default (Charles, 10/12)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    const step = screen.getByLabelText('Hausse légère des prix dès l’étape');
    expect(step).toHaveProperty('value', '');
    fireEvent.change(step, { target: { value: '5' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ script_launch: { light_rise_from_step: 5 } });
  });

  it('lets the agency enter her first sale and her active selling (ADR 0196)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    fireEvent.change(screen.getByLabelText('Première vente, après au moins'), { target: { value: '30' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ script_launch: { first_sale_after_hours: 30 } });
    fireEvent.change(screen.getByLabelText('Poids de ce qu’elle sait de lui'), { target: { value: '7' } });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ script_launch: { moment_weight_card: 7 } });
  });

  it('lets the agency turn on the bridge offered after a silent purchase (avenant du 24/12/2026)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    fireEvent.change(screen.getByLabelText('Il paie puis se tait : pont offert après'), {
      target: { value: '25' },
    });
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ script_launch: { silent_bridge_minutes: 25 } });
  });

  it('folds active selling while it is off and says when its settings are partly entered', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const { rerender } = render(<StrategiesTab value={agent.strategies} onChange={vi.fn()} issues={[]} />);
    expect(screen.getByText('éteinte')).toBeTruthy();
    expect(screen.queryByText(/la vente active reste éteinte/u)).toBeNull();
    const partial = {
      ...agent.strategies,
      script_launch: { ...agent.strategies.script_launch, moment_threshold: 40, moment_weight_card: 3 },
    };
    rerender(<StrategiesTab value={partial} onChange={vi.fn()} issues={[]} />);
    expect(screen.getByText('Il manque 4 réglages : la vente active reste éteinte.')).toBeTruthy();
    const whole = {
      ...partial,
      script_launch: {
        ...partial.script_launch,
        moment_weight_desire: 1,
        moment_weight_sexting: 1,
        moment_weight_availability: 1,
        moment_unknown_percent: 10,
      },
    };
    rerender(<StrategiesTab value={whole} onChange={vi.fn()} issues={[]} />);
    expect(screen.getByText('dès 40 sur 100')).toBeTruthy();
  });

  it('says in plain words when scripts go out under 70, without a warning (CREA-10)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const strategies = {
      ...agent.strategies,
      script_launch: { ...agent.strategies.script_launch, min_desire: 60 },
    };
    render(<StrategiesTab value={strategies} onChange={vi.fn()} issues={[]} />);
    const hint = screen.getByText('À partir de 60 : dès qu’il devient joueur.');
    expect(hint.textContent).not.toMatch(/bande/u);
    expect(hint.className).toBe('ps-hint');
  });
});

describe('Stratégies › the canvas lines (P5-01)', () => {
  it('adds a line last, keeping the order she chose', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['strategies']) => void>();
    render(<StrategiesTab value={agent.strategies} onChange={onChange} issues={[]} />);
    fireEvent.focus(screen.getByRole('combobox', { name: 'Infos à collecter' }));
    fireEvent.click(screen.getByRole('option', { name: /Envies/u }));
    const [changed] = onChange.mock.lastCall ?? [];
    expect(changed?.kyc.collect).toEqual([
      'first_name',
      'age',
      'location',
      'job',
      'situation',
      'hobbies',
      'desires',
    ]);
  });
});

/** The tab as the screen holds it: its own draft, validated on each change. */
function Strategies({ initial }: { initial: PersonaV2 }): JSX.Element {
  const [persona, setPersona] = useState(initial);
  return (
    <StrategiesTab
      value={persona.agent.strategies}
      onChange={(strategies) => {
        setPersona({ ...persona, agent: { ...persona.agent, strategies } });
      }}
      issues={scoped(validate(persona), 'agent')}
    />
  );
}

describe('recette 28/10', () => {
  it('keeps a block open once its error clears, so the next keys land in the field', async () => {
    render(<Strategies initial={await parsePersonaYaml(demoYaml)} />);
    const field = screen.getByLabelText('Au plus, en messages');
    const block = field.closest('details');
    if (block === null) throw new Error('the KYC block folds');
    expect(block.open).toBe(false);
    fireEvent.change(field, { target: { value: '' } });
    expect(block.open).toBe(true);
    fireEvent.change(field, { target: { value: '4' } });
    expect(block.open).toBe(true);
    fireEvent.change(field, { target: { value: '40' } });
    expect(screen.getByLabelText('Au plus, en messages')).toHaveProperty('value', '40');
  });

  it('never prints « NaN min » under an emptied duration', async () => {
    render(<Strategies initial={await parsePersonaYaml(demoYaml)} />);
    fireEvent.change(screen.getByLabelText('Au plus, en temps'), { target: { value: '' } });
    expect(screen.queryByText(/NaN/u)).toBeNull();
  });

  it('switching follow-ups off drops a custom text never written, which would block the save unseen', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['follow_ups']) => void>();
    const custom = { ...agent.follow_ups, enabled: true, type: 'custom' as const, text: '' };
    render(<FollowUpsTab value={custom} onChange={onChange} issues={[]} />);
    const [toggle] = screen.getAllByRole('switch');
    if (toggle === undefined) throw new Error('follow-ups have their switch');
    fireEvent.click(toggle);
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ enabled: false, type: 'soft', text: null });
  });

  it('refuses a follow-up delay that is not a whole number of hours', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    render(<FollowUpsTab value={agent.follow_ups} onChange={vi.fn()} issues={[]} />);
    const next = screen.getByLabelText('Nouvelle relance, en heures');
    fireEvent.change(next, { target: { value: '1.5' } });
    expect(screen.getByRole('button', { name: 'Ajouter' })).toHaveProperty('disabled', true);
    fireEvent.change(next, { target: { value: '2' } });
    expect(screen.getByRole('button', { name: 'Ajouter' })).toHaveProperty('disabled', false);
  });

  it('reads a field of spaces only as not given, and an age only for a birth already past', () => {
    expect(orNull('   ')).toBeNull();
    expect(orNull(' Lyon ')).toBe(' Lyon ');
    expect(ageLine('2000-10-28', '2026-10-28')).toBe('26 ans');
    expect(ageLine('2030-01-01', '2026-10-28')).toBeUndefined();
    expect(ageLine('', '2026-10-28')).toBeUndefined();
  });
});

describe('Mots-clés d’alerte and Règles strictes, their words (CREA-25, CREA-29)', () => {
  it('keeps only the alert keywords, the switches « Te prévenir quand » being read by no code (audit 10/12)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    render(<AlertKeywordsBlock value={agent.notifications} onChange={vi.fn()} issues={[]} />);
    expect(screen.queryByText('Te prévenir quand')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('asks for a dislike in her words, variants included', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    render(<RulesTab value={agent.rules} onChange={vi.fn()} issues={[]} />);
    expect(screen.getByPlaceholderText('Ajouter un dégoût')).toBeDefined();
    expect(screen.getByText('Variantes comprises.')).toBeDefined();
  });
});

describe('Règles strictes (ADR 0079 § 4)', () => {
  it('says only these lists are applied to the letter, and the free « Zones interdites » is read by the model', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    render(<RulesTab value={agent.rules} onChange={vi.fn()} issues={[]} />);
    expect(screen.getByText(/Seules ces listes sont appliquées à la lettre/u).textContent).toContain(
      '« Zones interdites » de sa fiche est lu par le modèle, sans garde',
    );
    expect(screen.getByLabelText('Émojis qu’elle n’utilise jamais')).toBeDefined();
  });

  it('types her own Instagram and TikTok, and empties one back to none (Charles 27/11)', async () => {
    const { agent } = await parsePersonaYaml(demoYaml);
    const onChange = vi.fn<(value: PersonaV2['agent']['rules']) => void>();
    render(<RulesTab value={agent.rules} onChange={onChange} issues={[]} />);
    fireEvent.change(screen.getByLabelText('Son Instagram'), { target: { value: '@exemple.fictif' } });
    expect(onChange.mock.lastCall?.[0].own_accounts).toEqual({ instagram: '@exemple.fictif' });
    fireEvent.change(screen.getByLabelText('Son TikTok'), { target: { value: '  ' } });
    expect(onChange.mock.lastCall?.[0].own_accounts).toEqual({ tiktok: null });
    expect(screen.getByText(/pour voir sa wishlist en story à la une, ou pour une cam/u)).toBeDefined();
  });
});

describe('Réponses aux objections de prix (ADR 0090 § B)', () => {
  it('adds a reply with an id of its own, edits it and removes it, kind by kind', () => {
    const onChange = vi.fn<(value: PersonaV2['agent']['objection_replies']) => void>();
    const bank = { too_expensive: [{ id: 'testaaaaaaaa', text: 'Réplique de test A' }] };
    render(<ObjectionRepliesTab value={bank} onChange={onChange} issues={[]} />);
    expect(screen.getByText('« C’est trop cher »')).toBeDefined();

    const [add] = screen.getAllByRole('button', { name: 'Ajouter une réplique' });
    if (add === undefined) throw new Error('each kind has its « Ajouter une réplique »');
    fireEvent.click(add);
    const [added] = onChange.mock.lastCall ?? [];
    expect(added?.too_expensive).toHaveLength(2);
    expect(added?.too_expensive?.[1]?.id).toMatch(/^[a-z0-9]{12}$/u);
    expect(added?.too_expensive?.[1]?.id).not.toBe('testaaaaaaaa');

    fireEvent.change(screen.getByLabelText('Réplique 1 à « C’est trop cher »'), {
      target: { value: 'Réplique de test B' },
    });
    expect(onChange.mock.lastCall?.[0].too_expensive).toEqual([
      { id: 'testaaaaaaaa', text: 'Réplique de test B' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(onChange.mock.lastCall?.[0].too_expensive).toEqual([]);
  });
});
