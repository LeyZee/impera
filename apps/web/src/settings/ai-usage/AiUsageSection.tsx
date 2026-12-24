import type { AiCreditProvider, AiCredits, AiUsage, AiUsageVoice } from '@impera/contracts';
import { niceTicks, placeSegmentThumb } from '@impera/design-system';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { CreditDialog, EntriesList } from './CreditDialog';
import { Forecast, forecastEur, monthName, shareText, Verdict } from './Forecast';
import { simulatedMonth, Simulator, SIMULATOR_TRAFFIC } from './Simulator';
import { useAiUsage } from './api';
import {
  axisEur,
  capNote,
  capShare,
  countText,
  CREDIT_TONE,
  CONSOLE_URL,
  creditText,
  dayColumns,
  eurText,
  hourColumns,
  modelSlices,
  PROVIDERS,
  providerLabel,
  refusedText,
  runwayShare,
  runwayShort,
  runwayText,
  shareOf,
  sinceText,
  USAGE_HINT,
  useSlices,
  charactersText,
  VOICE_WORD,
  VOICE_FREE_NOTE,
  voiceDetail,
  voiceLeft,
  voiceNotes,
  voiceRunway,
  voiceShare,
  voiceTone,
  type Column,
  type Slice,
} from './view';
import '@/screens/dashboard/dashboard.css';
import '@/screens/dashboard/agency/agency.css';
import './ai-usage.css';

import { OTHER } from '@/screens/dashboard/agency/view';
import { Fold } from '@/shell/Fold';
import { Answer } from '@/shell/answer/Answer';
import { Columns, Donut, Ring } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip, type TipContent } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

/*
 * Lyah › Coût (ADR 0091): what the AI costs, live, and when to recharge. Every figure is the server's,
 * read in the journal of calls; the credits are the ledger the owner keeps, counted down call by call. No call to a
 * provider from this screen.
 */

const STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Far from the cap is in ink; near it amber, at it red: it is the figure that stops her. */
const CAP_COLOUR: Readonly<Record<AiUsage['today']['state'], string>> = {
  ok: 'var(--nv-ink)',
  alert: 'var(--nv-warning)',
  reached: 'var(--nv-danger)',
};

/** What it costs this month, in big, and its days beside: where a day went over is a column, not a paragraph. */
function Month({ usage, tip }: { usage: AiUsage; tip: FloatingTip }): JSX.Element {
  const { pace, forecast } = usage;
  const month = usage.today.day.slice(0, 7);
  const days = dayColumns(usage).filter((column) => column.key.startsWith(month));
  const top = Math.max(0, ...days.map((day) => day.eur));
  // One forecast on the screen: the one its fold details, the plain pace until it exists.
  const ends = forecast?.thisMonth.realistic ?? pace.monthForecastEur;
  const sales = forecast?.sales ?? null;
  return (
    <Answer
      label={`Dépensé en ${monthName(month)}`}
      value={forecastEur(pace.monthEur)}
      beside={
        top <= 0 ? null : (
          <div className="cia-days">
            <Columns
              label={`Dépense de ${monthName(month)} jour par jour, au plus ${eurText(top)} : flèches pour passer d’un jour à l’autre`}
              top={top}
              ticks={[]}
              columns={days.map((day, i) => ({
                key: day.key,
                label: i % 7 === 0 ? String(i + 1) : '',
                says: `${day.title} : ${eurText(day.eur)}, ${countText(day.calls)} appels`,
                parts: [{ key: 'spent', colour: 'var(--nv-mean-lyah)', value: day.eur }],
                handlers: tip.bind({
                  title: day.title,
                  rows: [
                    ['Dépensé', eurText(day.eur)],
                    ['Appels', countText(day.calls)],
                  ],
                }),
              }))}
            />
          </div>
        )
      }
    >
      {ends === null ? (
        'La prévision arrive après une première journée complète.'
      ) : (
        <>
          Autour de <b>{forecastEur(ends)}</b> à la fin du mois
          {sales === null || sales.thisMonthEur === 0
            ? '.'
            : `, soit ${shareText(ends / sales.thisMonthEur)} des ventes prévues.`}
        </>
      )}
      {pace.monthCoveredEur <= 0 ? null : (
        <span className="cia-month__covered">{`${eurText(pace.monthCoveredEur)} couverts par l’abonnement.`}</span>
      )}
    </Answer>
  );
}

