import type { LyahOverview, LyahPeriod } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { useLyahOverview } from './api';
import {
  bestNightWord,
  conversationsWord,
  creatorsWord,
  cutsWord,
  fans,
  GIVE,
  healthLine,
  keptWord,
  neverWorked,
  nightLabel,
  nightParts,
  nightRows,
  nightTitle,
  PERIODS,
  RESPONDER_LABELS,
  RESPONDER_ORDER,
  ratioText,
  responderTotal,
  salesQuay,
  shares,
  teamWord,
} from './view';

import { CAUSE_LABELS } from '@/agent/causes';
import { useCreators } from '@/creators/api';
import { useCreatorsOverview } from '@/creators/overview/api';
import { useLyahCuts } from '@/lyah/cuts/api';
import { creatorToJudge, cutCodeLines, judgedText } from '@/lyah/cuts/model';
import { Dig } from '@/screens/dashboard/agency/Dig';
import { MissingLink } from '@/screens/dashboard/agency/LyahBand';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { lyahLinesOf, type CreatorLine } from '@/screens/dashboard/agency/creator-lines';
import { missingCount, missingOf, missingThing } from '@/screens/dashboard/agency/lyah-band';
import { pillarLines, stoppedOf, TONE_CLASS, type StoppedLyah } from '@/screens/dashboard/agency/lyah-today';
import { euros, frNumber, shortEuros } from '@/screens/dashboard/agency/view';
import { CountUp } from '@/screens/dashboard/parts';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';
import { Columns, Meter } from '@/shell/figures/figures';
import { Quay, QuaySign } from '@/shell/figures/quay/Quay';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './lyah-overview.css';

/** The nights are cut in the reader's clock: the server gives instants, the screen says the evening they start. */
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const AGENT = 'var(--nv-agent)';
const INK = 'var(--nv-data-1)';

/**
 * Lyah › Aperçu as « Le canal » draws it (maquette validée par Charles le 22/12): before her first night, her name on
 * the water and what she lacks to start; then what she sold, her sales as the one lit curve, her five lights, who
 * answers the fans now and why she hands over. The rest folds under « Pour creuser ». The owner's alone. Read only.
 */
