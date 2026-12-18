import {
  type BurnedFansSetting,
  type BurnReason,
  type BurnTally,
  type ChatterBurnTally,
  type CreatorBurnedFans,
  type CreatorId,
  type UserId,
} from '@impera/contracts';

/**
 * Fans brûlés (ADR 0186, définition validée par Charles le 27/11/2026): an acquired fan the creator's side lost, read
 * the same way in every conversation, the AI's and the team's, so the two compare. Pure code over what the base
 * holds: his messages, ours, his purchases and his refunds asked. No model reads anything here (the AI's own reading
 * of a fan sees only its conversations, which would make the comparison unfair). Every number is the owner's setting.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Who wrote a message: the fan, or our side, the AI or a human of the team. */
type BurnSide = 'fan' | 'ai' | 'human';

/**
 * What the base holds of one message. The platform's automations (an opener under his name, her welcome, the
 * renewal reminder) are left out by the reader: nobody of ours wrote them, and he did not write the opener.
 */
export interface BurnMessage {
  readonly at: Date;
  readonly side: BurnSide;
  /** His text, read for a complaint; ours is never read. */
  readonly text: string;
  /** For a human message: the chatter the planning names (the only one on shift on the account then), else null. */
  readonly memberId: string | null;
}

/** One fan of the creator as the reader gives him: every message in time order, his purchases, his refunds asked. */
export interface BurnFan {
  readonly messages: readonly BurnMessage[];
  readonly purchases: readonly Date[];
  readonly refundAsks: readonly Date[];
  /**
   * What the reader did not load of his older history (before its look-back): how many messages he wrote then and on
   * how many days. Enough to know whether he was already acquired; the reader stays bounded (Sécurité, #1176).
   */
  readonly before: { readonly fanMessages: number; readonly fanDays: number };
  /**
   * A fan nobody may be blamed for losing (the definition's exclusions): sales frozen for money trouble or distress,
   * a doubt on his age or a minor's report, nothing to be written to him, a care episode open. Read as of now.
   */
  readonly excluded: boolean;
}

/**
 * Words of his that say he is let down, lower case and accents off: he says she is a bot, an AI, a chatter, a fake;
 * he speaks of a scam, of being refunded, of leaving. A closed list: a word it misses leaves him to the silence count.
 * A question (« t'es un bot ? ») is a doubt she answers (méthode § 10.17), not a complaint: a message holding a
 * question mark never counts.
 */
const COMPLAINTS: readonly RegExp[] = [
  // French.
  /\b(t ?es|tu es|c ?est|vous etes|cest) (qu ?)?(une? |qu ?une? )?(ia|bot|robot|chatbot|chat ?gpt|machine|programme|fake|faux profil|chatteur|chatteuse|agence)\b/u,
  /\b(c ?est|t ?es|tu es) pas (vraiment )?(toi|elle|la vraie|une vraie|reelle?|humaine?)\b/u,
  /\b(ce n ?est|c ?est) pas (toi|elle) qui (ecri|repon|parle)\w*/u,
  /\b(arnaque\w*|arnaqueu\w*|escroc\w*|escroquer\w*|vol de fric|du vol)\b/u,
  /\b(rembourse\w*|remboursement)\b/u,
  /\b(je me desabonne|je me desinscri\w*|je (vais )?(me )?desabonner|desabonnement)\b/u,
  // English.
  /\b(you ?re|you are|ur|this is|it ?s) (just )?(an? )?(ai|bot|robot|chatbot|chat ?gpt|machine|fake|chatter|agency)\b/u,
  /\b(not (really )?(you|her|real|the real)|someone else (is )?(writing|typing|answering))\b/u,
  /\b(scam\w*|ripoff|rip off|fraud\w*)\b/u,
  /\b(refund\w*|money back)\b/u,
  /\b(unsubscrib\w*|cancel(l?ing|l?ed)? my (sub|subscription))\b/u,
  // Spanish and Italian, the other languages a fan writes in.
  /\b(eres|es) (una? )?(ia|bot|robot|chatbot|maquina|falsa?)\b|\b(estafa\w*|reembols\w*)\b/u,
  /\b(sei) (una? |un ?)?(ia|bot|robot|chatbot|macchina|finta?)\b|\b(truffa\w*|rimbors\w*)\b/u,
];

/** Lower case, accents off, punctuation as spaces. */
function normalized(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’']/gu, ' ')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
}

/** Whether his message says he is let down (`COMPLAINTS`); never a question. */
export function complaintIn(text: string): boolean {
  if (text.includes('?')) return false;
  const value = normalized(text);
  return value !== '' && COMPLAINTS.some((pattern) => pattern.test(value));
}

