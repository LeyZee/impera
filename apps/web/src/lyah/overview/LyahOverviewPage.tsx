import type { LyahOverview, LyahPeriod } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { useLyahOverview } from './api';
import {
  fans,
  healthLine,
  nightLabel,
  nightParts,
  nightRows,
  nightTitle,
  PERIODS,
  RESPONDER_LABELS,
  RESPONDER_ORDER,
  ratioText,
  responderTotal,
  shares,
} from './view';

import { CAUSE_LABELS } from '@/agent/causes';
import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { useLyahCuts } from '@/lyah/cuts/api';
import { creatorToJudge, cutCodeLines, judgedText } from '@/lyah/cuts/model';
import { lyahLinesOf, type CreatorLine } from '@/screens/dashboard/agency/creator-lines';
import {
  moodOf,
  pillarLines,
  stoppedOf,
  stoppedVerdict,
  TONE_CLASS,
  type StoppedLyah,
} from '@/screens/dashboard/agency/lyah-today';
import { euros, frNumber, shortEuros } from '@/screens/dashboard/agency/view';
import { Chevron } from '@/screens/dashboard/parts';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Columns, Meter, Spark } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { LyahMascot } from '@/shell/mascot/LyahMascot';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './lyah-overview.css';

/** The nights are cut in the reader's clock: the server gives instants, the screen says the evening they start. */
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const AGENT = 'var(--nv-agent)';
const INK = 'var(--nv-data-1)';

/**
 * Lyah › Aperçu (maquette « moniteur de Lyah », « ok maquette moniteur », Charles 06/12): how she does over a night,
 * 7 or 30, at a glance. Her face and the server's verdict first, who answers the fans now, her five lights, her
 * nights (sales in ink, the AI's cost hatched in her violet), why she handed over, her against the chatters, each
 * creator, and the last 24 hours of calls. The owner's alone, as the route is. Read only.
 */
export function LyahOverviewPage(): JSX.Element {
  const [period, setPeriod] = useState<LyahPeriod>('night');
  const overview = useLyahOverview(period);
  const tip = useFloatingTip();
  // What she does for each creator, as the menu's pill and the Dashboard say it: while she runs for none, no light
  // says green that nobody waits for her (recette finale 12/12, RF-10).
  const cards = useCreatorsOverview();
  const creators = useCreators();
  const lines = lyahLinesOf(cards.data, creators.data, new Date());
  const stopped = stoppedOf(lines);
  if (overview.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={2} />
        <SkeletonCard lines={5} height={280} />
      </Skeleton>
    );
  if (overview.isError) return <Failure onRetry={() => void overview.refetch()} />;
  const data = overview.data;
  return (
    <div className="lyo">
      <Verdict data={data} stopped={stopped} period={period} onPeriod={setPeriod} />
      <Lights data={data} stopped={stopped} />
      <Nights data={data} tip={tip} />
      <div className="lyo-pair">
        <Handoffs data={data} />
        <Team data={data} />
      </div>
      <CutCounts period={period} />
      <Creators data={data} lines={lines} />
      <Health data={data} tip={tip} />
      {tip.element}
    </div>
  );
}

function PeriodChoice({
  period,
  onPeriod,
}: {
  period: LyahPeriod;
  onPeriod: (period: LyahPeriod) => void;
}): JSX.Element {
  const group = useRef<HTMLDivElement>(null);
  const at = PERIODS.findIndex((one) => one.value === period);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = PERIODS[(at + step + PERIODS.length) % PERIODS.length];
    if (next === undefined) return;
    onPeriod(next.value);
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div
      ref={group}
      className="nv-seg lyo-period"
      role="radiogroup"
      aria-label="Période"
      style={{ '--nv-seg-count': PERIODS.length, '--nv-seg-index': at }}
      onKeyDown={onKeyDown}
    >
      <span className="nv-seg__thumb" aria-hidden="true" />
      {PERIODS.map((one) => (
        <button
          key={one.value}
          type="button"
          role="radio"
          className="nv-seg__opt"
          data-value={one.value}
          aria-checked={one.value === period}
          tabIndex={one.value === period ? 0 : -1}
          onClick={() => {
            onPeriod(one.value);
          }}
        >
          {one.label}
        </button>
      ))}
    </div>
  );
}

