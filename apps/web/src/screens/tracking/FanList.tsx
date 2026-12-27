import type { ConversationSummary } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { OUTAGE_TODO, outageWords } from './view';

import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';

const WHOLE_EUROS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

/** What he spent, in whole euros: a list is read at a glance. */
export const spentWords = (minor: number): string => WHOLE_EUROS.format(minor / 100);

const MEDIA_WORDS = { image: 'Photo', video: 'Vidéo', audio: 'Audio', unknown: 'Média' } as const;

/** « J'ai pensé à toi », « Nous : à demain », « Photo »; `null` when there is nothing to show of it. */
export function lastWords(last: ConversationSummary['lastMessage']): string | null {
  if (last === null) return null;
  const said = last.text === '' ? (last.media === null ? null : MEDIA_WORDS[last.media]) : last.text;
  if (said === null) return null;
  return last.from === 'fan' ? said : `Nous : ${said}`;
}

/** A fan of a list, as his line says him. */
export interface FanLineView {
  readonly key: string;
  /** `null` while he has no conversation: his line opens nothing. */
  readonly conversationId: string | null;
  readonly name: string;
  readonly creator: { readonly displayName: string; readonly tint: number | null };
  /** How long he has waited, or since when he wrote. */
  readonly when: string;
  /** `bad`: what does not wait; `strong`: nobody answers him. */
  readonly tone: 'bad' | 'strong' | null;
  /** Why he is there, in place of his words (« Pas parti »); `danger` when it forbids. */
  readonly reason: string | null;
  readonly reasonTone?: 'warn' | 'danger' | null;
  readonly words: string | null;
  readonly spentMinor: number;
  /** His tier, where the list does not price him (a chatter's). */
  readonly tier?: string | null;
}

/** His name, his last words or why he is there; at the end, how long, then what he spent. */
function FanLine({
  line,
  isOpen,
  onOpen,
}: {
  line: FanLineView;
  isOpen: boolean;
  onOpen: () => void;
}): JSX.Element {
  const row = (
    <>
      <Avatar kind="creator" name={line.creator.displayName} tint={line.creator.tint} size={32} />
      <span className="ws-fan__main">
        <span className="ws-fan__row">
          <span className="ws-fan__name">
            {line.name}
            <span className="sr-only">{`, chez ${line.creator.displayName}`}</span>
          </span>
          <span className="ws-fan__when nv-num" data-tone={line.tone ?? undefined}>
            {line.when}
          </span>
        </span>
        <span className="ws-fan__row">
          {line.reason === null ? (
            <span className="ws-fan__words">{line.words ?? ''}</span>
          ) : (
            <span className="ws-fan__words ws-fan__words--reason" data-tone={line.reasonTone ?? undefined}>
              {line.reason}
            </span>
          )}
          {line.spentMinor > 0 ? (
            <span className="ws-fan__spent nv-num">
              {spentWords(line.spentMinor)}
              <span className="sr-only"> dépensés</span>
            </span>
          ) : line.tier == null ? null : (
            <span className="ws-fan__spent">{line.tier}</span>
          )}
        </span>
      </span>
    </>
  );
  if (line.conversationId === null) return <div className="ws-fan">{row}</div>;
  return (
    <button
      type="button"
      className="ws-fan ws-fan--open"
      data-conversation={line.conversationId}
      aria-current={isOpen ? 'true' : undefined}
      onClick={onOpen}
    >
      {row}
    </button>
  );
}

/** The lines a group shows before « Voir les N autres ». */
const SHOWN = 5;

/** The fans of one group, the most pressing first, the rest behind one line; alone, a list without a title. */
export function FanGroup({
  title,
  label = title ?? 'Conversations',
  lines,
  shown = SHOWN,
  openId,
  onOpen,
}: {
  title: string | null;
  label?: string;
  lines: readonly FanLineView[];
  shown?: number;
  openId: string | null;
  onOpen: (conversationId: string) => void;
}): JSX.Element {
  const [all, setAll] = useState(false);
  // One more is shown rather than hidden alone; the one open is never behind the fold.
  const openAt = lines.findIndex((line) => line.conversationId !== null && line.conversationId === openId);
  const whole = all || lines.length <= shown + 1 || openAt >= shown;
  const seen = whole ? lines : lines.slice(0, shown);
  return (
    <section className="ws-group" aria-label={label}>
      {title === null ? null : (
        <h3 className="nv-eyebrow ws-group__title">
          {title} <span className="nv-num">{lines.length}</span>
        </h3>
      )}
      <ul className="ws-group__list">
        {seen.map((line) => (
          <li key={line.key}>
            <FanLine
              line={line}
              isOpen={line.conversationId !== null && line.conversationId === openId}
              onOpen={() => {
                if (line.conversationId !== null) onOpen(line.conversationId);
              }}
            />
          </li>
        ))}
      </ul>
      {whole ? null : (
        <button
          type="button"
          className="ws-more"
          onClick={() => {
            setAll(true);
          }}
        >
          {`Voir les ${String(lines.length - seen.length)} autres`}
          <Icon name="expand" />
        </button>
      )}
    </section>
  );
}

/** « 38 fans attendent », « 1 fan attend », « Personne n’attend ». */
export function waitingTitle(count: number): string {
  if (count === 0) return 'Personne n’attend';
  return `${new Intl.NumberFormat('fr-FR').format(count)} ${count === 1 ? 'fan attend' : 'fans attendent'}`;
}

/** Back on the list, the focus is on the line that was open, where the eye left it. */
export function focusLine(conversationId: string): void {
  window.requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(`[data-conversation="${CSS.escape(conversationId)}"]`)
      ?.focus({ preventScroll: true });
  });
}

/** No model answers: said in the list, above the fans who now wait for a person, the same for everyone. */
export function OutageBan({
  outage,
  zone,
}: {
  outage: { readonly since: string | null };
  zone: string;
}): JSX.Element {
  return (
    <p className="ws-ban" role="status">
      <strong>{outageWords(outage, zone)}</strong> <span>{OUTAGE_TODO}</span>
    </p>
  );
}