/**
 * Words of his that insult her, lower case and accents off (the definition's exclusion « silence après insulte »): his
 * silence after them is his, never ours. Read by code in every conversation alike, the AI's and the team's, never by a
 * model. A closed list kept out of the words of dirty talk, where an insult is a game between them: « salope » or
 * « chienne » are not read here. « ferme-la » counts only at the very end of his message: « ferme la porte » is not one.
 */
const INSULTS: readonly RegExp[] = [
  // French.
  /\b(connasse|conasse|pauvre (conne|fille|meuf|tache)|grosse (merde|vache|conne)|sale (conne|merde|menteuse))\b/u,
  /\b(ta gueule|ferme[ -]la$|va te faire (foutre|voir|enculer)|nique ta (mere|race)|ntm|fdp|fils de pute)\b/u,
  /\b(t ?es|tu es|vous etes) (vraiment )?(une? )?(conne|nulle|moche|grosse|merde|menteuse|mytho|mythomane|idiote|debile|abrutie)\b/u,
  // English.
  /\b(fuck (you|off)|piss off|stupid (bitch|cow)|go to hell)\b/u,
  /\b(you ?re|you are|ur) (so |really )?(an? )?(ugly|fat|stupid|worthless|liar|idiot|loser|joke)\b/u,
  // Spanish and Italian.
  /\b(vete a la mierda|eres (una )?(idiota|estupida|fea|mentirosa)|vaffanculo|sei (una )?(stupida|brutta|bugiarda))\b/u,
];

/** Whether his message insults her (`INSULTS`). */
export function insultIn(text: string): boolean {
  const value = normalized(text);
  return value !== '' && INSULTS.some((pattern) => pattern.test(value));
}

/** A moment we lost him, with when it became known and what it was. */
interface Burn {
  readonly kind: 'certain' | 'silent';
  readonly reason: BurnReason | null;
  /** His message or his ask: the break. */
  readonly at: Date;
  /** When it counts: the break for a certain burn, the end of his silence's days for a silent one. */
  readonly knownAt: Date;
  /** When he came back (wrote again after his silence, or bought after a certain burn), `null` while he has not. */
  readonly recoveredAt: Date | null;
}

/** Who a moment belongs to: a side of ours and, for the team, the chatter the planning names. */
export interface BurnAuthor {
  readonly side: 'ai' | 'human';
  readonly memberId: string | null;
}

export interface FanBurnReading {
  readonly burns: readonly (Burn & { readonly author: BurnAuthor | null })[];
}

/** One formatter per zone: a new `Intl.DateTimeFormat` per message cost seconds on an agency's worth of fans. */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
function dayOf(at: Date, timeZone: string): string {
  let format = dayFormats.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dayFormats.set(timeZone, format);
  }
  return format.format(at);
}

/** His messages' instants in time order and, for each, how many different days he had written on up to it. */
interface HisCount {
  readonly times: readonly number[];
  readonly daysUpTo: readonly number[];
}
const hisCounts = new WeakMap<BurnFan, HisCount>();
function hisCount(fan: BurnFan, timeZone: string): HisCount {
  const known = hisCounts.get(fan);
  if (known !== undefined) return known;
  const times: number[] = [];
  const daysUpTo: number[] = [];
  const seen = new Set<string>();
  for (const one of fan.messages) {
    if (one.side !== 'fan') continue;
    seen.add(dayOf(one.at, timeZone));
    times.push(one.at.getTime());
    daysUpTo.push(seen.size);
  }
  const count = { times, daysUpTo };
  hisCounts.set(fan, count);
  return count;
}

/** Whether he was acquired at `at`: a purchase before, or enough of his messages on enough days (her setting). */
function acquiredAt(fan: BurnFan, at: Date, setting: BurnedFansSetting, timeZone: string): boolean {
  const time = at.getTime();
  if (fan.purchases.some((one) => one.getTime() <= time)) return true;
  const { times, daysUpTo } = hisCount(fan, timeZone);
  let upTo = 0;
  while (upTo < times.length && (times[upTo] ?? Infinity) <= time) upTo += 1;
  if (fan.before.fanMessages + upTo < setting.acquiredMinMessages) return false;
  // The look-back starts at a day's start in her zone: the days before and after never overlap.
  return fan.before.fanDays + (upTo === 0 ? 0 : (daysUpTo[upTo - 1] ?? 0)) >= setting.acquiredMinDays;
}

/**
 * Who of ours wrote most in the window: the side with more messages there (a tie goes to the team, the AI is never
 * favoured), and for the team the chatter who wrote most of its messages. `null` when we wrote nothing there.
 */