/** Today against the cap: the figure that stops the agent, how much room is left, and where to change it. */
function Cap({ usage, now }: { usage: AiUsage; now: Date }): JSX.Element {
  const { today } = usage;
  return (
    <section className="nv-plate cia-cap" data-state={today.state} aria-labelledby="cia-cap-title">
      <h2 className="nv-h3 cia-cap__title" id="cia-cap-title">
        Plafond du jour
      </h2>
      <Ring
        className="cia-cap__ring"
        share={capShare(usage) / 100}
        label={`Aujourd’hui ${eurText(today.eur)} sur un plafond de ${eurText(today.capEur)}`}
        colour={CAP_COLOUR[today.state]}
      >
        {String(Math.round(capShare(usage)))}&nbsp;%
      </Ring>
      <div className="cia-cap__say">
        <p className="cia-cap__value nv-num">{`${eurText(today.eur)} aujourd’hui`}</p>
        <p className="cia-cap__note">{capNote(usage)}</p>
        <p className="cia-cap__note cia-cap__note--quiet">
          {`${countText(today.calls)} appel${today.calls > 1 ? 's' : ''}`}
          {today.failed > 0 ? `, dont ${countText(today.failed)} en erreur` : ''},{' '}
          {sinceText(usage.lastCallAt, now, usage.timeZone)}
        </p>
      </div>
      <Link to="/reglages/modeles-ia" className="nv-btn nv-btn--soft nv-btn--sm cia-cap__act">
        Changer le plafond
      </Link>
    </section>
  );
}

/** The card's small print: the pace and what was spent since the line it counts from. */
function creditDetail(card: AiCredits, usdPerEur: number): string {
  const spent = creditText(card.spentSinceMinor, card.currency);
  if (card.mode === 'subscription') {
    // In euros, as the rest of the screen: the subscription bills nothing per call.
    const eur = card.spentSinceMinor / 100 / (card.currency === 'USD' ? usdPerEur : 1);
    return `${eurText(eur)} de valeur consommée depuis le passage à l’abonnement, à titre indicatif · quota visible dans ${USAGE_HINT[card.provider]}`;
  }
  return card.perDayMinor === null || card.perDayMinor === 0
    ? `${spent} dépensés depuis la dernière saisie`
    : `${creditText(card.perDayMinor, card.currency)} par jour en moyenne · ${spent} dépensés depuis la dernière saisie`;
}

/** What a service's line says without opening it: how long it lasts, or what is wrong, then what is left. */
function ServiceSum({
  tone,
  says,
  left,
  share,
}: {
  tone: 'ok' | 'warn' | 'bad' | 'idle';
  says: string;
  left: string | null;
  /** What is left, 0 to 100; null where nobody can know. */
  share: number | null;
}): JSX.Element {
  return (
    <span className="cia-line" data-tone={tone}>
      <span className="cia-line__says">{says}</span>
      <span className="cia-line__meter" aria-hidden="true">
        {share === null ? null : <span style={{ inlineSize: `${String(share)}%` }} />}
      </span>
      {left === null ? null : <b className="nv-num">{left}</b>}
    </span>
  );
}

