import type {
  AgencySetupStep,
  AgentMode,
  CreatorSetupStep,
  InvoiceNotIssuedReason,
  MemberSetupStep,
  SetupNote,
  SetupState,
  TeamRole,
} from '@impera/contracts';

/*
 * « Mise en route » (pilotage plan W1): what is done is read from the base, never ticked by hand. Pure, so that the
 * rules of each step are tested here and the reader only gathers facts.
 */

/**
 * An account's invitation: `none` before any link, `pending` while a link is alive and unused, `expired` when none is
 * alive any more and no password was chosen, `used` once a password is chosen.
 */
export type Invitation = 'none' | 'pending' | 'expired' | 'used';

/** Waiting on him while his link is alive; to send again once it died unused. */
function invitationStep<K extends string>(key: K, invitation: Invitation) {
  if (invitation === 'used') return step(key, 'done');
  if (invitation === 'pending') return step(key, 'waiting');
  return step(key, 'todo', invitation === 'expired' ? { kind: 'invitation_expired' } : null);
}

/** What the base holds of a creator, read by the setup reader. */
export interface CreatorSetupFacts {
  /** Her platform accounts (Reveal and others). */
  readonly accounts: number;
  /** Of those, how many have pay rules (Réglages › Règles de paie). */
  readonly accountsWithPayRules: number;
  readonly hasActivePersona: boolean;
  /**
   * The agent's platform session on her Reveal accounts, the best of them: synced from the extension's popup by an
   * owner; without a live one the agent reads and writes nothing for her (audit des workflows du 06/12, A2).
   */
  readonly agentSession: 'valid' | 'warning' | 'expired' | 'none';
  /** Expired, the answers a person approves still leave with the sending key. */
  readonly keyAnswers: boolean;
  /** An alert of hers in force (Alertes) or keywords in her active persona: what hands a fan to a human. */
  readonly hasAlertKeywords: boolean;
  /** A folder or a media of her vault ticked into the CRM (ADR 0145 § 5). */
  readonly hasVaultImported: boolean;
  /** Her media in the CRM (not a fan's), and of those, how many have no validated description yet. */
  readonly media: { readonly total: number; readonly waiting: number };
  /** Her rhythm entered (audit du 03/12): without it her week and her day ask nothing of her. */
  readonly hasRhythm: boolean;
  /** The four numbers of « Fans brûlés » entered (ADR 0186): nothing is counted while they are not. */
  readonly hasBurnedFans: boolean;
  /**
   * Her scripts the agent may offer (ADR 0161): ours, recognised in Reveal and active there, that play by day and by
   * night (« jour et nuit » on both sides).
   */
  readonly scripts: { readonly day: number; readonly night: number; readonly total: number };
  /** Her rhythm's scripts in stock, the owner's number (rule 8 bis); `null` without a rhythm. */
  readonly scriptsWanted: number | null;
  /** Her grid of custom prices saved (ADR 0159 § C): the agent quotes nothing without it. */
  readonly hasCustomPrices: boolean;
  /** An agency percentage in force today or earlier. */
  readonly hasAgencyRate: boolean;
  /**
   * One of her Reveal accounts is linked to the sales feed: the agency's share is read there, the percentage is
   * optional (ADR 0054 § 7).
   */
  readonly hasLinkedReveal: boolean;
  /** Her own account. */
  readonly access: Invitation;
  /**
   * An owner has a device that accepted the notifications, so her urgent alerts ring someone at night (27/11/2026,
   * Telegram back to the channels only); `null` when this server sends no notification.
   */
  readonly nightAlertsReach: boolean | null;
  /** Her agent hours stored; `false` follows the defaults. */
  readonly hasOwnHours: boolean;
  /** A shift not cancelled on one of her accounts, ending in the last 14 days or later. */
  readonly hasShifts: boolean;
  readonly mode: AgentMode;
  /**
   * The latest reliability check of her accounts' platform: `clean` and run on days after her first account was
   * made; `none` without a check that covers her.
   */
  readonly check: 'clean' | 'not_clean' | 'none';
}