export function LyahOverviewPage(): JSX.Element {
  const [period, setPeriod] = useState<LyahPeriod>('week');
  const overview = useLyahOverview(period);
  const cuts = useLyahCuts(period);
  const tip = useFloatingTip();
  // What she does for each creator, as the menu's pill and the Dashboard say it: while she runs for none, no light
  // says green that nobody waits for her (recette finale 12/12, RF-10).
  const cards = useCreatorsOverview();
  const creators = useCreators();
  const lines = lyahLinesOf(cards.data, creators.data, new Date());
  const stopped = stoppedOf(lines);
  if (overview.isPending || cards.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={2} height={372} />
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  if (overview.isError) return <Failure onRetry={() => void overview.refetch()} />;
  const data = overview.data;
  if (stopped !== null && neverWorked(data))
    return (
      <div className="lyo">
        <QuaySign name="Lyah">
          <Lacks lines={lines} stopped={stopped} />
        </QuaySign>
        <Who data={data} />
        <p className="lyo-quiet">Ses ventes, son coût et ses notes s’affichent dès sa première nuit.</p>
      </div>
    );
  return (
    <div className="lyo">
      <Sold data={data} period={period} onPeriod={setPeriod} />
      {stopped === null ? null : <Lacks lines={lines} stopped={stopped} />}
      <Lights data={data} stopped={stopped} />
      <div className="lyo-pair">
        <Who data={data} />
        <Handoffs data={data} />
      </div>
      <Deeper data={data} cuts={cuts} lines={lines} tip={tip} />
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

/** What she sold over the period, in ink, and what it cost, over her sales in her violet neon. */
function Sold({
  data,
  period,
  onPeriod,
}: {
  data: LyahOverview;
  period: LyahPeriod;
  onPeriod: (period: LyahPeriod) => void;
}): JSX.Element {
  const { summary } = data;
  const kept = keptWord(summary);
  const quay = salesQuay(data, ZONE);
  return (
    <Quay
      {...quay.drawing}
      before={null}
      format={euros}
      tone="agent"
      phone="bleed"
      more={(index) => {
        const night = quay.nights[index];
        return night === undefined
          ? []
          : [
              ['Cette nuit-là', euros(night.salesMinor)],
              ['Coût IA', euros(night.aiCostMinor)],
            ];
      }}
    >
      <div className="lyo-sold">
        <div className="lyo-sold__figure">
          <h2 className="nv-h3 lyo-sold__title">
            <LyahName /> <span className="lyo-sold__what">a vendu</span>
          </h2>
          <CountUp className="lyo-sold__value" value={summary.salesMinor} format={wholeEuros} />
        </div>
        <div className="lyo-sold__facts">
          <PeriodChoice period={period} onPeriod={onPeriod} />
          <p>
            <b>{kept.cost}</b>
            {kept.kept}
          </p>
          <p>{conversationsWord(summary.conversations)}</p>
        </div>
      </div>
    </Quay>
  );
}

/** What she waits for, a line each with its gesture, the first one lit; a pause or an outage says itself alone. */
function Lacks({ lines, stopped }: { lines: readonly CreatorLine[]; stopped: StoppedLyah }): JSX.Element {
  const missing = missingOf(lines);
  return (
    <section className="nv-plate lyo-lacks" aria-labelledby="lyo-lacks-title">
      <h2 className="nv-h3" id="lyo-lacks-title">
        {missing.length === 0 ? stopped.text : `${missingCount(missing)} pour prendre la nuit`}
      </h2>
      {missing.length === 0 ? null : (
        <ul className="lyo-lacks__list">
          {missing.map((one, i) => {
            const thing = missingThing(one);
            const verb = GIVE[one.what];
            return (
              <li key={`${one.creatorId} ${one.what}`} className="lyo-lacks__line">
                <span>{thing}</span>
                <MissingLink
                  missing={one}
                  className={`nv-btn ${i === 0 ? 'nv-btn--neon' : 'nv-btn--soft'} lyo-lacks__act`}
                  label={`${verb} : ${thing}`}
                >
                  {verb}
                </MissingLink>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Who answers the period's fans now; nobody is the one to act on, in the urgencies' red. */
function Who({ data }: { data: LyahOverview }): JSX.Element {
  const { responders } = data;
  const alone = responders.nobody;
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-who-title">
      <h2 className="nv-h3" id="lyo-who-title">
        Qui répond maintenant
      </h2>
      {responderTotal(responders) === 0 ? (
        <p className="lyo-quiet">Aucun fan n’a écrit sur la période.</p>
      ) : (
        <>
          <dl className="lyo-who">
            {RESPONDER_ORDER.map((key) => (
              <div key={key} data-who={key} data-some={responders[key] > 0 ? 'yes' : 'no'}>
                <dt>{RESPONDER_LABELS[key]}</dt>
                <dd className="nv-num">{frNumber(responders[key])}</dd>
              </div>
            ))}
          </dl>
          <Link to="/suivi" className="nv-btn nv-btn--soft nv-btn--sm lyo-who__act">
            {alone === 0
              ? 'Ouvrir Messages'
              : alone === 1
                ? 'Voir le fan sans personne'
                : `Voir les ${frNumber(alone)} fans sans personne`}
          </Link>
        </>
      )}
    </section>
  );
}

/** Her five lights: five plates on a computer, one plate of five lines on a phone. */
function Lights({ data, stopped }: { data: LyahOverview; stopped: StoppedLyah | null }): JSX.Element {
  return (
    <ul className="lyo-lights" aria-label="Ses cinq voyants">
      {pillarLines(data.summary.pillars, data.summary.conversations > 0, stopped).map((line) => (
        <li key={line.key} className="lyo-light" data-read={line.tone === null ? 'no' : 'yes'}>
          <span className="lyo-light__label">
            <span
              className={`nv-dot${line.tone === null ? '' : ` ${TONE_CLASS[line.tone]}`}`}
              aria-hidden="true"
            />
            {line.label}
          </span>
          <span className="lyo-light__value nv-num">{line.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Everything else, each on one line that already answers, opened on demand. */
function Deeper({
  data,
  cuts,
  lines,
  tip,
}: {
  data: LyahOverview;
  cuts: ReturnType<typeof useLyahCuts>;
  lines: readonly CreatorLine[];
  tip: FloatingTip;
}): JSX.Element {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-deeper-title">
      <h2 className="nv-h3" id="lyo-deeper-title">
        Pour creuser
      </h2>
      <Dig
        opened={opened}
        onToggle={(key, open) => {
          setOpened((before) => {
            const next = new Set(before);
            if (open) next.add(key);
            else next.delete(key);
            return next;
          });
        }}
        items={[
          {
            key: 'nuits',
            title: 'Nuit par nuit',
            answer: bestNightWord(data.nights, ZONE),
            silent: 'ses nuits',
            body: () => <Nights data={data} tip={tip} />,
          },
          {
            key: 'creatrices',
            title: 'Par créatrice',
            answer: creatorsWord(data.creators),
            silent: 'ses créatrices',
            body: () => <Creators data={data} lines={lines} />,
          },
          {
            key: 'equipe',
            title: 'Face aux chatteurs',
            answer: teamWord(data.team),
            silent: 'son travail face aux chatteurs',
            body: () => <Team data={data} />,
          },
          {
            key: 'coupures',
            title: 'Ses coupures',
            answer: cuts.isError ? 'lecture impossible' : cutsWord(cuts.data?.byCode),
            silent: 'ses coupures',
            body: () => <CutCounts cuts={cuts} />,
          },
          {
            key: 'sante',
            title: 'Santé technique',
            answer: healthLine(data.health),
            silent: 'sa santé technique',
            body: () => <Health data={data} tip={tip} />,
          },
        ]}
      />
    </section>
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
    <div className="lyo-card">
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
    </div>
  );
}

/** Why she handed conversations over, most frequent first. */
function Handoffs({ data }: { data: LyahOverview }): JSX.Element {
  return (
    <section className="nv-plate nv-plate--pad lyo-card" aria-labelledby="lyo-handoffs-title">
      <h2 className="nv-h3" id="lyo-handoffs-title">
        Pourquoi elle passe la main
      </h2>
      {data.handoffs.length === 0 ? (
        <p className="lyo-quiet">Aucun passage de main sur la période.</p>
      ) : (
        <ul className="lyo-why">
          {data.handoffs.map((one) => (
            <li key={one.cause} className="lyo-why__line">
              <span>{CAUSE_LABELS[one.cause]}</span>
              <span className="nv-num">{frNumber(one.count)}</span>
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
function CutCounts({ cuts }: { cuts: ReturnType<typeof useLyahCuts> }): JSX.Element {
  if (cuts.data === undefined) return <Failure inline onRetry={() => void cuts.refetch()} />;
  const lines = cutCodeLines(cuts.data.byCode);
  const most = Math.max(1, ...lines.map((one) => one.cuts));
  const toJudge = creatorToJudge(cuts.data.cuts, new Date());
  return (
    <div className="lyo-card">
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
      <Link
        to="/lyah/a-relire"
        search={toJudge === null ? {} : { creatrice: toJudge }}
        className="nv-btn nv-btn--plain nv-btn--sm lyo-card__go"
      >
        Juger dans À relire
        <Icon name="next" />
      </Link>
    </div>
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
    <div className="lyo-card">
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
    </div>
  );
}

/** One line per creator, the most sold first. */
function Creators({ data, lines }: { data: LyahOverview; lines: readonly CreatorLine[] }): JSX.Element {
  const words = new Map(lines.map((line) => [line.creatorId, line.lyah] as const));
  return (
    <div className="lyo-card">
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
    </div>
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
  );
}