/** One provider's credits, on a line; open, how long they last, until when, and the lines they are counted from. */
function CreditLine({
  card,
  usdPerEur,
  onTopUp,
}: {
  card: AiCredits;
  usdPerEur: number;
  onTopUp: (provider: AiCreditProvider) => void;
}): JSX.Element {
  const refused = card.mode === 'credits' && card.quotaRefusedAt !== null;
  const tone = refused ? 'bad' : CREDIT_TONE[card.state];
  return (
    <Fold
      title={providerLabel(card.provider)}
      // An urgency is never folded (nuit-pro.md).
      open={tone === 'bad'}
      sum={
        <ServiceSum
          tone={tone}
          says={runwayShort(card)}
          left={card.mode === 'subscription' ? null : creditText(card.balanceMinor, card.currency)}
          share={card.mode === 'subscription' || card.daysLeft === null ? null : runwayShare(card)}
        />
      }
    >
      <div className="cia-service" data-tone={tone}>
        <p className="cia-service__says">{runwayText(card)}</p>
        {card.mode === 'credits' && card.quotaRefusedAt !== null ? (
          <p className="cia-service__says cia-service__refused">
            Le service refuse les appels faute de crédits depuis {refusedText(card.quotaRefusedAt)} : Lyah
            répond avec son modèle de repli.
          </p>
        ) : null}
        <p className="cia-service__detail">{creditDetail(card, usdPerEur)}</p>
        {refused ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              onTopUp(card.provider);
            }}
          >
            J’ai rechargé
          </button>
        ) : null}
        {card.state === 'quota_reached' ? (
          <a
            className="nv-btn nv-btn--soft nv-btn--sm"
            href={CONSOLE_URL[card.provider]}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ouvrir la console
          </a>
        ) : null}
        <EntriesList card={card} />
      </div>
    </Fold>
  );
}

/**
 * ElevenLabs counts characters, not money (ADR 0091 § 7): the month as its last check read it, a vocal being about a
 * hundred characters. Amber under 10 % left, red at nothing; the free offer is said, never blocked.
 */
function VoiceLine({ voice, now }: { voice: AiUsageVoice; now: Date }): JSX.Element {
  const tone = voiceTone(voice);
  return (
    <Fold
      title="ElevenLabs"
      open={tone === 'bad'}
      sum={
        <ServiceSum
          tone={tone}
          says={tone === 'ok' ? `${charactersText(voiceLeft(voice))} caractères` : VOICE_WORD[tone]}
          left={voiceNotes(voice)}
          share={voiceShare(voice)}
        />
      }
    >
      <div className="cia-service" data-tone={tone}>
        <p className="cia-service__says">{voiceRunway(voice)}</p>
        {voice.plan === 'free' ? (
          <p className="cia-service__says cia-service__plan">{VOICE_FREE_NOTE}</p>
        ) : null}
        <p className="cia-service__detail">{voiceDetail(voice, now)}</p>
      </div>
    </Fold>
  );
}

/** What is left at each service, one line each, and the one gesture: noting a top-up. */
function Services({
  usage,
  onAdd,
  now,
}: {
  usage: AiUsage;
  onAdd: (provider?: AiCreditProvider) => void;
  now: Date;
}): JSX.Element {
  return (
    <section className="nv-plate cia-services" aria-labelledby="cia-services-title">
      <header className="cia-services__head">
        <h2 className="nv-h3 cia-services__title" id="cia-services-title">
          Ce qu’il reste chez chaque service
        </h2>
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          onClick={() => {
            onAdd();
          }}
        >
          Noter une recharge
        </button>
      </header>
      {usage.credits.length === 0 ? (
        <p className="cia-services__none">
          Aucun solde noté. Note ta dernière recharge : chaque appel est ensuite décompté, et tu sais quand
          recharger.
        </p>
      ) : null}
      {usage.credits.map((card) => (
        <CreditLine key={card.provider} card={card} usdPerEur={usage.usdPerEur} onTopUp={onAdd} />
      ))}
      {usage.voice === null ? null : <VoiceLine voice={usage.voice} now={now} />}
    </section>
  );
}

type Span = 'days' | 'hours';
const SPANS: readonly { readonly id: Span; readonly label: string }[] = [
  { id: 'days', label: '30 jours' },
  { id: 'hours', label: 'Aujourd’hui' },
];