const step = <K extends string>(
  key: K,
  state: SetupState,
  note: SetupNote | null = null,
): { key: K; state: SetupState; note: SetupNote | null } => ({ key, state, note });

const doneIf = (done: boolean): SetupState => (done ? 'done' : 'todo');

export function creatorSetup(facts: CreatorSetupFacts): CreatorSetupStep[] {
  const { accounts, accountsWithPayRules } = facts;
  return [
    step('platform_account', doneIf(accounts > 0)),
    // A session that ends soon is still live: done, and said, so the owner syncs it before it stops.
    step(
      'agent_session',
      doneIf(facts.agentSession === 'valid' || facts.agentSession === 'warning'),
      facts.agentSession === 'warning' || facts.agentSession === 'expired'
        ? { kind: 'agent_session', session: facts.agentSession, keyAnswers: facts.keyAnswers }
        : null,
    ),
    step('persona', doneIf(facts.hasActivePersona)),
    step('alert_keywords', doneIf(facts.hasAlertKeywords)),
    step('vault', doneIf(facts.hasVaultImported)),
    // Every media of hers described and validated: the agent sends nothing it cannot describe.
    step(
      'media_described',
      doneIf(facts.media.total > 0 && facts.media.waiting === 0),
      facts.media.total > 0 ? { kind: 'media', ...facts.media } : null,
    ),
    // As many as her rhythm wants in stock, a « jour et nuit » one counted once (Charles, 10/12: polyvalent scripts,
    // enough to last); one at least without a rhythm. The number is the owner's, never the code's (rule 8 bis).
    step('scripts', doneIf(facts.scripts.total >= Math.max(1, facts.scriptsWanted ?? 1)), {
      kind: 'scripts',
      ...facts.scripts,
      wanted: facts.scriptsWanted,
    }),
    step('custom_prices', doneIf(facts.hasCustomPrices)),
    step('rhythm', doneIf(facts.hasRhythm)),
    // Done by a percentage, or by her share read at Reveal: the percentage is then optional (ADR 0054 § 7).
    step(
      'agency_rate',
      doneIf(facts.hasAgencyRate || facts.hasLinkedReveal),
      !facts.hasAgencyRate && facts.hasLinkedReveal ? { kind: 'share_read_on_platform' } : null,
    ),
    invitationStep('access', facts.access),
    // Every account: one without rules gets its end-of-shift reports refused.
    step(
      'pay_rules',
      doneIf(accounts > 0 && accountsWithPayRules >= accounts),
      accounts > 1
        ? { kind: 'accounts', done: Math.min(accountsWithPayRules, accounts), total: accounts }
        : null,
    ),
    step('burned_fans', doneIf(facts.hasBurnedFans)),
    step(
      'night_alerts',
      doneIf(facts.nightAlertsReach === true),
      facts.nightAlertsReach === null ? { kind: 'push_off' } : null,
    ),
    // Honest (audit des workflows du 06/12): left on the defaults, nobody chose them for her; saving them, even the
    // same, ticks it.
    step('agent_hours', doneIf(facts.hasOwnHours), facts.hasOwnHours ? null : { kind: 'default_hours' }),
    step('shifts', doneIf(facts.hasShifts)),
    // Stopped is a state to put right before she runs; Copilote and Automatique are both set up.
    step('agent_mode', doneIf(facts.mode !== 'stop'), { kind: 'agent_mode', mode: facts.mode }),
    step(
      'reliability_check',
      doneIf(facts.check === 'clean'),
      facts.check === 'not_clean' ? { kind: 'check_not_clean' } : null,
    ),
  ];
}

/** What the base holds of the agency itself (audit des workflows du 06/12, A1). */
export interface AgencySetupFacts {
  /** A key of the AI provider the agent speaks with, checked and working. */
  readonly aiKey: boolean;
  /** The platform's CRM key connected (Réglages › Plateformes). */
  readonly platformKey: boolean;
  /** The platform's sales webhook registered. */
  readonly salesWebhook: boolean;
  /** Creators not archived. */
  readonly creators: number;
  /** Chatter accounts of the platform's team read (Équipe › Reveal). */
  readonly platformTeam: number;
  /** A starting structure of scripts marked by the owner, not archived (ADR 0064 § 4). */
  readonly starterStructure: boolean;
  /** Every owner has a second factor. */
  readonly ownersSecondFactor: boolean;
  /** An owner's device accepted the notifications; `null` when this server sends none. */
  readonly ownerDevice: boolean | null;
  /** Owners of the agency. */
  readonly owners: number;
}