/** Her face, large, its mood following the lights (Charles 06/12), the server's sentence, and who answers now. */
function Verdict({
  data,
  stopped,
  period,
  onPeriod,
}: {
  data: LyahOverview;
  /** She runs for no creator: her state says itself in place of the night's sentence, in its colour. */
  stopped: StoppedLyah | null;
  period: LyahPeriod;
  onPeriod: (period: LyahPeriod) => void;
}): JSX.Element {
  const { summary, responders } = data;
  const total = responderTotal(responders);
  const verdict =
    stopped === null
      ? {
          tone: summary.state,
          text: summary.headline,
          mood: moodOf(summary.state),
          calm: summary.state === 'ok',
        }
      : stoppedVerdict(stopped);
  return (
    <section className="nv-plate nv-plate--pad lyo-verdict" aria-labelledby="lyo-verdict-title">
      {/* Decoration: the sentence beside her says her state. Shown whatever « Visage de Lyah » says (06/12). */}
      <LyahMascot mood={verdict.mood} calm={verdict.calm} className="lyo-verdict__face" />
      <div className="lyo-verdict__body">
        <h2 className="nv-h2 lyo-verdict__headline" id="lyo-verdict-title">
          <span
            className={`nv-dot${verdict.tone === null ? '' : ` ${TONE_CLASS[verdict.tone]}`}`}
            aria-hidden="true"
          />
          {verdict.text}
        </h2>
        <dl className="lyo-verdict__figs">
          <div>
            <dt>Conversations</dt>
            <dd className="nv-num">{frNumber(summary.conversations)}</dd>
          </div>
          <div>
            <dt>Ventes de Lyah</dt>
            <dd className="nv-num">{euros(summary.salesMinor)}</dd>
          </div>
          <div>
            <dt>Coût IA</dt>
            <dd className="nv-num">{euros(summary.aiCostMinor)}</dd>
          </div>
          <div>
            <dt>Rendement</dt>
            <dd className="nv-num">{ratioText(summary.salesPerAiEuro)}</dd>
          </div>
        </dl>
        <div className="lyo-who" aria-label="Qui répond maintenant aux fans de la période">
          <span className="lyo-who__title">Qui répond maintenant</span>
          {total === 0 ? (
            <span className="lyo-who__none">Aucun fan n’a écrit sur la période.</span>
          ) : (
            <ul className="lyo-who__list">
              {RESPONDER_ORDER.map((key) => (
                <li key={key} className="lyo-who__item" data-who={key}>
                  <span className="lyo-who__label">{RESPONDER_LABELS[key]}</span>
                  <span className="nv-num">{fans(responders[key])}</span>
                </li>
              ))}
            </ul>
          )}
          {responders.nobody > 0 ? (
            <Link to="/suivi" className="nv-btn nv-btn--plain nv-btn--sm lyo-who__act">
              Voir qui attend
              <Chevron className="lyo-chev" />
            </Link>
          ) : null}
        </div>
      </div>
      <PeriodChoice period={period} onPeriod={onPeriod} />
    </section>
  );
}

