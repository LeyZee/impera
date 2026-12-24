import {
  GuardCodeSchema,
  HandoffCauseSchema,
  LyahCutKindSchema,
  type LyahCut,
  type LyahCutCount,
  type LyahCutKind,
} from '@impera/contracts';

import { CAUSE_LABELS } from '@/agent/causes';
import { GUARD_LABELS } from '@/agent/guards';

/** What the code did, in the trade's words (ADR 0193 § 2). */
export const CUT_KIND_LABELS: Readonly<Record<LyahCutKind, string>> = {
  handoff: 'Passée à un humain',
  care: 'Mode soin ouvert',
  flag: 'Limite posée',
  retry: 'Réponse réécrite',
};

/** The signs of the safety net and the limits a cut may carry as codes, in words. */
const SIGN_LABELS: Readonly<Record<string, string>> = {
  safety_net: 'filet de sécurité',
  minor_suspected: 'doute d’âge',
  minor_hint: 'signe faible d’âge',
  minor_fantasy: 'fantasme sur des mineurs',
  his_child_role: 'rôle de son enfant',
  self_harm: 'détresse',
  said_minor: 'il a dit être mineur',
  card_age: 'âge de sa fiche',
  salesFrozen: 'ventes gelées',
  noExplicit: 'rien d’explicite',
  doNotContact: 'ne plus lui écrire',
  fragile: 'fan fragile',
  spendingLimitMinor: 'plafond de dépense',
  ageConfirmedAt: 'âge confirmé',
};

const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/**
 * One machine code of a cut in words: a handoff's cause, a guard, a sign or a limit. A code none of the lists knows is
 * said as it is: never hidden, so a new one is seen.
 */
export function cutCodeLabel(code: string): string {
  // A cut may carry its own kind among its codes (« handoff »): said as the kind, never as the machine word (audit UI 21/12).
  const kind = LyahCutKindSchema.safeParse(code);
  if (kind.success) return CUT_KIND_LABELS[kind.data];
  const cause = HandoffCauseSchema.safeParse(code);
  if (cause.success) return CAUSE_LABELS[cause.data];
  const guard = GuardCodeSchema.safeParse(code);
  if (guard.success) return capital(GUARD_LABELS[guard.data]);
  const sign = SIGN_LABELS[code];
  return sign === undefined ? code : capital(sign);
}

/** A cut's codes in words, without the repeats two lists may share. */
export function cutCodesText(cut: Pick<LyahCut, 'codes'>): string {
  return [...new Set(cut.codes.map(cutCodeLabel))].join(' · ');
}

/** The cuts of one creator, the most recent first as the server lists them. */
export function cutsOf(cuts: readonly LyahCut[], creatorId: string): LyahCut[] {
  return cuts.filter((cut) => cut.creatorId === creatorId);
}

/** Her cuts by cause, the commonest first: the first of a cut's codes names it, or what the code did when it has none. */
export function cutGroups(
  cuts: readonly LyahCut[],
): readonly { readonly label: string; readonly cuts: readonly LyahCut[] }[] {
  const groups = new Map<string, LyahCut[]>();
  for (const cut of cuts) {
    const [code] = cut.codes;
    const label = code === undefined ? CUT_KIND_LABELS[cut.kind] : cutCodeLabel(code);
    groups.set(label, [...(groups.get(label) ?? []), cut]);
  }
  return [...groups]
    .map(([label, of]) => ({ label, cuts: of }))
    .sort((one, other) => other.cuts.length - one.cuts.length || one.label.localeCompare(other.label, 'fr'));
}

/** What À relire lists, whatever the period read on Aperçu. */
const JUDGED_OVER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whom « Juger dans À relire » opens: the creator with the most cuts left to judge over the days À relire lists, the
 * first met on a tie; one whose cuts are all judged when none is left; `null` when nothing is listed there. Without
 * it the link opened on the first creator, who may have none (audit des dashboards, 21/12).
 */
export function creatorToJudge(
  cuts: readonly Pick<LyahCut, 'creatorId' | 'at' | 'verdict'>[],
  now: Date,
): LyahCut['creatorId'] | null {
  const listed = cuts.filter((cut) => now.getTime() - Date.parse(cut.at) < JUDGED_OVER_MS);
  const left = new Map<LyahCut['creatorId'], number>();
  for (const cut of listed)
    left.set(cut.creatorId, (left.get(cut.creatorId) ?? 0) + (cut.verdict === null ? 1 : 0));
  let most: { readonly id: LyahCut['creatorId']; readonly count: number } | null = null;
  for (const [id, count] of left) if (most === null || count > most.count) most = { id, count };
  return most?.id ?? null;
}

/** How many cuts À relire lists still wait for the owner's verdict. */
export function cutsLeft(cuts: readonly Pick<LyahCut, 'at' | 'verdict'>[], now: Date): number {
  return cuts.filter((cut) => cut.verdict === null && now.getTime() - Date.parse(cut.at) < JUDGED_OVER_MS)
    .length;
}

/**
 * The counts by guard for Lyah › Aperçu: the codes most cut first, the dumb share said where the owner judged some.
 * One code, one line, whatever its kind: a guard reads the same whether it handed over or wrote again. A cut's own kind
 * listed among its codes (« Passée à un humain ») is no cause: it is said only when no cause of that kind is known.
 */
export interface CutCodeLine {
  readonly code: string;
  readonly label: string;
  readonly cuts: number;
  readonly dumb: number;
  readonly right: number;
}

export function cutCodeLines(byCode: readonly LyahCutCount[], max = 8): CutCodeLine[] {
  const merged = new Map<string, CutCodeLine>();
  const caused = new Set(byCode.filter((one) => one.code !== one.kind).map((one) => one.kind));
  for (const one of byCode) {
    if (one.code === one.kind && caused.has(one.kind)) continue;
    const label = cutCodeLabel(one.code);
    const known = merged.get(label);
    merged.set(label, {
      code: known?.code ?? one.code,
      label,
      cuts: (known?.cuts ?? 0) + one.cuts,
      dumb: (known?.dumb ?? 0) + one.dumb,
      right: (known?.right ?? 0) + one.right,
    });
  }
  return [...merged.values()]
    .sort((a, b) => b.cuts - a.cuts || b.dumb - a.dumb || a.label.localeCompare(b.label, 'fr'))
    .slice(0, max);
}

/** « 3 bêtes sur 5 jugées », or null while none of its cuts is judged. */
export function judgedText(line: Pick<CutCodeLine, 'dumb' | 'right'>): string | null {
  const judged = line.dumb + line.right;
  if (judged === 0) return null;
  return `${String(line.dumb)} bête${line.dumb > 1 ? 's' : ''} sur ${String(judged)} jugée${judged > 1 ? 's' : ''}`;
}
