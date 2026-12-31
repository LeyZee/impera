import { isSetupComplete } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  agencySetup,
  creatorSetup,
  memberSetup,
  memberSetupSeenBy,
  type AgencySetupFacts,
  type CreatorSetupFacts,
  type MemberSetupFacts,
} from '../setup';

const ready: CreatorSetupFacts = {
  accounts: 1,
  accountsWithPayRules: 1,
  hasActivePersona: true,
  agentSession: 'valid',
  keyAnswers: false,
  hasAlertKeywords: true,
  hasVaultImported: true,
  media: { total: 4, waiting: 0 },
  hasRhythm: true,
  hasBurnedFans: true,
  scripts: { day: 1, night: 2, total: 2 },
  scriptsWanted: null,
  hasCustomPrices: true,
  hasAgencyRate: true,
  hasLinkedReveal: true,
  access: 'used',
  nightAlertsReach: true,
  hasOwnHours: true,
  hasShifts: true,
  mode: 'copilot',
  check: 'clean',
};

const stateOf = (steps: readonly { key: string; state: string }[], key: string): string | undefined =>
  steps.find((step) => step.key === key)?.state;

describe('creatorSetup', () => {
  it('lists the eighteen steps in order, all done for a creator set up', () => {
    const steps = creatorSetup(ready);
    expect(steps.map((step) => step.key)).toEqual([
      'platform_account',
      'agent_session',
      'persona',
      'alert_keywords',
      'vault',
      'media_described',
      'scripts',
      'custom_prices',
      'rhythm',
      'agency_rate',
      'access',
      'pay_rules',
      'burned_fans',
      'night_alerts',
      'agent_hours',
      'shifts',
      'agent_mode',
      'reliability_check',
    ]);
    expect(isSetupComplete(steps)).toBe(true);
  });

  it('wants as many scripts as her rhythm keeps in stock, a polyvalent one counted once, and her grid', () => {
    const scripts = (total: number, wanted: number | null) =>
      creatorSetup({ ...ready, scripts: { day: total, night: 0, total }, scriptsWanted: wanted }).find(
        (step) => step.key === 'scripts',
      );
    expect(scripts(2, 3)).toEqual({
      key: 'scripts',
      state: 'todo',
      note: { kind: 'scripts', day: 2, night: 0, total: 2, wanted: 3 },
    });
    expect(scripts(3, 3)?.state).toBe('done');
    // Without a rhythm, or one that keeps none, one script is enough.
    expect(scripts(1, null)?.state).toBe('done');
    expect(scripts(0, null)?.state).toBe('todo');
    expect(scripts(1, 0)?.state).toBe('done');
    expect(stateOf(creatorSetup({ ...ready, hasCustomPrices: false }), 'custom_prices')).toBe('todo');
  });

  it('leaves a creator made by hand, with nothing yet, with every step but her mode to do', () => {
    const steps = creatorSetup({
      accounts: 0,
      accountsWithPayRules: 0,
      hasActivePersona: false,
      agentSession: 'none',
      keyAnswers: false,
      hasAlertKeywords: false,
      hasVaultImported: false,
      media: { total: 0, waiting: 0 },
      hasRhythm: false,
      hasBurnedFans: false,
      scripts: { day: 0, night: 0, total: 0 },
      scriptsWanted: null,
      hasCustomPrices: false,
      hasAgencyRate: false,
      hasLinkedReveal: false,
      access: 'none',
      nightAlertsReach: false,
      hasOwnHours: false,
      hasShifts: false,
      mode: 'copilot',
      check: 'none',
    });
    expect(steps.filter((step) => step.state === 'done').map((step) => step.key)).toEqual(['agent_mode']);
    expect(steps.find((step) => step.key === 'agent_hours')?.note).toEqual({ kind: 'default_hours' });
    expect(isSetupComplete(steps)).toBe(false);
  });

  it('ticks the agent session while it lives, says when it ends soon, and asks it again once expired', () => {
    const session = (agentSession: CreatorSetupFacts['agentSession']) =>
      creatorSetup({ ...ready, agentSession }).find((step) => step.key === 'agent_session');
    expect(session('valid')).toEqual({ key: 'agent_session', state: 'done', note: null });
    expect(session('warning')).toEqual({
      key: 'agent_session',
      state: 'done',
      note: { kind: 'agent_session', session: 'warning', keyAnswers: false },
    });
    expect(session('expired')).toEqual({
      key: 'agent_session',
      state: 'todo',
      note: { kind: 'agent_session', session: 'expired', keyAnswers: false },
    });
    expect(
      creatorSetup({ ...ready, agentSession: 'expired', keyAnswers: true }).find(
        (step) => step.key === 'agent_session',
      ),
    ).toMatchObject({ state: 'todo', note: { session: 'expired', keyAnswers: true } });
    expect(session('none')).toEqual({ key: 'agent_session', state: 'todo', note: null });
  });

  it('wants every media of hers described, and says how many wait', () => {
    const media = (total: number, waiting: number) =>
      creatorSetup({ ...ready, media: { total, waiting } }).find((step) => step.key === 'media_described');
    expect(media(0, 0)).toEqual({ key: 'media_described', state: 'todo', note: null });
    expect(media(5, 2)).toEqual({
      key: 'media_described',
      state: 'todo',
      note: { kind: 'media', total: 5, waiting: 2 },
    });
    expect(media(5, 0)?.state).toBe('done');
  });

  it('asks her rhythm, her alerts, her vault, her burned-fans numbers and hours chosen for her', () => {
    expect(stateOf(creatorSetup({ ...ready, hasRhythm: false }), 'rhythm')).toBe('todo');
    expect(stateOf(creatorSetup({ ...ready, hasAlertKeywords: false }), 'alert_keywords')).toBe('todo');
    expect(stateOf(creatorSetup({ ...ready, hasVaultImported: false }), 'vault')).toBe('todo');
    expect(stateOf(creatorSetup({ ...ready, hasBurnedFans: false }), 'burned_fans')).toBe('todo');
    expect(creatorSetup({ ...ready, hasOwnHours: false }).find((step) => step.key === 'agent_hours')).toEqual(
      {
        key: 'agent_hours',
        state: 'todo',
        note: { kind: 'default_hours' },
      },
    );
  });

  it('takes her share read at Reveal for the percentage, which is then optional (ADR 0054 § 7)', () => {
    const rate = (facts: Partial<CreatorSetupFacts>) =>
      creatorSetup({ ...ready, ...facts }).find((step) => step.key === 'agency_rate');
    expect(rate({ hasAgencyRate: false })).toEqual({
      key: 'agency_rate',
      state: 'done',
      note: { kind: 'share_read_on_platform' },
    });
    expect(rate({ hasLinkedReveal: false })).toEqual({ key: 'agency_rate', state: 'done', note: null });
    expect(rate({})).toEqual({ key: 'agency_rate', state: 'done', note: null });
    expect(rate({ hasAgencyRate: false, hasLinkedReveal: false })?.state).toBe('todo');
  });

  it('waits on her while her invitation is not opened, and asks a new link once it died unused', () => {
    expect(stateOf(creatorSetup({ ...ready, access: 'pending' }), 'access')).toBe('waiting');
    expect(creatorSetup({ ...ready, access: 'expired' }).find((step) => step.key === 'access')).toEqual({
      key: 'access',
      state: 'todo',
      note: { kind: 'invitation_expired' },
    });
  });

  it('asks pay rules on every account and counts them when she has several', () => {
    const steps = creatorSetup({ ...ready, accounts: 2, accountsWithPayRules: 1 });
    const rules = steps.find((step) => step.key === 'pay_rules');
    expect(rules?.state).toBe('todo');
    expect(rules?.note).toEqual({ kind: 'accounts', done: 1, total: 2 });
    expect(stateOf(creatorSetup({ ...ready, accounts: 2, accountsWithPayRules: 2 }), 'pay_rules')).toBe(
      'done',
    );
  });

  it('says the notifications are off rather than ticking the night alerts', () => {
    const night = creatorSetup({ ...ready, nightAlertsReach: null }).find(
      (step) => step.key === 'night_alerts',
    );
    expect(night).toEqual({ key: 'night_alerts', state: 'todo', note: { kind: 'push_off' } });
    expect(stateOf(creatorSetup({ ...ready, nightAlertsReach: false }), 'night_alerts')).toBe('todo');
  });

  it('leaves a stopped agent to put right, and gives the mode in force', () => {
    const mode = creatorSetup({ ...ready, mode: 'stop' }).find((step) => step.key === 'agent_mode');
    expect(mode).toEqual({ key: 'agent_mode', state: 'todo', note: { kind: 'agent_mode', mode: 'stop' } });
    expect(stateOf(creatorSetup({ ...ready, mode: 'auto' }), 'agent_mode')).toBe('done');
  });

  it('says a latest reliability check that is not clean', () => {
    const check = creatorSetup({ ...ready, check: 'not_clean' }).find(
      (step) => step.key === 'reliability_check',
    );
    expect(check).toEqual({ key: 'reliability_check', state: 'todo', note: { kind: 'check_not_clean' } });
  });
});