/** Her five lights; Vend and Rentable carry their nights' curve, the others have no series yet. */
function Lights({ data, stopped }: { data: LyahOverview; stopped: StoppedLyah | null }): JSX.Element {
  const lines = pillarLines(data.summary.pillars, data.summary.conversations > 0, stopped);
  const sales = data.nights.map((night) => night.salesMinor);
  const ratios = data.nights.map((night) =>
    night.aiCostMinor === 0 ? 0 : night.salesMinor / night.aiCostMinor,
  );
  const curve: Partial<Record<string, readonly number[]>> = { sells: sales, profitable: ratios };
  return (
    <ul className="lyo-lights" aria-label="Ses cinq voyants">
      {lines.map((line, i) => {
        const values = curve[line.key];
        return (
          <li
            key={line.key}
            className="nv-plate nv-plate--pad lyo-light nv-enter"
            style={{ '--nv-i': i }}
            data-read={line.tone === null ? 'no' : 'yes'}
          >
            <span className="lyo-light__label">
              <span
                className={`nv-dot${line.tone === null ? '' : ` ${TONE_CLASS[line.tone]}`}`}
                aria-hidden="true"
              />
              {line.label}
            </span>
            <span className="lyo-light__value nv-num">{line.value}</span>
            {values === undefined || line.tone === null ? null : (
              <Spark values={values} tone="up" colour={line.key === 'sells' ? INK : AGENT} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The steps of an axis above zero, `niceTicks`' own count. */
const AXIS_STEPS = 4;

/** Her nights: one column each, the AI's cost hatched in violet at the foot, the rest of her sales in ink above. */
function Nights({ data, tip }: { data: LyahOverview; tip: FloatingTip }): JSX.Element {
  // Never under a euro a step: on empty nights the axis read « 0 € » five times (Design, 12/12).
  const highest = Math.max(
    AXIS_STEPS * 100,
    ...data.nights.map((night) => Math.max(night.salesMinor, night.aiCostMinor)),
  );
  const ticks = niceTicks(highest);
  const top = ticks.at(-1) ?? highest;
  const every = data.nights.length > 14 ? 5 : 2;
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-nights-title">
      <header className="lyo-card__head">
        <h2 className="nv-h3" id="lyo-nights-title">
          Ventes et coût, nuit par nuit
        </h2>
        <ul className="nv-keys lyo-legend" aria-hidden="true">
          <li>
            <span className="nv-key" style={{ '--_c': INK }} />
            Ventes de Lyah
          </li>
          <li>
            <span className="nv-key lyo-key--hatched" style={{ '--_c': AGENT }} />
            dont coût IA
          </li>
          {data.nights.some((night) => night.capHit) ? (
            <li>
              <span className="lyo-cap" />
              plafond atteint
            </li>
          ) : null}
        </ul>
      </header>
      <div className="lyo-nights">
        <Columns
          label={`Ventes de Lyah et coût de l’IA sur ${String(data.nights.length)} nuits : flèches pour passer d’une nuit à l’autre`}
          top={top}
          ticks={ticks.map((value) => ({ value, text: shortEuros(value) }))}
          columns={data.nights.map((night, i) => {
            const title = nightTitle(night.from, ZONE);
            const last = i === data.nights.length - 1;
            return {
              key: night.from,
              label: last
                ? 'ce soir'
                : (data.nights.length - 1 - i) % every === 0
                  ? nightLabel(night.from, ZONE)
                  : '',
              says: `${title} : ${euros(night.salesMinor)} vendus, ${euros(night.aiCostMinor)} d’IA${night.capHit ? ', plafond atteint' : ''}`,
              parts: nightParts(night).map((part) => ({
                ...part,
                colour: part.key === 'cost' ? AGENT : INK,
              })),
              handlers: tip.bind(
                { title: last ? `${title} (en cours)` : title, rows: nightRows(night) },
                // Beside the night, inside the card: over it, the tip covered the legend and the lights (Design 11/12).
                { beside: true },
              ),
            };
          })}
        />
        <ol className="lyo-caps" aria-hidden="true" style={{ '--_n': data.nights.length }}>
          {data.nights.map((night) => (
            <li key={night.from}>{night.capHit ? <span className="lyo-cap" /> : null}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Why she handed conversations over, most frequent first, as bars against the most frequent. */
function Handoffs({ data }: { data: LyahOverview }): JSX.Element {
  const most = Math.max(1, ...data.handoffs.map((one) => one.count));
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-handoffs-title">
      <h2 className="nv-h3" id="lyo-handoffs-title">
        Pourquoi elle passe la main
      </h2>
      {data.handoffs.length === 0 ? (
        <p className="lyo-quiet">Aucun passage de main sur la période.</p>
      ) : (
        <ul className="lyo-bars">
          {data.handoffs.map((one, i) => (
            <li key={one.cause} className="lyo-bar" style={{ '--nv-i': i }}>
              <span className="lyo-bar__label">{CAUSE_LABELS[one.cause]}</span>
              <Meter percent={(one.count / most) * 100} colour={AGENT} />
              <span className="lyo-bar__value nv-num">{frNumber(one.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Her cuts by guard over the period (ADR 0193 § 2): what the code cut most, and how many of them the owner judged
 * « bête » in À relire. A guard often dumb is one to tighten.
 */
function CutCounts({ period }: { period: LyahPeriod }): JSX.Element | null {
  const cuts = useLyahCuts(period);
  // Its own read: while it loads or fails, the rest of the page stands and this card holds its place.
  if (cuts.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  if (cuts.isError)
    return (
      <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-cuts-title">
        <h2 className="nv-h3" id="lyo-cuts-title">
          Ses coupures, par garde
        </h2>
        <Failure inline onRetry={() => void cuts.refetch()} />
      </section>
    );
  const lines = cutCodeLines(cuts.data.byCode);
  const most = Math.max(1, ...lines.map((one) => one.cuts));
  const toJudge = creatorToJudge(cuts.data.cuts, new Date());
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-cuts-title">
      <div className="lyo-card__head">
        <h2 className="nv-h3" id="lyo-cuts-title">
          Ses coupures, par garde
        </h2>
        <Link
          to="/lyah/a-relire"
          search={toJudge === null ? {} : { creatrice: toJudge }}
          className="nv-btn nv-btn--plain nv-btn--sm lyo-card__go"
        >
          Juger dans À relire
          <Icon name="next" />
        </Link>
      </div>
      {lines.length === 0 ? (
        <p className="lyo-quiet">Aucune coupure sur la période.</p>
      ) : (
        <ul className="lyo-bars">
          {lines.map((one, i) => {
            const judged = judgedText(one);
            return (
              <li key={one.code} className="lyo-bar" style={{ '--nv-i': i }}>
                <span className="lyo-bar__label">
                  {one.label}
                  {judged === null ? null : <span className="lyo-bar__note">{judged}</span>}
                </span>
                <Meter percent={(one.cuts / most) * 100} colour={AGENT} />
                <span className="lyo-bar__value nv-num">{frNumber(one.cuts)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Her against the chatters over the period, per conversation and per euro sold. */
function Team({ data }: { data: LyahOverview }): JSX.Element {
  const { ai, human } = data.team;
  const rows = [
    {
      key: 'conversations',
      label: 'Conversations',
      ai: ai.conversations,
      human: human.conversations,
      text: frNumber,
    },
    { key: 'sales', label: 'Ventes', ai: ai.salesMinor, human: human.salesMinor, text: euros },
  ];
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-team-title">
      <h2 className="nv-h3" id="lyo-team-title">
        Lyah face aux chatteurs
      </h2>
      <ul className="lyo-team">
        {rows.map((row) => {
          const [lyah] = shares(row.ai, row.human);
          return (
            <li key={row.key} className="lyo-team__row">
              <span className="lyo-team__label">{row.label}</span>
              {/* Lyah's share in her violet; the rest of the track is the chatters'. */}
              <Meter percent={lyah * 100} colour={AGENT} />
              <span className="lyo-team__figs">
                <span className="lyo-team__fig lyo-team__fig--lyah">
                  Lyah <b className="nv-num">{row.text(row.ai)}</b>
                </span>
                <span className="lyo-team__fig">
                  Chatteurs <b className="nv-num">{row.text(row.human)}</b>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One line per creator, the most sold first. */
function Creators({ data, lines }: { data: LyahOverview; lines: readonly CreatorLine[] }): JSX.Element {
  const words = new Map(lines.map((line) => [line.creatorId, line.lyah] as const));
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-creators-title">
      <h2 className="nv-h3" id="lyo-creators-title">
        Par créatrice
      </h2>
      {data.creators.length === 0 ? (
        <p className="lyo-quiet">Aucune créatrice pour l’instant.</p>
      ) : (
        <ul className="nv-list lyo-creators">
          {data.creators.map((line) => (
            <li key={line.creatorId} className="lyo-creator">
              <Avatar kind="creator" name={line.name} size={32} />
              <span className="lyo-creator__name">{line.name}</span>
              <span className="lyo-creator__fig">
                <span className="lyo-creator__k">Conversations</span>
                <b className="nv-num">{frNumber(line.conversations)}</b>
              </span>
              <span className="lyo-creator__fig">
                <span className="lyo-creator__k">Ventes</span>
                <b className="nv-num">{euros(line.salesMinor)}</b>
              </span>
              <span className="lyo-creator__fig">
                <span className="lyo-creator__k">Coût IA</span>
                <b className="nv-num">{euros(line.aiCostMinor)}</b>
              </span>
              <span className="lyo-creator__fig">
                <span className="lyo-creator__k">Rendement</span>
                <b className="nv-num">{ratioText(line.salesPerAiEuro)}</b>
              </span>
              <CreatorWait waiting={line.fansWaiting} word={words.get(line.creatorId) ?? null} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Who waits for Lyah with this creator; while she does not run for her, why (« En attente de scripts »), in amber, red
 * when nothing reaches her fans (« Session Reveal expirée »), never « personne n'attend Lyah » (recette finale 12/12).
 */
function CreatorWait({ waiting, word }: { waiting: number; word: CreatorLine['lyah'] }): JSX.Element {
  if (word !== null && word.tone !== 'ok')
    return (
      <span
        className="lyo-creator__wait"
        data-waiting={word.tone === 'calm' ? 'no' : 'yes'}
        data-tone={word.tone === 'bad' ? 'bad' : undefined}
      >
        {word.text}
      </span>
    );
  return (
    <span className="lyo-creator__wait" data-waiting={waiting > 0 ? 'yes' : 'no'}>
      {waiting === 0 ? 'personne n’attend Lyah' : `${fans(waiting)} attendent Lyah`}
    </span>
  );
}

/** The last 24 hours of calls to the AI, one column per hour; its failures and fallback said in the tip. */
function Health({ data, tip }: { data: LyahOverview; tip: FloatingTip }): JSX.Element {
  // Never under one call a step: a call is never cut in quarters.
  const highest = Math.max(AXIS_STEPS, ...data.health.map((hour) => hour.calls));
  const ticks = niceTicks(highest);
  const top = ticks.at(-1) ?? highest;
  const hour = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', timeZone: ZONE });
  return (
    <details className="nv-plate nv-disclosure lyo-health">
      <summary>
        <span className="nv-disclosure__title">Santé technique, 24 heures</span>
        <span className="nv-disclosure__sum">{healthLine(data.health)}</span>
      </summary>
      <div className="lyo-health__body">
        <Columns
          label="Appels à l’IA heure par heure sur 24 heures : flèches pour passer d’une heure à l’autre"
          top={top}
          ticks={ticks.map((value) => ({ value, text: frNumber(value) }))}
          columns={data.health.map((one, i) => {
            const at = hour.format(new Date(one.from));
            return {
              key: one.from,
              label: i % 6 === 0 ? at : '',
              says: `${at} : ${frNumber(one.calls)} appels, ${frNumber(one.failed)} en échec, ${frNumber(one.fallback)} en secours`,
              parts: [{ key: 'calls', colour: AGENT, value: one.calls }],
              handlers: tip.bind(
                {
                  title: at,
                  rows: [
                    ['Appels', frNumber(one.calls)],
                    ['En échec', frNumber(one.failed)],
                    ['Modèle de secours', frNumber(one.fallback)],
                  ],
                },
                { beside: true },
              ),
            };
          })}
        />
      </div>
    </details>
  );
}