/** The two spans of the chart, a segment whose thumb slides, as the Dashboard's periods. */
function SpanControl({ span, onChange }: { span: Span; onChange: (span: Span) => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const index = SPANS.findIndex((s) => s.id === span);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    placeSegmentThumb(
      element,
      index,
      SPANS.length,
      placed.current ? (thumbRef.current ?? undefined) : undefined,
    );
    placed.current = true;
  }, [index]);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = SPANS[(index + step + SPANS.length) % SPANS.length];
    if (next === undefined) return;
    ref.current?.querySelector<HTMLButtonElement>(`[data-span="${next.id}"]`)?.focus();
    onChange(next.id);
  };
  return (
    <div
      className="nv-seg nv-glass nv-glass--thin ins-period"
      role="radiogroup"
      aria-label="Période du graphique"
      ref={ref}
      onKeyDown={onKeyDown}
    >
      <span className="nv-seg__thumb nv-glass nv-glass--thin" ref={thumbRef} aria-hidden="true" />
      {SPANS.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          className="nv-seg__opt"
          data-span={s.id}
          aria-checked={s.id === span}
          tabIndex={s.id === span ? 0 : -1}
          onClick={() => {
            onChange(s.id);
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** The spend day by day (hour by hour today), stacked by service; one stop for the keyboard, the arrows walk. */
function Spend({
  columns,
  tip,
  span,
}: {
  columns: readonly Column[];
  tip: FloatingTip;
  span: Span;
}): JSX.Element {
  const max = Math.max(0, ...columns.map((column) => column.eur));
  const ticks = niceTicks(max, 3);
  const top = ticks[ticks.length - 1] ?? 1;
  const every = columns.length <= 8 ? 1 : columns.length <= 14 ? 3 : columns.length <= 24 ? 4 : 5;
  const used = PROVIDERS.filter((_, p) => columns.some((column) => (column.parts[p] ?? 0) > 0));
  const anyCovered = columns.some((column) => column.coveredEur > 0);
  if (max <= 0) {
    // Calls that cost nothing are still calls: « aucun appel » beside « 70 appels » read as a bug (audit UI 21/12).
    const called = columns.some((column) => column.calls > 0);
    const when = span === 'hours' ? 'aujourd’hui pour l’instant' : 'ces 30 derniers jours';
    return (
      <div className="cia-spend">
        <p className="ins-empty">{called ? `Rien de facturé ${when}.` : `Aucun appel ${when}.`}</p>
      </div>
    );
  }
  return (
    <div className="cia-spend">
      {used.length > 0 ? (
        <ul className="nv-keys" aria-label="Légende">
          {used.map((provider) => (
            <li key={provider.key}>
              <span className="nv-key" style={{ '--_c': provider.colour }} aria-hidden="true" />
              {provider.label}
            </li>
          ))}
          {anyCovered ? (
            <li>
              <span className="nv-key cia-key--covered" aria-hidden="true" />
              Hachuré : couvert par l’abonnement
            </li>
          ) : null}
        </ul>
      ) : null}
      <Columns
        label={`Dépense ${span === 'hours' ? 'heure par heure' : 'jour par jour'}, au plus ${eurText(max)} : flèches pour passer d’une colonne à l’autre`}
        top={top}
        ticks={ticks.map((value) => ({ value, text: axisEur(value) }))}
        columns={columns.map((column, i) => ({
          key: column.key,
          label:
            (i % every === 0 && columns.length - 1 - i >= every) || i === columns.length - 1
              ? column.label
              : '',
          says: `${column.title} : ${eurText(column.eur)}${column.coveredEur > 0 ? ` dont ${eurText(column.coveredEur)} couverts par l’abonnement` : ''}, ${countText(column.calls)} appels`,
          parts: column.parts.flatMap((eur, p) => {
            // What was paid, then on top, hatched, what the subscription covered (« ok 0091 chiffres »).
            const covered = Math.min(eur, column.covered[p] ?? 0);
            const colour = PROVIDERS[p]?.colour ?? OTHER;
            const key = PROVIDERS[p]?.key ?? String(p);
            return [
              { key, colour, value: eur - covered },
              { key: `${key}:covered`, colour, value: covered, hatched: true },
            ];
          }),
          handlers: tip.bind(
            {
              title: column.title,
              rows: [
                ...PROVIDERS.map((provider, p) => [provider.label, column.parts[p] ?? 0] as const)
                  .filter(([, eur]) => eur > 0)
                  .map(([label, eur]) => [label, eurText(eur)] as const),
                ['Total', eurText(column.eur)],
                ...(column.coveredEur > 0 ? [['dont abonnement', eurText(column.coveredEur)] as const] : []),
                ['Appels', countText(column.calls)],
              ],
            },
            // Beside the column, inside the card: over it, the tallest column's tip covered the span control.
            { beside: true },
          ),
        }))}
      />
    </div>
  );
}

/** A ring and its legend: a slice lit on hover, focus or touch shows in the middle and in the legend. */
function Split({
  title,
  slices,
  tip,
  empty,
  middle,
  plain = false,
}: {
  title: string;
  slices: readonly Slice[];
  tip: FloatingTip;
  empty: string;
  /** What the hole says while no slice is lit. */
  middle: string;
  /** Inside a line already opened on its name: no card, no title of its own. */
  plain?: boolean;
}): JSX.Element {
  const [lit, setLit] = useState<number | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.eur, 0);
  const litSlice = lit === null ? undefined : slices[lit];
  // One content for the slice and its legend row: the same tip under the mouse, the finger or the keyboard.
  const sliceTip = (slice: Slice | undefined, whole: number): TipContent =>
    slice === undefined
      ? { title: '' }
      : {
          title: slice.label,
          rows: [
            ['Coût', eurText(slice.eur)],
            ['Part', `${String(shareOf(slice.eur, whole))} %`],
          ],
          note: slice.note,
        };
  return (
    <article className={plain ? 'cia-part' : 'nv-plate ins-ring-card'}>
      {plain ? null : <h2 className="nv-h3 ins-card__title">{title}</h2>}
      {total <= 0 ? (
        <p className="ins-empty">{empty}</p>
      ) : (
        <div className="nv-donut-row">
          <Donut
            label={`${title} : ${slices.map((s) => `${s.label} ${String(shareOf(s.eur, total))} %`).join(', ')}`}
            slices={slices.map((slice) => ({ key: slice.key, colour: slice.colour, value: slice.eur }))}
            lit={lit}
            onLit={setLit}
            tip={tip}
            tipOf={(i) => sliceTip(slices[i], total)}
          >
            {litSlice === undefined ? (
              <>
                <b className="nv-donut__value">{forecastEur(total)}</b>
                <span className="nv-donut__sub">{middle}</span>
              </>
            ) : (
              <>
                <b className="nv-donut__value">{String(shareOf(litSlice.eur, total))}&nbsp;%</b>
                <span className="nv-donut__sub">{litSlice.label}</span>
              </>
            )}
          </Donut>
          <ul className="nv-breakdown cia-legend">
            {slices.map((slice, i) => {
              const bound = tip.bind(sliceTip(slice, total));
              return (
                <li key={slice.key}>
                  <button
                    type="button"
                    className={lit === i ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
                    {...bound}
                    onPointerMove={(event) => {
                      if (event.pointerType === 'mouse') setLit(i);
                      bound.onPointerMove(event);
                    }}
                    onPointerLeave={(event) => {
                      if (event.pointerType === 'mouse') setLit(null);
                      bound.onPointerLeave(event);
                    }}
                    onFocus={(event) => {
                      setLit(i);
                      bound.onFocus(event);
                    }}
                    onBlur={() => {
                      setLit(null);
                      bound.onBlur();
                    }}
                  >
                    <span className="nv-key" style={{ '--_c': slice.colour }} aria-hidden="true" />
                    <span className="nv-breakdown__label">{slice.label}</span>
                    <span className="nv-breakdown__value">{eurText(slice.eur)}</span>
                    <span className="nv-breakdown__share">{String(shareOf(slice.eur, total))}&nbsp;%</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}

/** The fold's figure, closed (short: the phone has its title beside it): one creator at the simulator's default traffic with today's model and every line. */
function simulatorSum(usage: AiUsage): string {
  const { simulator } = usage;
  const current = simulator?.models.find((m) => m.current);
  if (simulator === null || current === undefined) return 'après deux semaines de conversations';
  const month = simulatedMonth(
    simulator,
    current,
    SIMULATOR_TRAFFIC[1],
    new Set(['media', 'telegram', 'instagram']),
  );
  return `${forecastEur(month.totalEur)} par mois`;
}

/** Lyah › Coût: the owner's alone (the route sends anyone else to the Playground). */
export function AiUsageSection({ now = () => new Date() }: { now?: () => Date } = {}): JSX.Element {
  const query = useAiUsage();
  const tip = useFloatingTip();
  const [span, setSpan] = useState<Span>('days');
  // The dialog, open for a service (« J’ai rechargé » on its card) or for whichever; null when closed.
  const [adding, setAdding] = useState<{ readonly provider?: AiCreditProvider } | null>(null);

  if (query.data === undefined) {
    return (
      <div className="cia-body">
        {query.isError ? (
          <Failure onRetry={() => void query.refetch()} />
        ) : (
          <div
            className="db-loading nv-plate ins-loading"
            aria-label="Chargement de la consommation"
            role="status"
          />
        )}
      </div>
    );
  }
  const usage = query.data;
  const open = (provider?: AiCreditProvider): void => {
    setAdding(provider === undefined ? {} : { provider });
  };
  const calls = usage.uses.reduce((sum, use) => sum + use.calls, 0);
  return (
    <div className="cia-body">
      <Month usage={usage} tip={tip} />
      {/* Said only when there is something to do: « tout va bien » is what the figure already says. */}
      <Verdict usage={usage} />
      <div className="ins-pair">
        <Split
          title="Où part l’argent"
          slices={useSlices(usage)}
          tip={tip}
          empty={calls > 0 ? 'Rien de facturé ces 30 derniers jours.' : 'Aucun appel ces 30 derniers jours.'}
          middle="en 30 jours"
        />
        <Services usage={usage} onAdd={open} now={now()} />
      </div>
      <Cap usage={usage} now={now()} />
      <section className="nv-plate cia-more" aria-label="Le détail">
        <Fold
          title="La prévision"
          sum={
            usage.forecast === null
              ? 'après une journée complète'
              : `${forecastEur(usage.forecast.nextMonth.realistic)} en ${monthName(usage.forecast.nextMonth.month)}`
          }
        >
          <Forecast forecast={usage.forecast} days={usage.days} today={usage.today.day} tip={tip} />
        </Fold>
        <Fold
          title="Combien coûte une créatrice"
          // Closed only: open, the traffic chosen gives its own figure (Design, 24/12).
          sum={<span className="cia-sim-sum">{simulatorSum(usage)}</span>}
        >
          <Simulator simulator={usage.simulator} forecast={usage.forecast} capEur={usage.today.capEur} />
        </Fold>
        <Fold
          title="Jour par jour, par service"
          sum={usage.pace.perDayEur === null ? undefined : `${eurText(usage.pace.perDayEur)} par jour`}
        >
          <div className="cia-spend__head">
            <SpanControl span={span} onChange={setSpan} />
          </div>
          <Spend
            key={span}
            span={span}
            columns={span === 'days' ? dayColumns(usage) : hourColumns(usage)}
            tip={tip}
          />
        </Fold>
        <Fold title="Par modèle" sum={`${countText(calls)} appel${calls > 1 ? 's' : ''} en 30 jours`}>
          <Split
            title="Par modèle, 30 jours"
            slices={modelSlices(usage)}
            tip={tip}
            empty="Aucun appel facturé."
            middle="en 30 jours"
            plain
          />
        </Fold>
      </section>
      <p className="cia-foot">
        Montants en euros au taux prudent du plafond ({usage.usdPerEur.toLocaleString('fr-FR')} $ pour 1 €) :
        les services facturent en dollars. ElevenLabs compte en caractères : ses vocaux ne sont pas dans ces
        montants.
      </p>
      {tip.element}
      {adding === null ? null : (
        <CreditDialog
          {...(adding.provider !== undefined && { provider: adding.provider })}
          onClose={() => {
            setAdding(null);
          }}
        />
      )}
    </div>
  );
}