/** What stops everything while it is left: no message, no sale, nobody to pay (Design, #1213). */
const AGENCY_BLOCKING: ReadonlySet<AgencySetupStep['key']> = new Set([
  'ai_key',
  'platform_key',
  'creators',
  'platform_team',
]);

export function agencySetup(facts: AgencySetupFacts): AgencySetupStep[] {
  return [
    step('ai_key', doneIf(facts.aiKey)),
    step('platform_key', doneIf(facts.platformKey)),
    step('sales_webhook', doneIf(facts.salesWebhook)),
    step('creators', doneIf(facts.creators > 0)),
    step('platform_team', doneIf(facts.platformTeam > 0)),
    step('starter_structure', doneIf(facts.starterStructure)),
    step('owner_second_factor', doneIf(facts.ownersSecondFactor)),
    step(
      'owner_device',
      doneIf(facts.ownerDevice === true),
      facts.ownerDevice === null ? { kind: 'push_off' } : null,
    ),
    // A second owner: the agency is never locked out when one phone is lost.
    step('second_owner', doneIf(facts.owners > 1)),
  ].map((one) => ({ ...one, blocking: AGENCY_BLOCKING.has(one.key) }));
}

/** What the base holds of a team member. */
export interface MemberSetupFacts {
  readonly teamRole: TeamRole;
  readonly invitation: Invitation;
  /** An authenticator code confirmed or a passkey. */
  readonly secondFactor: boolean;
  /** An extension link not revoked. */
  readonly extensionLinked: boolean;
  /** One platform chatter account linked to him (Équipe › Reveal). */
  readonly platformAccountLinked: boolean;
  /** Creators on his list, archived ones left out. */
  readonly creators: number;
  /** A shift not cancelled, past or planned, on a creator not archived. */
  readonly hasShift: boolean;
  /** A chatter, or a manager with a rate or a share of the team's net in force: his pay is invoiced. */
  readonly paid: boolean;
  /** What stops his first invoice or transfer today, every gap at once, none when both could go (`invoiceGaps`). */
  readonly billing: readonly Exclude<InvoiceNotIssuedReason, 'no_invoice_to_credit'>[];
}

export function memberSetup(facts: MemberSetupFacts): MemberSetupStep[] {
  const steps: MemberSetupStep[] = [
    invitationStep('invitation', facts.invitation),
    step('second_factor', doneIf(facts.secondFactor)),
  ];
  if (facts.teamRole === 'chatter') {
    steps.push(step('extension', doneIf(facts.extensionLinked)));
    steps.push(step('platform_account', doneIf(facts.platformAccountLinked)));
  }
  steps.push(step('creators', doneIf(facts.creators > 0)));
  if (facts.teamRole === 'chatter') steps.push(step('first_shift', doneIf(facts.hasShift)));
  // Learnt on the 16th when paying otherwise: what stops his first invoice, and so who has to act.
  if (facts.paid) {
    const [first] = facts.billing;
    steps.push(
      step(
        'billing',
        doneIf(first === undefined),
        first === undefined ? null : { kind: 'billing', reason: first, reasons: [...facts.billing] },
      ),
    );
  }
  return steps;
}

/**
 * What a reader of the team sees (Charles's « ok manager mise en route », 12/11): the owner, everyone; an active
 * manager, the chatters alone and without « Facturation » (the files and the invoices are the owner's).
 */
export function memberSetupSeenBy<
  T extends { readonly teamRole: TeamRole; readonly steps: MemberSetupStep[] },
>(reader: 'owner' | 'manager', members: readonly T[]): T[] {
  if (reader === 'owner') return [...members];
  return members
    .filter((member) => member.teamRole === 'chatter')
    .map((member) => ({ ...member, steps: member.steps.filter((one) => one.key !== 'billing') }));
}
