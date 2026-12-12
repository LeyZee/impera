import type { PlaygroundAnswer, PlaygroundState } from '@impera/contracts';

import { isHandoff } from './model';

/**
 * Under the target the rate is amber, at the target neutral: the eye goes where work is. Far under it is still a
 * warning, not an urgency: the red stays the urgencies' (docs/design).
 */
export type RateTone = 'ok' | 'warn';

export function rateTone(rate: number | null, target: number): RateTone {
  return rate === null || rate >= target ? 'ok' : 'warn';
}

export function percent(rate: number | null): string {
  return rate === null ? '—' : `${String(Math.round(rate * 100))} %`;
}

/** Past a month, a relationship is counted in months: « 299 j 13 h » reads badly. */
const DAYS_PER_MONTH = 30.44;

/** « 6 min », « 3 h », « 3 j 2 h », « 10 mois » */
export function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${String(Math.max(1, minutes))} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h`;
  const days = Math.floor(hours / 24);
  if (days > 30) return `${String(Math.max(1, Math.round(days / DAYS_PER_MONTH)))} mois`;
  const rest = hours % 24;
  return rest === 0 ? `${String(days)} j` : `${String(days)} j ${String(rest)} h`;
}

/**
 * What the time of day lets her send, said without « Nuit … scripts Jour » reading as a contradiction. The night's
 * hours are the server's rule (`isNight`): never written here, so the sentence cannot outlive a change of them.
 */
export function scriptsHint(isNight: boolean): string {
  return isNight
    ? 'Il fait nuit chez elle : seuls les scripts Nuit partent.'
    : 'Il fait jour chez elle : seuls les scripts Jour partent.';
}

export function clockAt(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone }).format(
    new Date(iso),
  );
}

/** What a fan spent, in euros as on Reveal and on the Dashboard. */
export function money(cents: number): string {
  return `${(cents / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })}\u00a0€`;
}

/**
 * What the models cost, in euros like every amount on screen (ADR 0011). One answer costs a fraction of a
 * cent: it says so rather than rounding to a misleading « 0,00 € ».
 */
export function euros(value: number): string {
  if (value > 0 && value < 0.01) return 'moins de 0,01\u00a0€';
  return `${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
}

/** Her answer is stored as one turn; each line is a bubble. */
export function bubblesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** Something to look at in « Pourquoi »: it opens by itself only then. */
export function needsAttention(answer: PlaygroundAnswer | null): boolean {
  if (answer === null) return false;
  return (
    answer.isBlocked ||
    isHandoff(answer) ||
    (answer.trap?.signals.length ?? 0) > 0 ||
    (answer.brief?.risks.length ?? 0) > 0 ||
    answer.failure !== undefined
  );
}

/** Where the screen stands: which keys answer and which gesture is expected. */
type Step = 'busy' | 'handoff' | 'blocked' | 'rate' | 'edit' | 'reject' | 'lesson' | 'compare' | 'write';

export function stepOf(
  state: PlaygroundState | undefined,
  local: 'idle' | 'edit' | 'reject' | 'lesson' | 'compare',
  busy: boolean,
): Step {
  if (busy) return 'busy';
  if (local !== 'idle') return local;
  const pending = state?.pending ?? null;
  if (pending === null) return 'write';
  if (isHandoff(pending)) return 'handoff';
  if (pending.isBlocked) return 'blocked';
  return 'rate';
}

export function fanMessageCount(state: PlaygroundState): number {
  return state.history.filter((turn) => turn.from === 'fan').length;
}

/** What the playground's rate says, and what it does not (ADR 0010, 0019). */
export const FICTIONAL =
  'Ce taux calibre la voix sur la persona fictive du Playground, pas sur celle d’une créatrice.';

/** With a creator's version: her answers are tried before a real fan reads them, and the ratings are hers (PRO-21). */
export const PLAYED =
  'Ses réponses avec cette version, avant qu’un vrai fan ne les lise. Les notes vont à cette créatrice ; le taux reste celui de la voix.';

/**
 * No persona in force, for one creator or for all (`null`): the owner activates one in Créatrices › Persona; a manager,
 * who has no such tab, is told who does it (MAN-01).
 */
export function noPersonaText(creatorName: string | null, asOwner: boolean): string {
  const who = creatorName === null ? 'Aucune créatrice n’a de' : `${creatorName} n’a pas de`;
  return `${who} persona en vigueur : ${asOwner ? 'active-en une dans Créatrices › Persona' : 'le propriétaire en active une'}.`;
}

/** Whom the answers speak as: « Persona fictive : Elena », or her name and the version played (PRO-21). */
export function personaLabel(state: PlaygroundState, creatorName: string | null = null): string {
  const { name, played } = state.persona;
  if (played === null) return `Persona fictive : ${name}`;
  // Whose persona it is, beside the name she speaks as (L01-34): « Elena » alone hid that it is Lina's.
  return creatorName === null
    ? `Persona : ${name} · v${played.version}`
    : `Persona de ${creatorName} : « ${name} » · v${played.version}`;
}

/** The same in short, for a phone's header where the long one was cut (« Person… », PRO-21 captures). */
export function personaShort(state: PlaygroundState): string {
  const { name, played } = state.persona;
  return played === null ? `${name}, fictive` : `${name} · v${played.version}`;
}
