import {
  isReadTooLate,
  isTonight,
  isTextBox,
  mayNotMatter,
  TICKET_KINDS,
  TICKET_ORDER,
  TICKET_PHOTOS_MAX,
  TICKET_SAID_MAX,
  TICKET_TEXT_MAX,
  CAM_TONES,
  CUSTOM_MINUTES_MAX,
  MADE_TONES,
  TICKET_WHENS,
  type ConversationId,
  type CreatorId,
  type TeamTicket,
  type TeamTickets,
  type TicketBox,
  type TicketHit,
  type TicketQuoteQuery,
  type TicketTextKey,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { Choice } from '../Choice';
import { CopyWords } from '../team/CopyWords';
import { momentWords, quoted } from '../words';

import { Chips } from './Chips';
import { SlotDays } from './SlotDays';
import { readTicketsAgain, sendTicket, useTicketQuote, useTicketSlots } from './api';
import { forgetDraft, useTicketDrafts } from './drafts';
import {
  ANY_WORDS,
  BOX_LABELS,
  boxHint,
  boxWords,
  contentOf,
  hitWords,
  isLong,
  KIND_WORDS,
  minutesIn,
  minutesWords,
  missingOf,
  openHits,
  reusable,
  takenUp,
  TONE_WORDS,
  WHEN_WORDS,
  type TicketValues,
} from './model';
import './ticket.css';

import { euros } from '@/creators/custom-prices/model';
import { Stepper } from '@/creators/shoot/Stepper';
import { useGrowingArea } from '@/lib/growing-area';
import { clockAt, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';
import { Switch } from '@/shell/Switch';

/** One of the fan's own messages, as the conversation shows it. */
export interface FanLine {
  readonly id: string;
  readonly text: string;
}

/**
 * « Pour lui seul » (ADR 0211; maquette validée par Charles le 24/12): what a fan wants for himself, filled box by box
 * while he talks. One box open at a time, each with what to ask him; nothing goes to her with a hole in it, over one of
 * her limits, or at an hour that is not hers. Kept as it is when the drawer closes.
 */
export function TicketForm({
  creatorId,
  creatorName,
  conversationId,
  lines,
  limits,
  tickets,
  onSent,
}: {
  creatorId: CreatorId;
  creatorName: string;
  conversationId: ConversationId;
  /** His messages, the last at the end. */
  lines: readonly FanLine[];
  /** Her limits, one by one. */
  limits: readonly string[];
  tickets: TeamTickets;
  onSent: (sent: TeamTicket) => void;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const [{ kind, drafts, removed, payNow }, change] = useTicketDrafts(conversationId);
  const draft = drafts[kind];
  const { values } = draft;
  const zone = tickets.timeZone;
  const missing = missingOf(kind, values);
  const [open, setOpen] = useState<TicketBox | null>(() => missing[0] ?? null);
  const [found, setFound] = useState<readonly TicketHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const foot = useRef<HTMLButtonElement>(null);
  /** What takes the focus once the list is drawn again: a box, or the button that sends. */
  const [goTo, setGoTo] = useState<{ readonly box: TicketBox | null } | null>(null);
  useEffect(() => {
    if (goTo === null) return;
    if (goTo.box === null) foot.current?.focus({ preventScroll: true });
    else {
      const box = list.current?.querySelector<HTMLElement>(`[data-box='${goTo.box}']`);
      box?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      box?.scrollIntoView({ block: 'nearest' });
    }
  }, [goTo]);

  const slots = useTicketSlots(creatorId, kind === 'cam' ? values.minutes : undefined);
  const ask: TicketQuoteQuery | null =
    values.tone === undefined
      ? null
      : kind === 'photo'
        ? values.count === undefined
          ? null
          : { kind, tone: values.tone, count: values.count }
        : values.minutes === undefined
          ? null
          : { kind, tone: values.tone, minutes: values.minutes };
  const quote = useTicketQuote(creatorId, ask);
  // The server reads her limits again: what it found stands beside what this screen knows of them.
  const hits = openHits(kind, draft, [...limits, ...found.map((hit) => hit.limit)]);
  const said = lines.slice(-TICKET_SAID_MAX);
  const joined = said.filter((line) => !removed.includes(line.id));
  const tonight =
    kind === 'cam' && values.startsAt !== undefined && isTonight(new Date(values.startsAt), now, zone);

  const nextReadAt = tickets.nextReadAt === null ? null : new Date(tickets.nextReadAt);
  /** Nothing rings and her next moment comes after the cam: it would be asked for nothing. */
  const late =
    kind === 'cam' &&
    values.startsAt !== undefined &&
    !(payNow && tonight) &&
    isReadTooLate(new Date(values.startsAt), nextReadAt);

  const write = (patch: TicketValues, cleared = draft.cleared): TicketValues => {
    const next = { ...values, ...patch };
    change((before) => ({
      ...before,
      drafts: { ...before.drafts, [kind]: { ...before.drafts[kind], values: next, cleared } },
    }));
    setFailed(null);
    return next;
  };
  /** On to what is left: a limit to answer for first, then an empty box, then the button. */
  const onward = (next: TicketValues, cleared = draft.cleared): void => {
    const limit = openHits(kind, { values: next, cleared }, limits)[0]?.box;
    const box = limit ?? missingOf(kind, next)[0] ?? null;
    setOpen(box);
    setGoTo({ box });
  };
  const settle = (patch: TicketValues): void => {
    onward(write(patch));
  };
  const openBox = (box: TicketBox): void => {
    setOpen(box);
    setGoTo({ box });
  };

  const send = async (): Promise<void> => {
    const content = contentOf(kind, values);
    if (content === null || busy) return;
    setBusy(true);
    setFailed(null);
    const outcome = await sendTicket(creatorId, {
      id: draft.id,
      conversationId,
      content,
      messageIds: joined.map((line) => line.id),
      cleared: [...draft.cleared],
      payNow: payNow && tonight,
    });
    await readTicketsAgain(client);
    setBusy(false);
    if (outcome.ok) {
      forgetDraft(conversationId);
      onSent(outcome.value);
      return;
    }
    setFailed(outcome.words);
    if (outcome.code === 'ticket_slot_conflict') {
      change((before) => ({
        ...before,
        drafts: { ...before.drafts, cam: { ...before.drafts.cam, values: withoutHour(values) } },
      }));
      openBox('slot');
    }
    if (outcome.code === 'ticket_late_conflict') openBox('slot');
    const [hit] = outcome.hits;
    if (hit !== undefined) {
      setFound(outcome.hits);
      openBox(hit.box);
    }
  };

  const [limit] = hits;
  const declined = quote.data?.declined === true;
  const askHim = (box: TicketBox): ReactNode => {
    const words = tickets.asks[box];
    return words === undefined ? null : (
      <div className="at-ask">
        <p className="ah-muted">Il ne l’a pas dit ? Demande-lui</p>
        <CopyWords text={words} />
      </div>
    );
  };

  const body = (box: TicketBox): ReactNode => {
    if (isTextBox(box)) {
      const hit = hits.find((one) => one.box === box);
      return (
        <TextBox
          key={`${kind}:${box}`}
          box={box}
          hint={boxHint(box, kind, creatorName)}
          value={values[box]}
          reuse={isLong(box) ? reusable(said.map((line) => line.text)) : null}
          hit={hit}
          onWrite={(text) => {
            write({ [box]: text });
          }}
          onClear={(one) => {
            const cleared = [...draft.cleared, { box, word: one.word }];
            write({}, cleared);
            onward(values, cleared);
          }}
          onSettle={(text) => {
            settle({ [box]: text });
          }}
        >
          {askHim(box)}
        </TextBox>
      );
    }
    if (box === 'minutes') {
      const wrote = said.findLast((line) => {
        const minutes = minutesIn(line.text);
        // Hours are said of a cam, never of a video.
        return minutes !== null && minutes <= (kind === 'cam' ? CUSTOM_MINUTES_MAX : 59);
      });
      return (
        <>
          <MinutesBox
            key={kind}
            hours={kind === 'cam'}
            value={values.minutes}
            wrote={wrote?.text ?? null}
            onSettle={(minutes) => {
              // Another length may no longer fit at that hour: it is chosen again.
              const next: TicketValues = {
                ...(minutes === values.minutes ? values : withoutHour(values)),
                minutes,
              };
              change((before) => ({
                ...before,
                drafts: { ...before.drafts, [kind]: { ...before.drafts[kind], values: next } },
              }));
              setFailed(null);
              onward(next);
            }}
          />
          {wrote === undefined ? askHim(box) : null}
        </>
      );
    }
    if (box === 'count')
      return (
        <>
          <div className="at-line">
            <Stepper
              label={BOX_LABELS.count}
              value={values.count ?? null}
              min={1}
              max={TICKET_PHOTOS_MAX}
              onChange={(count) => {
                write({ count });
              }}
            />
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={values.count === undefined}
              onClick={() => {
                onward(values);
              }}
            >
              C’est bon
            </button>
          </div>
          {askHim(box)}
        </>
      );
    if (box === 'slot')
      return (
        <>
          <Slots
            name={creatorName}
            minutes={values.minutes}
            read={slots}
            value={values.startsAt}
            zone={zone}
            now={now}
            onChange={(startsAt) => {
              settle({ startsAt });
            }}
          />
          {values.minutes === undefined ? null : askHim(box)}
        </>
      );
    if (box === 'tone')
      return (
        <>
          <Chips
            label={BOX_LABELS.tone}
            options={(kind === 'cam' ? CAM_TONES : MADE_TONES).map(
              (tone) => [tone, TONE_WORDS[tone]] as const,
            )}
            value={values.tone}
            onChange={(tone) => {
              settle({ tone });
            }}
          />
          {askHim(box)}
        </>
      );
    return (
      <>
        <Chips
          label={BOX_LABELS.when}
          options={TICKET_WHENS.map((when) => [when, WHEN_WORDS[when]] as const)}
          value={values.when}
          onChange={(when) => {
            settle({ when });
          }}
        />
        {askHim(box)}
      </>
    );
  };

  return (
    <div className="ah__form">
      <div className="ah__body at-body">
        <Choice
          bare
          label="Ce qu’il veut"
          options={TICKET_KINDS.map((one) => [one, KIND_WORDS[one]] as const)}
          value={kind}
          onChange={(next) => {
            change((before) => ({ ...before, kind: next }));
            setFailed(null);
            setOpen(missingOf(next, drafts[next].values)[0] ?? null);
          }}
        />
        <section>
          <h3 className="nv-h3">Ce que {creatorName} doit savoir</h3>
          <ul ref={list} className="at-boxes">
            {TICKET_ORDER[kind].map((box) => {
              const hit = hits.find((one) => one.box === box);
              const words = boxWords(box, values, zone, now);
              const no = (box === 'tone' && declined) || (box === 'slot' && late);
              const isOpen = open === box;
              return (
                <li key={box} className="at-box" data-box={box}>
                  <button
                    type="button"
                    className="at-box__head"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setOpen(isOpen ? null : box);
                    }}
                  >
                    <span
                      className="at-box__mark"
                      data-state={hit !== undefined || no ? 'limit' : words === '' ? undefined : 'done'}
                      aria-hidden="true"
                    >
                      {hit !== undefined || no ? (
                        <Icon name="blocked" />
                      ) : words === '' ? null : (
                        <Icon name="done" />
                      )}
                    </span>
                    <span className="at-box__words">
                      {words === '' ? (
                        <>
                          {BOX_LABELS[box]}
                          <span className="sr-only">, à remplir</span>
                        </>
                      ) : (
                        <>
                          <small>{BOX_LABELS[box]}</small>
                          <span className="at-box__value">{words}</span>
                        </>
                      )}
                      {hit === undefined ? null : <small data-tone="keep">{hitWords(hit)}</small>}
                      {box === 'tone' && declined ? (
                        <small data-tone="keep">{creatorName} ne le fait pas</small>
                      ) : null}
                    </span>
                    <Icon name="expand" />
                  </button>
                  {isOpen ? <div className="at-box__body">{body(box)}</div> : null}
                  {box === 'slot' && late ? (
                    <p className="ah-keep at-late">
                      <Icon name="warning" />
                      Elle la lirait après l’heure. Choisis un autre créneau.
                    </p>
                  ) : null}
                  {box === 'slot' && tonight ? (
                    <label className="at-pay">
                      <span>
                        Il veut payer maintenant
                        {late ? null : (
                          <small>
                            {payNow || tickets.nextReadAt === null
                              ? 'Son téléphone sonne tout de suite'
                              : `Sinon elle la reçoit ${momentWords(tickets.nextReadAt, now, readerZone())}`}
                          </small>
                        )}
                      </span>
                      <Switch
                        checked={payNow}
                        onChange={(next) => {
                          change((before) => ({ ...before, payNow: next }));
                        }}
                      />
                    </label>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
        {said.length === 0 ? null : (
          <section>
            <h3 className="nv-h3">Ses mots</h3>
            <p className="ah-muted">Joints tels quels, sans son pseudo</p>
            {said.map((line) => {
              const out = removed.includes(line.id);
              const gesture = out ? 'Remettre' : 'Retirer';
              return (
                <blockquote key={line.id} className="at-said" data-out={out || undefined}>
                  <span>{line.text}</span>
                  <button
                    type="button"
                    className="nv-btn nv-btn--plain nv-btn--sm"
                    aria-label={`${gesture} : ${line.text}`}
                    onClick={() => {
                      change((before) => ({
                        ...before,
                        removed: out
                          ? before.removed.filter((id) => id !== line.id)
                          : [...before.removed, line.id],
                      }));
                    }}
                  >
                    {gesture}
                  </button>
                </blockquote>
              );
            })}
          </section>
        )}
      </div>
      <footer className="ah__foot">
        {failed === null ? null : (
          <p className="ah-failed" role="alert">
            {failed}
          </p>
        )}
        {limit !== undefined ? (
          <button
            type="button"
            className="at-limit"
            onClick={() => {
              openBox(limit.box);
            }}
          >
            Une case touche à ses limites
            <Icon name="next" />
          </button>
        ) : declined ? (
          <button
            type="button"
            className="at-limit"
            onClick={() => {
              openBox('tone');
            }}
          >
            {creatorName} ne fait pas ce genre-là
            <Icon name="next" />
          </button>
        ) : late ? (
          <button
            type="button"
            className="at-limit"
            onClick={() => {
              openBox('slot');
            }}
          >
            Elle la lirait après l’heure
            <Icon name="next" />
          </button>
        ) : missing.length > 0 ? (
          <p className="ah-muted">
            Encore <b>{missing.length === 1 ? 'une case' : `${String(missing.length)} cases`}</b> avant
            d’envoyer. C’est gardé, tu peux fermer.
          </p>
        ) : (
          <p className="ah-muted">
            {quote.data?.quoteMinor == null ? (
              'Son prix, c’est elle qui le dira.'
            ) : (
              <>
                <b className="nv-num">{euros(quote.data.quoteMinor)}</b> d’après sa grille.
              </>
            )}{' '}
            Ne donne aucun prix avant son oui.
          </p>
        )}
        <button
          ref={foot}
          type="button"
          className="nv-btn nv-btn--neon ah-wide"
          disabled={busy || missing.length > 0 || limit !== undefined || declined || late}
          aria-busy={busy}
          onClick={() => void send()}
        >
          Demander à {creatorName}
        </button>
      </footer>
    </div>
  );
}

function TextBox({
  box,
  hint,
  value,
  reuse,
  hit,
  onWrite,
  onClear,
  onSettle,
  children,
}: {
  box: TicketTextKey;
  hint: string;
  value: string | null | undefined;
  /** His own words, to take up. */
  reuse: string | null;
  hit: TicketHit | undefined;
  onWrite: (text: string) => void;
  onClear: (hit: TicketHit) => void;
  onSettle: (text: string | null) => void;
  children: ReactNode;
}): JSX.Element {
  const text = value ?? '';
  const area = useGrowingArea(text);
  // Ready to write, except under a finger, where the keyboard would cover what helps to write.
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) area.current?.focus({ preventScroll: true });
  }, [area]);
  return (
    <>
      {hit === undefined ? null : (
        <div className="at-line">
          <p className="ah-muted">Enlève-le, elle dirait non.</p>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              onClear(hit);
            }}
          >
            Ce n’est pas de ça qu’il parle
          </button>
        </div>
      )}
      <p className="ah-muted">{hint}</p>
      {reuse === null || text.includes(reuse) ? null : (
        <button
          type="button"
          className="ah-row"
          onClick={() => {
            onWrite(takenUp(value, reuse).slice(0, TICKET_TEXT_MAX));
            area.current?.focus();
          }}
        >
          <span>{quoted(reuse)}</span>
          <span className="at-take">Reprendre</span>
        </button>
      )}
      <textarea
        ref={area}
        className={`nv-field__control grow-area ah-area${isLong(box) ? '' : ' at-short'}`}
        rows={isLong(box) ? 3 : 1}
        maxLength={TICKET_TEXT_MAX}
        aria-label={BOX_LABELS[box]}
        value={text}
        onChange={(event) => {
          onWrite(event.target.value);
        }}
      />
      <div className="at-line">
        {mayNotMatter(box) ? (
          <button
            type="button"
            className="nv-chip at-chip"
            aria-pressed={value === null}
            onClick={() => {
              if (value === null) onWrite('');
              else onSettle(null);
            }}
          >
            {ANY_WORDS}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          disabled={value === undefined || (value !== null && value.trim() === '')}
          onClick={() => {
            onSettle(value === null ? null : text.trim());
          }}
        >
          C’est bon
        </button>
      </div>
      {children}
    </>
  );
}

/** Every box but the hour: taken since, or too short for another length. */
function withoutHour(values: TicketValues): TicketValues {
  const rest = { ...values };
  delete rest.startsAt;
  return rest;
}

const numberOf = (text: string): number => (/^\d{1,3}$/u.test(text.trim()) ? Number(text) : 0);

function MinutesBox({
  hours,
  value,
  wrote,
  onSettle,
}: {
  /** A cam may last hours; a video is told in minutes. */
  hours: boolean;
  value: number | undefined;
  /** The message where he said how long. */
  wrote: string | null;
  onSettle: (minutes: number) => void;
}): JSX.Element {
  const [h, setH] = useState(value === undefined || !hours ? '' : String(Math.floor(value / 60)));
  const [min, setMin] = useState(value === undefined ? '' : String(hours ? value % 60 : value));
  const typed = numberOf(h) * 60 + numberOf(min);
  const over = typed > CUSTOM_MINUTES_MAX;
  const offered = wrote === null ? null : minutesIn(wrote);
  const field = (label: string, unit: string, text: string, set: (text: string) => void): JSX.Element => (
    <label className="nv-field__control at-number">
      <input
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        aria-label={label}
        value={text}
        onChange={(event) => {
          set(event.target.value);
        }}
      />
      {unit}
    </label>
  );
  return (
    <>
      {wrote === null || offered === null || offered === value ? null : (
        <button
          type="button"
          className="ah-now at-offer"
          onClick={() => {
            onSettle(offered);
          }}
        >
          <span>Il a écrit {quoted(wrote)}</span>
          <span className="at-take">Mettre {minutesWords(offered)}</span>
        </button>
      )}
      <form
        className="at-line"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed > 0 && !over) onSettle(typed);
        }}
      >
        <span className="at-numbers">
          {hours ? field('Heures', 'h', h, setH) : null}
          {field('Minutes', 'min', min, setMin)}
        </span>
        <button type="submit" className="nv-btn nv-btn--soft" disabled={typed === 0 || over}>
          C’est bon
        </button>
      </form>
      {over ? (
        <p className="ah-failed" role="alert">
          {minutesWords(CUSTOM_MINUTES_MAX)} au plus.
        </p>
      ) : null}
    </>
  );
}

function Slots({
  name,
  minutes,
  read,
  value,
  zone,
  now,
  onChange,
}: {
  name: string;
  minutes: number | undefined;
  read: ReturnType<typeof useTicketSlots>;
  value: string | undefined;
  zone: string;
  now: Date;
  onChange: (startsAt: string) => void;
}): JSX.Element {
  if (minutes === undefined)
    return <p className="ah-muted">Choisis d’abord la durée, on te montre où elle tient.</p>;
  if (read.data === undefined)
    return read.isError ? (
      <div className="at-line">
        <p className="ah-muted">Ses créneaux ne s’ouvrent pas.</p>
        <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={() => void read.refetch()}>
          Réessayer
        </button>
      </div>
    ) : (
      <p className="ah-muted" role="status">
        On regarde où {minutesWords(minutes)} tiennent…
      </p>
    );
  if (!read.data.set)
    return (
      <p className="ah-muted">
        L’agence n’a pas encore réglé ses cams : aucun créneau ne peut lui être demandé pour l’instant.
      </p>
    );
  if (read.data.days.length === 0)
    return (
      <p className="ah-muted">
        {name} n’a pas {minutesWords(minutes)} de libre d’affilée ces prochains jours. Propose-lui plus court.
      </p>
    );
  const [first] = read.data.days;
  const elsewhere = first !== undefined && clockAt(first.from, zone) !== clockAt(first.from, readerZone());
  return (
    <>
      {elsewhere ? <p className="ah-muted">À l’heure de {name}, celle que tu donnes au fan.</p> : null}
      <SlotDays days={read.data.days} value={value} zone={zone} now={now} onChange={onChange} />
    </>
  );
}
