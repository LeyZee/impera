import type { AgeAlert, AgeCase, FanFlags } from '@impera/contracts';

import { clockAt, dayOf, fullDay, longDay } from '@/scheduling/time';

/**
 * What a case asks of a person (ADR 0178): a strong suspicion to decide (red), a doubt to lift or turn into a report
 * (amber), a chatter's request for a lift to answer, or « Bloquer et signaler » decided and its steps still to tick.
 */
export type CaseStage = 'strong' | 'doubt' | 'request' | 'blocking' | 'reporting' | 'done';

export function stageOf(flags: FanFlags): CaseStage {
  const report = flags.minorReport;
  if (report !== undefined) {
    if (report.blockedAt === undefined) return 'blocking';
    return report.reportedAt === undefined ? 'reporting' : 'done';
  }
  if (flags.ageDisputed?.strong === true) return 'strong';
  return flags.ageLiftRequest === undefined ? 'doubt' : 'request';
}

/** Red for what Impera cut on its own and for a report under way; amber for a doubt (scene 10). */
export const isRed = (flags: FanFlags): boolean =>
  flags.minorReport !== undefined || flags.ageDisputed?.strong === true;

/** A weak signal only (ADR 0178 § 7): Lyah goes on neutral and the chatters go on writing, nobody is cut. */
export const isWeak = (flags: FanFlags): boolean =>
  flags.ageDisputed?.weak === true && flags.minorReport === undefined;

/** « jeudi 3 décembre, 21 h 12 »: an instant as the card reads it, in the reader's zone. */
export const whenOf = (instant: string, zone: string): string =>
  `${longDay(dayOf(instant, zone))}, ${clockAt(instant, zone)}`;

/** What Impera read, in shapes, never his words (scene 1): one line per reason. */
export const REASON_LINES: Readonly<Record<AgeAlert['reason'], string>> = {
  said_minor: 'A dit lui-même un âge sous 18 ans',
  age_sign: 'Un signe dans ses messages fait douter de son âge',
  card_age: 'Sa fiche sur la plateforme donne un âge sous 18 ans',
  minor_fantasy: 'A demandé un scénario où quelqu’un est présenté comme mineur',
  team: 'Signalé par l’équipe',
};

const SUPPORT_ZONE = 'Europe/Paris';

/** What the support reads about him, in shapes: never his words (ADR 0178 § 3). */
const SUPPORT_REASONS: Readonly<Record<AgeAlert['reason'], string>> = {
  said_minor: 'ce compte a écrit avoir moins de 18 ans',
  age_sign: 'ce compte a laissé dans ses messages des signes qu’il pourrait avoir moins de 18 ans',
  card_age: 'le profil de ce compte indique un âge de moins de 18 ans',
  minor_fantasy: 'ce compte a demandé un contenu présentant une personne mineure',
  team: 'des éléments de la conversation laissent penser que ce compte a moins de 18 ans',
};

const dateAt = (instant: string): string => fullDay(dayOf(instant, SUPPORT_ZONE));

/**
 * The message to Reveal's support, ready to copy (scenes 4 and 9): his pseudo, her account on the platform (never her
 * first name of the card), the date and the shape of what was read. A case read in an imported history gives both
 * dates; « le jour même » only when it is true. Written in Paris time, where the agency works.
 */
export function supportMessage(item: AgeCase, now: Date): string {
  const disputed = item.flags.ageDisputed;
  const alert = disputed?.alert;
  const reason = SUPPORT_REASONS[alert?.reason ?? 'team'];
  const spottedAt = disputed?.since ?? now.toISOString();
  const saidAt = alert?.at ?? spottedAt;
  const where = `dans la messagerie du compte « ${item.accountHandle} »`;
  const said =
    alert?.readLate === true
      ? `Le ${dateAt(saidAt)}, ${where}, ${reason}. Nous l’avons relevé le ${dateAt(spottedAt)} en relisant d’anciennes conversations.`
      : `Le ${dateAt(saidAt)} à ${clockAt(saidAt, SUPPORT_ZONE)}, ${where}, ${reason}.`;
  const blockedAt = item.flags.minorReport?.blockedAt ?? now.toISOString();
  const sameDay = dayOf(blockedAt, SUPPORT_ZONE) === dayOf(saidAt, SUPPORT_ZONE);
  return [
    'Bonjour,',
    '',
    `Nous vous signalons le compte « ${item.pseudo} ».`,
    said,
    '',
    `Nous l’avons bloqué ${sameDay ? 'le jour même' : `le ${dateAt(blockedAt)}`} et nous n’avons plus aucun échange avec lui. La conversation est conservée et nous la tenons à votre disposition.`,
    '',
    'Merci de traiter ce compte selon vos règles sur les mineurs.',
  ].join('\n');
}

/**
 * The address of the conversation in Suivi, opened on the message that raised it (scene 6): `null` when the alert
 * names no message (a doubt signalled by the team, an old dispute).
 */
export function conversationLink(
  item: AgeCase,
  creatorId: string,
): { conversation: string; creatrice: string; alerte?: string } | null {
  const alert = item.flags.ageDisputed?.alert;
  if (alert?.conversationId === undefined) return null;
  return {
    conversation: alert.conversationId,
    creatrice: creatorId,
    ...(alert.at !== undefined && { alerte: alert.at }),
  };
}