const readyMember: MemberSetupFacts = {
  teamRole: 'chatter',
  invitation: 'used',
  secondFactor: true,
  extensionLinked: true,
  platformAccountLinked: true,
  creators: 1,
  hasShift: true,
  paid: true,
  billing: [],
};

describe('memberSetup', () => {
  const chatter: MemberSetupFacts = {
    teamRole: 'chatter',
    invitation: 'used',
    secondFactor: true,
    extensionLinked: true,
    platformAccountLinked: true,
    creators: 2,
    hasShift: true,
    paid: true,
    billing: [],
  };

  it('gives a chatter seven steps, his invoicing last', () => {
    const steps = memberSetup(chatter);
    expect(steps.map((step) => step.key)).toEqual([
      'invitation',
      'second_factor',
      'extension',
      'platform_account',
      'creators',
      'first_shift',
      'billing',
    ]);
    expect(isSetupComplete(steps)).toBe(true);
  });

  it('gives a manager no extension, platform account nor shift, and no invoicing while he is not paid', () => {
    expect(memberSetup({ ...chatter, teamRole: 'manager', paid: false }).map((step) => step.key)).toEqual([
      'invitation',
      'second_factor',
      'creators',
    ]);
    expect(memberSetup({ ...chatter, teamRole: 'manager' }).map((step) => step.key)).toContain('billing');
  });

  it('says what stops his first invoice, and every gap at once (recette PARC-01)', () => {
    const billing = memberSetup({ ...chatter, billing: ['no_mandate', 'prefix_missing'] }).find(
      (step) => step.key === 'billing',
    );
    expect(billing).toEqual({
      key: 'billing',
      state: 'todo',
      note: { kind: 'billing', reason: 'no_mandate', reasons: ['no_mandate', 'prefix_missing'] },
    });
  });

  it('asks a new link once his invitation died unused', () => {
    expect(memberSetup({ ...chatter, invitation: 'expired' })[0]).toEqual({
      key: 'invitation',
      state: 'todo',
      note: { kind: 'invitation_expired' },
    });
  });

  it('waits on a newcomer and leaves the rest to do', () => {
    const steps = memberSetup({
      teamRole: 'chatter',
      invitation: 'pending',
      secondFactor: false,
      extensionLinked: false,
      platformAccountLinked: false,
      creators: 0,
      hasShift: false,
      paid: true,
      billing: ['no_mandate'],
    });
    expect(steps.map((step) => step.state)).toEqual([
      'waiting',
      'todo',
      'todo',
      'todo',
      'todo',
      'todo',
      'todo',
    ]);
  });
});