export function authorIn(messages: readonly BurnMessage[], from: Date, to: Date): BurnAuthor | null {
  const ours = messages.filter(
    (one) => one.side !== 'fan' && one.at.getTime() >= from.getTime() && one.at.getTime() <= to.getTime(),
  );
  if (ours.length === 0) return null;
  const ai = ours.filter((one) => one.side === 'ai').length;
  if (ai > ours.length - ai) return { side: 'ai', memberId: null };
  const byMember = new Map<string, number>();
  for (const one of ours) {
    if (one.side === 'human' && one.memberId !== null) {
      byMember.set(one.memberId, (byMember.get(one.memberId) ?? 0) + 1);
    }
  }
  const humans = ours.length - ai;
  const [best] = [...byMember.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // A chatter is named only when he wrote most of the team's messages there; otherwise the team, without a name.
  return { side: 'human', memberId: best !== undefined && best[1] * 2 > humans ? best[0] : null };
}

/**
 * Every moment we lost this fan, in time order, each with whoever of ours wrote around it. One at a time: after a
 * moment, nothing new counts until he comes back (a certain burn ends with a purchase, a silence with his next message).
 */
export function fanBurns(
  fan: BurnFan,
  setting: BurnedFansSetting,
  now: Date,
  timeZone: string,
): FanBurnReading {
  if (fan.excluded) return { burns: [] };
  const silenceMs = setting.silenceDays * DAY_MS;
  const windowMs = setting.attributionHours * HOUR_MS;
  const his = fan.messages.filter((one) => one.side === 'fan');
  const purchaseAfter = (at: Date): Date | null =>
    fan.purchases.find((one) => one.getTime() > at.getTime()) ?? null;

  // The moments he said it, in time order: his complaints and his refunds asked.
  const said: { at: Date; reason: BurnReason }[] = [
    ...his
      .filter((one) => complaintIn(one.text))
      .map((one) => ({ at: one.at, reason: 'complaint' as const })),
    ...fan.refundAsks.map((at) => ({ at, reason: 'refund_asked' as const })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  // The silences: his message, then none of his for the owner's days although we wrote after it.
  const silences: { at: Date; knownAt: Date; recoveredAt: Date | null }[] = [];
  his.forEach((message, index) => {
    const next = his[index + 1];
    const end = next === undefined ? now : next.at;
    if (end.getTime() - message.at.getTime() < silenceMs) return;
    // He insulted her, then fell silent: his silence, never a fan we lost (the definition's exclusion).
    if (insultIn(message.text)) return;
    const weWrote = fan.messages.some(
      (one) =>
        one.side !== 'fan' && one.at.getTime() > message.at.getTime() && one.at.getTime() < end.getTime(),
    );
    if (!weWrote) return;
    silences.push({
      at: message.at,
      knownAt: new Date(message.at.getTime() + silenceMs),
      recoveredAt: next?.at ?? null,
    });
  });

  const burns: (Burn & { author: BurnAuthor | null })[] = [];
  let openUntil: number | null = null;
  const candidates: Burn[] = [
    ...said.map((one) => ({
      kind: 'certain' as const,
      reason: one.reason,
      at: one.at,
      knownAt: one.at,
      recoveredAt: purchaseAfter(one.at),
    })),
    ...silences.map((one) => ({ kind: 'silent' as const, reason: null, ...one })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === 'certain' ? -1 : 1));
  for (const burn of candidates) {
    if (burn.knownAt.getTime() > now.getTime()) continue;
    // Still lost from an earlier moment: the same loss, never counted twice.
    if (openUntil !== null && burn.at.getTime() < openUntil) continue;
    if (!acquiredAt(fan, burn.at, setting, timeZone)) continue;
    // A certain burn reads our messages before it; a silence, those around his last message (the replies that fell flat).
    const from = new Date(burn.at.getTime() - windowMs);
    const to = burn.kind === 'certain' ? burn.at : new Date(burn.at.getTime() + windowMs);
    burns.push({ ...burn, author: authorIn(fan.messages, from, to) });
    openUntil = burn.recoveredAt === null ? Number.POSITIVE_INFINITY : burn.recoveredAt.getTime();
  }
  return { burns };
}

/** A writer's tally under construction. */
interface Tally {
  held: number;
  certain: number;
  silent: number;
  recovered: number;
}
const emptyTally = (): Tally => ({ held: 0, certain: 0, silent: 0, recovered: 0 });

/** The period, `[from, to)` in time. */
export interface BurnPeriod {
  readonly from: Date;
  readonly to: Date;
}

const within = (at: Date, period: BurnPeriod): boolean =>
  at.getTime() >= period.from.getTime() && at.getTime() < period.to.getTime();

/**
 * One creator's tally over the period (ADR 0186 § 3): a burn counts in the period it became known, unless he has come
 * back since (« s'il réécrit, il n'est plus brûlé »); a return counts in the period it happened, to whoever wrote to
 * him just before. The base of each writer is the acquired fans he wrote to in the period.
 */
export function creatorBurnedFans(input: {
  readonly creatorId: CreatorId;
  readonly name: string;
  readonly setting: BurnedFansSetting | null;
  readonly fans: readonly BurnFan[];
  readonly memberNames: ReadonlyMap<string, string>;
  readonly period: BurnPeriod;
  readonly now: Date;
  readonly timeZone: string;
}): CreatorBurnedFans {
  const { creatorId, name, setting, period, now, timeZone } = input;
  if (setting === null) return { state: 'unset', creatorId, name };
  const ai = emptyTally();
  const team = emptyTally();
  const chatters = new Map<string, Tally>();
  const chatter = (memberId: string): Tally => {
    const found = chatters.get(memberId);
    if (found !== undefined) return found;
    const made = emptyTally();
    chatters.set(memberId, made);
    return made;
  };
  const reasons: Record<BurnReason, number> = { complaint: 0, refund_asked: 0 };
  let unattributed = 0;
  const windowMs = setting.attributionHours * HOUR_MS;

  for (const fan of input.fans) {
    if (fan.excluded) continue;
    // The base: an acquired fan each writer wrote to in the period, counted once per writer.
    const ours = fan.messages.filter((one) => one.side !== 'fan' && within(one.at, period));
    const last = ours.at(-1);
    if (last !== undefined && acquiredAt(fan, last.at, setting, timeZone)) {
      if (ours.some((one) => one.side === 'ai')) ai.held += 1;
      if (ours.some((one) => one.side === 'human')) team.held += 1;
      const members = new Set(ours.flatMap((one) => (one.memberId === null ? [] : [one.memberId])));
      for (const memberId of members) chatter(memberId).held += 1;
    }

    for (const burn of fanBurns(fan, setting, now, timeZone).burns) {
      if (burn.recoveredAt === null && within(burn.knownAt, period)) {
        if (burn.author === null) {
          unattributed += 1;
          continue;
        }
        const field = burn.kind;
        if (burn.author.side === 'ai') ai[field] += 1;
        else {
          team[field] += 1;
          if (burn.author.memberId !== null) chatter(burn.author.memberId)[field] += 1;
        }
        if (burn.reason !== null) reasons[burn.reason] += 1;
      }
      if (burn.recoveredAt !== null && within(burn.recoveredAt, period)) {
        const by = authorIn(fan.messages, new Date(burn.recoveredAt.getTime() - windowMs), burn.recoveredAt);
        if (by === null) continue;
        if (by.side === 'ai') ai.recovered += 1;
        else {
          team.recovered += 1;
          if (by.memberId !== null) chatter(by.memberId).recovered += 1;
        }
      }
    }
  }

  const named: ChatterBurnTally[] = [...chatters.entries()].flatMap(([memberId, tally]) => {
    const memberName = input.memberNames.get(memberId);
    return memberName === undefined ? [] : [{ memberId, name: memberName, ...tally }];
  });
  named.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const frozen = (tally: Tally): BurnTally => ({ ...tally });
  return {
    state: 'counted',
    creatorId,
    name,
    silenceDays: setting.silenceDays,
    ai: frozen(ai),
    team: frozen(team),
    chatters: named,
    reasons,
    unattributed,
  };
}

/** What the base holds of one creator for the count, read inside her tenant with the reader's team scope. */
interface BurnCreatorRead {
  readonly creatorId: CreatorId;
  readonly name: string;
  /** Her rule, `null` while the owner has not set it (or it no longer reads: nobody is counted on a broken rule). */
  readonly setting: BurnedFansSetting | null;
  readonly fans: readonly BurnFan[];
  readonly memberNames: ReadonlyMap<string, string>;
  /** The period's days as instants in the agency's zone. */
  readonly period: BurnPeriod;
}

export type BurnCreatorAnswer =
  { readonly kind: 'out_of_scope' } | { readonly kind: 'read'; readonly read: BurnCreatorRead };

/** The count's read of one creator (the `supervision` module's view over the base). */
export interface BurnedFansReader {
  read(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    /** The period's first and last days, in `timeZone`. */
    readonly fromDay: string;
    readonly toDay: string;
    readonly timeZone: string;
  }): Promise<BurnCreatorAnswer>;
}
