import type { HeldSale, SaleProof, SaleProofWriter } from '@impera/contracts';

import { decisionText, saleWhen, type SaleMember } from './held-sales';

import { amountText } from '@/reports/model';
import { clockAt, dayOf, longDay, monthDay } from '@/scheduling/time';

/**
 * « D'où vient cette vente » (ADR 0101 §§ 31 to 35), without React: the facts of a sale in the order they happened. The
 * sheet tells, it never says whose the sale is.
 */

/** A fact of the sale: its clock (`null`: nobody knows when), what happened, and what is known of it. */
export interface ProofStep {
  readonly key: string;
  readonly clock: string | null;
  readonly what: string;
  /** Empty when there is nothing this reader may know of it. */
  readonly detail: string;
  /** The sale itself, its message and its payment, stands out from what came before. */
  readonly strong: boolean;
}

type MediaKind = NonNullable<SaleProof['send']>['media'][number];

const AND = new Intl.ListFormat('fr-FR', { style: 'long', type: 'conjunction' });
const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const MEDIA_WORDS: Record<Exclude<MediaKind, 'unknown'>, readonly [one: string, many: string]> = {
  image: ['une photo', 'photos'],
  video: ['une vidéo', 'vidéos'],
  audio: ['un vocal', 'vocaux'],
};

/** « une photo », « 2 photos et une vidéo »; « un média » when the platform did not say what it is. */
export function mediaText(media: readonly MediaKind[]): string {
  const parts = (['image', 'video', 'audio'] as const).flatMap((kind) => {
    const count = media.filter((one) => one === kind).length;
    const [one, many] = MEDIA_WORDS[kind];
    return count === 0 ? [] : [count === 1 ? one : `${String(count)} ${many}`];
  });
  if (media.includes('unknown') || parts.length === 0)
    return media.length > 1 ? `${String(media.length)} médias` : 'un média';
  return AND.format(parts);
}

function writerName(by: SaleProofWriter, nameOf: (memberId: string) => string): string | null {
  if (by.kind === 'member') return nameOf(by.memberId);
  return by.kind === 'agent' ? 'Lyah' : null;
}

function sendWhat(proof: SaleProof, who: string | null): string {
  if (proof.saleType === 'mass_dm') return 'Le Mass DM part';
  return who === null ? 'Le média payant part' : `${who} envoie le média`;
}

function onShiftText(names: readonly string[]): string {
  if (names.length === 0) return 'Personne n’est en poste';
  return `${AND.format(names)} ${names.length === 1 ? 'est' : 'sont'} en poste`;
}

/** What a sale of a paid message says when the message is not found, and why a conversation is not told. */
function missingStep(proof: SaleProof): ProofStep | null {
  const step = (what: string, detail: string): ProofStep => ({
    key: 'missing',
    clock: null,
    what,
    detail,
    strong: false,
  });
  if (proof.missing === 'out_of_reach')
    return step('Conversation fermée pour toi', 'Cette créatrice n’est pas dans ta liste');
  if (proof.missing === 'no_conversation')
    return step('Conversation introuvable', 'Impera n’a pas lu les messages de ce fan');
  if (proof.send === null && (proof.saleType === 'ppv' || proof.saleType === 'mass_dm'))
    return step('Message introuvable', 'Il a pu être supprimé dans Reveal, ou envoyé à un autre prix');
  return null;
}

/** « jeudi 24 décembre, 10 h 47 », short enough for one line on a phone; a refund keeps its whole sentence. */
export function proofWhen(sale: HeldSale, timeZone: string): string {
  if (sale.event !== 'sale') return saleWhen(sale, timeZone);
  return `${longDay(dayOf(sale.occurredAt, timeZone))}, ${clockAt(sale.occurredAt, timeZone)}`;
}

/** The facts, the oldest first; what could not be found stands at the head. A day other than the payment's is said. */
export function proofSteps(
  proof: SaleProof,
  nameOf: (memberId: string) => string,
  timeZone: string,
): ProofStep[] {
  const paidDay = dayOf(proof.paidAt, timeZone);
  // Another day than the payment's heads the line instead of the clock: « 19 h » above « 11 h 12 » reads backwards.
  const dated = (at: string, detail: string): Pick<ProofStep, 'clock' | 'detail'> => {
    const day = dayOf(at, timeZone);
    const clock = clockAt(at, timeZone);
    return day === paidDay
      ? { clock, detail: capital(detail) }
      : { clock: monthDay(day), detail: `${clock}, ${detail}` };
  };
  // Past midnight, the hour alone would read as the same evening.
  const until = (from: string, to: string): string => {
    const day = dayOf(to, timeZone);
    const clock = clockAt(to, timeZone);
    return day === dayOf(from, timeZone) ? `jusqu’à ${clock}` : `jusqu’au ${monthDay(day)}, ${clock}`;
  };
  const { send } = proof;
  const told = [
    ...proof.talks.map((talk, index) => {
      const count = talk.messages === 1 ? '1 message' : `${String(talk.messages)} messages`;
      return {
        at: talk.from,
        step: {
          key: `talk-${String(index)}`,
          // The names nobody linked are told together: they may be several people.
          what: `${writerName(talk.by, nameOf) ?? 'L’équipe'} lui parle`,
          ...dated(talk.from, talk.messages === 1 ? count : `${count} ${until(talk.from, talk.to)}`),
          strong: false,
        },
      };
    }),
    ...(send === null
      ? []
      : [
          {
            at: send.at,
            step: {
              key: 'send',
              what: sendWhat(proof, writerName(send.by, nameOf)),
              ...dated(
                send.at,
                `${mediaText(send.media)} à ${amountText(send.priceMinor, send.currency)}${
                  send.candidates > 1 ? `, le dernier de ${String(send.candidates)} messages à ce prix` : ''
                }`,
              ),
              strong: true,
            },
          },
        ]),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const missing = missingStep(proof);
  return [
    ...(missing === null ? [] : [missing]),
    ...told.map((one) => one.step),
    {
      key: 'paid',
      clock: clockAt(proof.paidAt, timeZone),
      what: `${proof.conversation?.fanName ?? 'Le fan'} paie`,
      detail: proof.missing === 'out_of_reach' ? '' : onShiftText(proof.onShift.map(nameOf)),
      strong: true,
    },
  ];
}

/** Where the sale stands in pay now, before the validator does anything. */
export function payStandText(
  sale: Pick<HeldSale, 'decision' | 'event' | 'given' | 'reason' | 'saleType' | 'byAgent'>,
  member: SaleMember | null,
  nameOf: (memberId: string) => string,
): string {
  const decided = decisionText(sale, member, nameOf);
  if (decided !== null) return decided;
  if (sale.reason !== null) return 'À décider sur sa carte';
  if (sale.saleType === 'mass_dm' || sale.byAgent || member === null) return 'Ne compte pour personne';
  return `Compte pour ${member.name}`;
}