describe('memberSetupSeenBy', () => {
  const team = [
    {
      memberId: 'a',
      teamRole: 'chatter' as const,
      steps: memberSetup({ ...readyMember, teamRole: 'chatter' }),
    },
    {
      memberId: 'b',
      teamRole: 'manager' as const,
      steps: memberSetup({ ...readyMember, teamRole: 'manager' }),
    },
  ];

  it('shows the owner everyone, invoicing included', () => {
    expect(memberSetupSeenBy('owner', team)).toEqual(team);
  });

  it('shows a manager the chatters alone, without their invoicing', () => {
    const seen = memberSetupSeenBy('manager', team);
    expect(seen.map((member) => member.memberId)).toEqual(['a']);
    expect(seen[0]?.steps.map((step) => step.key)).not.toContain('billing');
  });
});

describe('agencySetup', () => {
  const agency: AgencySetupFacts = {
    aiKey: true,
    platformKey: true,
    salesWebhook: true,
    creators: 1,
    platformTeam: 2,
    starterStructure: true,
    ownersSecondFactor: true,
    ownerDevice: true,
    owners: 2,
  };

  it('lists the agency steps in order, all done for an agency set up', () => {
    const steps = agencySetup(agency);
    expect(steps.map((step) => step.key)).toEqual([
      'ai_key',
      'platform_key',
      'sales_webhook',
      'creators',
      'platform_team',
      'starter_structure',
      'owner_second_factor',
      'owner_device',
      'second_owner',
    ]);
    expect(isSetupComplete(steps)).toBe(true);
  });

  it('leaves everything to do on a fresh install, and says the notifications are off', () => {
    const steps = agencySetup({
      aiKey: false,
      platformKey: false,
      salesWebhook: false,
      creators: 0,
      platformTeam: 0,
      starterStructure: false,
      ownersSecondFactor: false,
      ownerDevice: null,
      owners: 1,
    });
    expect(steps.every((step) => step.state === 'todo')).toBe(true);
    expect(steps.find((step) => step.key === 'owner_device')?.note).toEqual({ kind: 'push_off' });
    expect(steps.filter((step) => step.blocking).map((step) => step.key)).toEqual([
      'ai_key',
      'platform_key',
      'creators',
      'platform_team',
    ]);
  });
});
