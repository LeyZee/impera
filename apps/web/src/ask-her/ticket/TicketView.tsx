import {
  infoWanted,
  isReadTooLate,
  TICKET_TEXT_MAX,
  type CreatorId,
  type TeamTicket,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { quoted } from '../words';

import { SlotDays } from './SlotDays';
import { TicketBrief } from './TicketBrief';
import { answerInfo, readTicketsAgain, rebookTicket, useTicketSlots, withdrawTicket } from './api';
import { briefLines, limitWords, payWords, slotSaid, stageOf, stageWords, ticketTitle } from './model';
import './ticket.css';

import { euros } from '@/creators/custom-prices/model';
import { useGrowingArea } from '@/lib/growing-area';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';

/** The title of its view: what happened to it. */
export const ticketHeading = (one: TeamTicket, name: string): string =>
  ({
    waits: 'C’est demandé',
    info: 'Une précision',
    yes: one.ticket.herStartsAt === null ? `${name} dit oui` : 'Une autre heure',
    no: `${name} dit non`,
    hour: 'Une autre heure',
    paid: 'C’est payé',
    closed: 'C’est fini',
  })[stageOf(one)];

/** A ticket once sent, for whoever has the fan: what he must do now, then what she received. */
export function TicketView({
  creatorId,
  creatorName,
  one,
  zone,
  onWithdrawn,
}: {
  creatorId: CreatorId;
  creatorName: string;
  one: TeamTicket;
  zone: string;
  onWithdrawn: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const stage = stageOf(one);
  const title = ticketTitle(one.ticket, zone, now, one.needsHour);
  const wanted = infoWanted(one.ticket);
  if (stage === 'info' && wanted !== null)
    return <Info creatorId={creatorId} creatorName={creatorName} one={one} question={wanted} title={title} />;
  if (stage === 'hour')
    return <Hour creatorId={creatorId} creatorName={creatorName} one={one} zone={zone} now={now} />;
  const next = {
    waits: `${stageWords(one, creatorName, zone, now, readerZone())}.${one.ticket.urgent ? ' L’agence est prévenue aussi.' : ''}`,
    info: '',
    yes: '',
    hour: '',
    no: 'Dis-lui avec tes mots que ce ne sera pas possible. Tu peux lui proposer autre chose.',
    paid:
      one.ticket.content.kind !== 'cam'
        ? `C’est dans ce que ${creatorName} a à faire.`
        : one.cam === null
          ? 'L’heure n’est pas encore calée.'
          : `${stageWords(one, creatorName, zone, now, readerZone())}.`,
    closed: `${stageWords(one, creatorName, zone, now, readerZone())}.`,
  }[stage];
  const { content, herStartsAt } = one.ticket;
  const late =
    stage === 'waits' &&
    content.kind === 'cam' &&
    isReadTooLate(new Date(content.startsAt), one.readAt === null ? null : new Date(one.readAt));
  const withdraw = async (): Promise<void> => {
    setBusy(true);
    const outcome = await withdrawTicket(creatorId, one.id);
    await readTicketsAgain(client);
    setBusy(false);
    if (outcome.ok) onWithdrawn();
    else setFailed(outcome.words);
  };
  return (
    <>
      <div className="ah__body">
        <section>
          <p className="ah-big">{title}</p>
          {stage === 'yes' ? (
            <>
              {herStartsAt === null || content.kind !== 'cam' ? null : (
                <p className="ah-muted">au lieu de {slotSaid(content.startsAt, zone, now)}</p>
              )}
              <p className="at-do">
                {herStartsAt === null ? null : 'Demande-lui si cette heure lui va, elle a déjà dit oui. '}
                {payWords(one).map((part, index) =>
                  typeof part === 'string' ? (
                    part
                  ) : (
                    <b key={index} className="nv-num">
                      {part.amount}
                    </b>
                  ),
                )}
              </p>
              {content.kind === 'cam' ? (
                <p className="ah-muted">L’heure est à lui une fois qu’il a payé.</p>
              ) : null}
              {one.payBy === null ? null : (
                <p className="ah-muted">
                  Il a jusqu’à {limitWords(one.payBy, zone, now)}. Après, la demande se ferme toute seule.
                </p>
              )}
            </>
          ) : (
            <p className="ah-muted">{next}</p>
          )}
          {one.priceMinor === null || stage === 'yes' ? null : (
            <p className="ah-muted">
              Son prix : <b className="nv-num">{euros(one.priceMinor)}</b>
            </p>
          )}
          {one.mine ? null : <p className="ah-muted">Demandé par {one.askedBy}</p>}
        </section>
        {stage === 'waits' ? (
          <p className="ah-keep">
            <Icon name="warning" />
            {late
              ? 'Elle la lira après l’heure. Vois un autre créneau avec le fan.'
              : 'Ne lui confirme rien avant son oui'}
          </p>
        ) : null}
        <section>
          <h3 className="nv-h3">La demande</h3>
          <TicketBrief lines={briefLines(one.ticket, zone, now, 'all')} />
        </section>
        {one.ticket.said.length === 0 ? null : (
          <section>
            <h3 className="nv-h3">Ses mots</h3>
            {one.ticket.said.map((said, index) => (
              <blockquote key={index} className="at-said">
                {quoted(said)}
              </blockquote>
            ))}
          </section>
        )}
      </div>
      {one.mine && stage === 'waits' ? (
        <footer className="ah__foot">
          {failed === null ? null : (
            <p className="ah-failed" role="alert">
              {failed}
            </p>
          )}
          <button
            type="button"
            className="nv-btn nv-btn--soft ah-wide"
            disabled={busy}
            onClick={() => void withdraw()}
          >
            Retirer ma demande
          </button>
        </footer>
      ) : null}
    </>
  );
}

/** He has paid and his cam has no hour any more: another one, among hers, agreed with him first. */
function Hour({
  creatorId,
  creatorName,
  one,
  zone,
  now,
}: {
  creatorId: CreatorId;
  creatorName: string;
  one: TeamTicket;
  zone: string;
  now: Date;
}): JSX.Element {
  const client = useQueryClient();
  const { content } = one.ticket;
  const slots = useTicketSlots(creatorId, content.kind === 'cam' ? content.minutes : undefined);
  const [hour, setHour] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const book = async (startsAt: string): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await rebookTicket(creatorId, one.id, startsAt);
    if (!outcome.ok) {
      setFailed(outcome.words);
      setHour(null);
    }
    await readTicketsAgain(client);
    setBusy(false);
  };
  return (
    <>
      <div className="ah__body">
        <section>
          <p className="ah-big">Trouve une autre heure avec lui</p>
          <p className="ah-muted">
            Il a déjà payé sa cam. Voici les heures libres de {creatorName}&nbsp;: demande-lui laquelle lui
            va, puis choisis-la ici.
          </p>
        </section>
        {slots.data === undefined ? (
          <p className="ah-muted" role="status">
            {slots.isError ? 'Ses créneaux ne s’ouvrent pas. Réessaie dans un moment.' : 'On regarde…'}
          </p>
        ) : slots.data.days.length === 0 ? (
          <p className="ah-muted">
            {creatorName} n’a pas d’heure libre assez longue pour l’instant. L’agence est prévenue.
          </p>
        ) : (
          <SlotDays
            days={slots.data.days}
            value={hour ?? undefined}
            zone={zone}
            now={now}
            onChange={(startsAt) => {
              setHour(startsAt);
              setFailed(null);
            }}
          />
        )}
      </div>
      <footer className="ah__foot">
        {failed === null ? null : (
          <p className="ah-failed" role="alert">
            {failed}
          </p>
        )}
        <button
          type="button"
          className="nv-btn nv-btn--neon ah-wide"
          disabled={busy || hour === null}
          aria-busy={busy}
          onClick={() => {
            if (hour !== null) void book(hour);
          }}
        >
          {hour === null ? 'Choisis une heure' : `Caler ${slotSaid(hour, zone, now)}`}
        </button>
      </footer>
    </>
  );
}

function Info({
  creatorId,
  creatorName,
  one,
  question,
  title,
}: {
  creatorId: CreatorId;
  creatorName: string;
  one: TeamTicket;
  question: string;
  title: string;
}): JSX.Element {
  const client = useQueryClient();
  const field = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const area = useGrowingArea(text);
  const send = async (): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await answerInfo(creatorId, one.id, text.trim());
    if (!outcome.ok) setFailed(outcome.words);
    await readTicketsAgain(client);
    setBusy(false);
  };
  return (
    <form
      className="ah__form"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() !== '' && !busy) void send();
      }}
    >
      <div className="ah__body">
        <section>
          <p className="ah-big">{question}</p>
          <p className="ah-muted">
            {creatorName} a besoin de le savoir avant de te dire oui ou non. Demande-le au fan avec tes mots.
          </p>
        </section>
        <div className="nv-field">
          <label className="ah-label" htmlFor={field}>
            Ce qu’il répond
          </label>
          <textarea
            ref={area}
            id={field}
            className="nv-field__control grow-area ah-area"
            rows={3}
            maxLength={TICKET_TEXT_MAX}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
      </div>
      <footer className="ah__foot">
        {failed === null ? (
          <p className="ah-muted">{title}</p>
        ) : (
          <p className="ah-failed" role="alert">
            {failed}
          </p>
        )}
        <button type="submit" className="nv-btn nv-btn--neon ah-wide" disabled={busy || text.trim() === ''}>
          Répondre à {creatorName}
        </button>
      </footer>
    </form>
  );
}
