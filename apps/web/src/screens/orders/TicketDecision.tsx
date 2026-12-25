import {
  customDepositMinor,
  infoWanted,
  TICKET_INFO_MAX,
  TICKET_INFOS_MAX,
  ticketFormat,
  ticketStart,
  type CreatorCustomOrder,
  type CustomTicket,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { AnswerRefused, askInfo, decideHerOrder, HER_ORDERS_KEY, useHerSlots } from './api';

import { SlotDays } from '@/ask-her/ticket/SlotDays';
import { TicketBrief } from '@/ask-her/ticket/TicketBrief';
import {
  BOX_LABELS,
  briefLines,
  minutesWords,
  slotSaid,
  ticketTitle,
  TONE_WORDS,
  WHEN_WORDS,
} from '@/ask-her/ticket/model';
import '@/ask-her/ask-her.css';
import '@/ask-her/ticket/ticket.css';
import { quoted } from '@/ask-her/words';
import { euros, eurosOfMinor, minorOfEuros } from '@/creators/custom-prices/model';
import { DayField } from '@/scheduling/DayField';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { clockAt, dayOf, zonedInstant } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { UrgentTag } from '@/shell/WaitLine';

/** One press of « + » or « − » on her price. */
const STEP_MINOR = 500;
const LEAST_MINOR = 100;

const REFUSED: Readonly<Record<AnswerRefused['kind'], string>> = {
  already: 'Cette demande a déjà eu sa réponse.',
  hour: 'Cette heure n’est plus libre. Choisis-en une autre.',
  failed: 'Ta réponse n’est pas partie. Réessaie dans un instant.',
};

type Said =
  { readonly kind: 'yes' } | { readonly kind: 'no' } | { readonly kind: 'asked'; readonly question: string };

/**
 * « Pour lui seul », hers (ADR 0211; maquette validée par Charles le 24/12): what a fan wants, whole and on a page of
 * its own, her price and her answer always in sight. She says yes, no, proposes another hour, or asks for what she
 * misses. She never reads who wrote it.
 */
export function TicketDecision({
  order,
  ticket,
  zone,
  now,
  onAnswered,
  onClose,
}: {
  order: CreatorCustomOrder;
  ticket: CustomTicket;
  zone: string;
  now: Date;
  onAnswered: () => void;
  onClose: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const id = useId();
  const { content } = ticket;
  const cam = content.kind === 'cam';
  const suggested = order.suggestedMinor ?? ticket.quoteMinor;
  const [price, setPrice] = useState(eurosOfMinor(suggested));
  const [view, setView] = useState<'ticket' | 'hour'>('ticket');
  const [hour, setHour] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [said, setSaid] = useState<Said | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const pick = useCallback((startsAt: string | null): void => {
    setHour(startsAt);
    setFailed(null);
  }, []);
  const slots = useHerSlots(cam ? content.minutes : null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [view, said]);

  const typed = minorOfEuros(price);
  const priceMinor = typeof typed === 'number' && typed >= LEAST_MINOR ? typed : null;
  const start = ticketStart(ticket);
  const room = slots.data?.days.find((day) => start !== null && day.starts.includes(start));
  const taken = start !== null && slots.data?.set === true && room === undefined;
  const wanted = infoWanted(ticket);

  const go = async (gesture: () => Promise<unknown>, done: Said): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    try {
      await gesture();
      onAnswered();
      setSaid(done);
    } catch (error) {
      setFailed(REFUSED[error instanceof AnswerRefused ? error.kind : 'failed']);
    } finally {
      setBusy(false);
      await client.invalidateQueries({ queryKey: HER_ORDERS_KEY });
    }
  };
  const yes = (startsAt?: string): void => {
    if (priceMinor === null) return;
    void go(
      () =>
        decideHerOrder(order.id, {
          decision: 'yes',
          priceMinor,
          ...(startsAt === undefined ? {} : { startsAt }),
        }),
      { kind: 'yes' },
    );
  };
  const step = (by: number): void => {
    setPrice(eurosOfMinor(Math.max(STEP_MINOR, (priceMinor ?? 0) + by)));
  };
  const error =
    failed === null ? null : (
      <p className="ah-failed" role="alert">
        {failed}
      </p>
    );
  const heading = (words: ReactNode, why?: ReactNode): JSX.Element => (
    <div>
      <h1 ref={title} tabIndex={-1}>
        {words}
      </h1>
      {why === undefined ? null : <p className="ah-flow__why">{why}</p>}
    </div>
  );

  if (said !== null)
    return (
      <div className="ah-flow at-hers">
        <div className="ah-flow__top at-air" />
        <div className="ah-flow__ask">
          {said.kind === 'yes'
            ? heading(
                'C’est noté',
                cam
                  ? 'Dès qu’il a payé, la cam arrive dans ta semaine.'
                  : 'Dès que c’est à toi de la faire, elle arrive dans ce que tu as à faire.',
              )
            : said.kind === 'no'
              ? heading('C’est non', 'Ton équipe le lui dit avec tact. Tu n’as rien d’autre à faire.')
              : heading(
                  'On lui demande',
                  `${quoted(said.question)} Tu réponds oui ou non une fois que tu sais.`,
                )}
        </div>
        <div className="ah-flow__foot">
          <button type="button" className="nv-btn nv-btn--soft ah-wide" onClick={onClose}>
            Terminé
          </button>
        </div>
      </div>
    );

  if (view === 'hour' && cam)
    return (
      <div className="ah-flow at-hers">
        <div className="ah-flow__top">
          <button
            type="button"
            className="nv-iconbtn ah-quiet"
            aria-label="Revenir"
            onClick={() => {
              setView('ticket');
              setFailed(null);
            }}
          >
            <Icon name="back" />
          </button>
        </div>
        <div className="ah-flow__ask">
          {heading(
            'Quelle heure t’arrange ?',
            `Une cam de ${minutesWords(content.minutes)}. On te montre où elle tient dans tes créneaux.`,
          )}
          {slots.data === undefined ? (
            <p className="ah-muted" role="status">
              {slots.isError ? 'Tes créneaux ne s’ouvrent pas. Écris l’heure ci-dessous.' : 'On regarde…'}
            </p>
          ) : (
            <SlotDays
              days={slots.data.days}
              value={hour ?? undefined}
              zone={zone}
              now={now}
              without={start}
              onChange={pick}
            />
          )}
          <OtherDay
            zone={zone}
            now={now}
            open={slots.isError || slots.data?.days.length === 0}
            onChange={pick}
          />
        </div>
        <div className="ah-flow__foot at-foot">
          {error}
          <button
            type="button"
            className="nv-btn nv-btn--neon ah-wide"
            disabled={busy || hour === null || priceMinor === null}
            aria-busy={busy}
            onClick={() => {
              if (hour !== null) yes(hour);
            }}
          >
            {hour === null ? 'Proposer' : `Proposer ${slotSaid(hour, zone, now)}`}
          </button>
          {priceMinor === null ? (
            <p className="ah-muted">Donne d’abord ton prix, sur la page d’avant.</p>
          ) : (
            <p className="ah-muted">À {euros(priceMinor)}, comme tu l’as dit</p>
          )}
        </div>
      </div>
    );

  const deposit = priceMinor === null ? null : customDepositMinor(ticketFormat(content), priceMinor);
  const pays =
    priceMinor === null
      ? 'Écris ton prix pour dire oui'
      : deposit === null
        ? 'Il paie à la livraison'
        : deposit === priceMinor
          ? 'Il paie tout avant que ce soit calé'
          : `Il paie ${euros(deposit)} avant que tu commences`;
  const no = (
    <button
      type="button"
      className="nv-btn nv-btn--soft ah-wide"
      disabled={busy}
      onClick={() => void go(() => decideHerOrder(order.id, { decision: 'no' }), { kind: 'no' })}
    >
      Non
    </button>
  );
  // Her hour is gone: another one is then what she is asked for first.
  const otherHour = (tone: 'nv-btn--neon' | 'nv-btn--soft'): JSX.Element => (
    <button
      type="button"
      className={`nv-btn ${tone} ah-wide`}
      disabled={busy}
      onClick={() => {
        setView('hour');
      }}
    >
      Une autre heure
    </button>
  );
  return (
    <div className="ah-flow at-hers">
      <div className="ah-flow__top at-top">
        <button type="button" className="nv-iconbtn ah-quiet" aria-label="Fermer" onClick={onClose}>
          <Icon name="close" />
        </button>
        {ticket.urgent ? <UrgentTag /> : null}
      </div>
      <div className="ah-flow__ask">
        {heading(`${ticketTitle(ticket, zone, now)} ?`)}
        <dl className="at-facts">
          <div>
            <dt>Le fan</dt>
            <dd className="nv-num">
              {order.fanSpentMinor === 0 ? 'Rien dépensé encore' : `${euros(order.fanSpentMinor)} dépensés`}
            </dd>
          </div>
          {content.kind !== 'cam' ? (
            <div>
              <dt>Pour quand</dt>
              <dd>{WHEN_WORDS[content.when]}</dd>
            </div>
          ) : room !== undefined ? (
            <div>
              <dt>Ton planning</dt>
              <dd>Libre jusqu’à {clockAt(room.to, zone)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Le genre</dt>
            <dd>{TONE_WORDS[content.tone]}</dd>
          </div>
        </dl>
        {taken ? (
          <p className="ah-keep">
            <Icon name="warning" />
            Cette heure n’est plus libre dans ton planning. Propose-lui-en une autre.
          </p>
        ) : null}
        {ticket.hits.map((hit) => (
          <p key={`${hit.box}:${hit.word}`} className="ah-keep at-hit">
            <Icon name="warning" />
            <span>
              « {hit.word} », dans « {BOX_LABELS[hit.box]} », ressemble à ta limite « {hit.limit} ». Ton
              équipe dit que ce n’est pas ça, à toi de voir.
            </span>
          </p>
        ))}
        <section>
          <h2 className="nv-h2">Ce qu’il veut</h2>
          <TicketBrief lines={briefLines(ticket, zone, now, 'texts')} />
          {wanted !== null ? (
            <p className="ah-muted">On lui demande : {quoted(wanted)}</p>
          ) : ticket.infos.length >= TICKET_INFOS_MAX ? null : asking ? (
            <form
              className="nv-field"
              onSubmit={(event) => {
                event.preventDefault();
                const words = question.trim();
                if (words !== '') void go(() => askInfo(order.id, words), { kind: 'asked', question: words });
              }}
            >
              <label className="ah-label" htmlFor={`${id}-info`}>
                Ce qu’il te manque
              </label>
              <input
                id={`${id}-info`}
                className="nv-field__control"
                autoComplete="off"
                autoFocus
                maxLength={TICKET_INFO_MAX}
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value);
                }}
              />
              <button
                type="submit"
                className="nv-btn nv-btn--soft ah-wide ah-under"
                disabled={busy || question.trim() === ''}
              >
                Le lui faire demander
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              onClick={() => {
                setAsking(true);
              }}
            >
              <Icon name="message" />
              Il me manque une info
            </button>
          )}
        </section>
        {ticket.said.length === 0 ? null : (
          <details className="nv-disclosure nv-disclosure--flush">
            <summary>
              <span className="nv-disclosure__title">Lire ses mots</span>
            </summary>
            <div className="nv-disclosure__body">
              {ticket.said.map((words, index) => (
                <blockquote key={index} className="at-said">
                  {quoted(words)}
                </blockquote>
              ))}
            </div>
          </details>
        )}
      </div>
      <div className="ah-flow__foot at-foot">
        {error}
        <div className="at-price">
          <label htmlFor={`${id}-price`}>
            Ton prix
            <small>
              {suggested === null
                ? 'Pas dans ta grille, à toi de le fixer'
                : content.kind === 'photo'
                  ? 'D’après ta grille'
                  : `D’après ta grille, pour ${minutesWords(content.minutes)}`}
            </small>
          </label>
          <span className="at-price__box">
            <button
              type="button"
              className="nv-iconbtn ah-quiet"
              aria-label="Baisser le prix"
              disabled={(priceMinor ?? 0) <= STEP_MINOR}
              onClick={() => {
                step(-STEP_MINOR);
              }}
            >
              <Icon name="less" />
            </button>
            <span className="nv-field__control at-number">
              <input
                id={`${id}-price`}
                inputMode="decimal"
                autoComplete="off"
                value={price}
                onChange={(event) => {
                  setPrice(event.target.value);
                }}
              />
              <span aria-hidden="true">€</span>
            </span>
            <button
              type="button"
              className="nv-iconbtn ah-quiet"
              aria-label="Monter le prix"
              onClick={() => {
                step(STEP_MINOR);
              }}
            >
              <Icon name="add" />
            </button>
          </span>
        </div>
        {taken ? (
          <>
            {otherHour('nv-btn--neon')}
            {no}
          </>
        ) : (
          <>
            <button
              type="button"
              className="nv-btn nv-btn--neon ah-wide"
              disabled={busy || priceMinor === null}
              aria-busy={busy}
              onClick={() => {
                yes();
              }}
            >
              {priceMinor === null ? 'Oui' : `Oui, à ${euros(priceMinor)}`}
            </button>
            <p className="ah-muted">{pays}</p>
            <div className="at-two">
              {no}
              {cam ? (
                otherHour('nv-btn--soft')
              ) : (
                <button
                  type="button"
                  className="nv-btn nv-btn--soft ah-wide"
                  disabled={busy}
                  onClick={onClose}
                >
                  Plus tard
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** « Un autre jour »: an hour outside what she declared, that she gives herself. */
function OtherDay({
  zone,
  now,
  open: first,
  onChange,
}: {
  zone: string;
  now: Date;
  open: boolean;
  /** Stable. */
  onChange: (startsAt: string | null) => void;
}): JSX.Element {
  const id = useId();
  const [asked, setAsked] = useState(false);
  const [day, setDay] = useState('');
  const [minute, setMinute] = useState<number | null>(null);
  const [past, setPast] = useState(false);
  const { unreadable, onUnreadable } = useUnreadableTimes();
  // Never an hour other than the one on screen.
  const onUnreadableHour = useCallback(
    (field: string, is: boolean): void => {
      onUnreadable(field, is);
      if (is) onChange(null);
    },
    [onUnreadable, onChange],
  );
  // Opened under the last hours, half behind her answer: brought up, ready to write in.
  useEffect(() => {
    if (!asked) return;
    const field = document.getElementById(`${id}-day`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center' });
  }, [asked, id]);
  const tell = (nextDay: string, nextMinute: number | null): void => {
    const at = nextDay === '' || nextMinute === null ? null : zonedInstant(nextDay, nextMinute, zone);
    const over = at !== null && at <= now;
    setPast(over);
    onChange(at === null || over ? null : at.toISOString());
  };
  if (!asked && !first)
    return (
      <button
        type="button"
        className="nv-btn nv-btn--plain"
        onClick={() => {
          setAsked(true);
        }}
      >
        <Icon name="calendar" />
        Un autre jour
      </button>
    );
  return (
    <div className="at-day">
      <p className="at-day__title">Un autre jour</p>
      <div className="at-pick">
        <label className="sr-only" htmlFor={`${id}-day`}>
          Jour
        </label>
        <DayField
          id={`${id}-day`}
          value={day}
          today={dayOf(now, zone)}
          onChange={(next) => {
            setDay(next);
            tell(next, minute);
          }}
          onUnreadable={(is) => {
            if (is) onChange(null);
          }}
        />
        <TimeField
          value={minute}
          label="Heure"
          spoken
          onChange={(next) => {
            setMinute(next);
            tell(day, next);
          }}
          onUnreadable={onUnreadableHour}
        />
      </div>
      {unreadable ? (
        <p className="ah-muted">Écris l’heure comme 21 h 30.</p>
      ) : past ? (
        <p className="ah-muted" role="status">
          Cette heure est déjà passée.
        </p>
      ) : null}
    </div>
  );
}
