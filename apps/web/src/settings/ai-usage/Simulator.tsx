import { AI_SIMULATOR_DAYS, type AiForecast, type AiSimulator } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { forecastEur, LINE_COLOURS, LINE_LABELS, shareText } from './Forecast';
import { eurText } from './view';

import { Switch } from '@/shell/Switch';
import { Meter } from '@/shell/figures/figures';

/** Traffic to try, conversations a day for one creator (maquette du moniteur, 06/12): choices, not a target. */
export const SIMULATOR_TRAFFIC = [15, 30, 50, 80] as const;
const DAYS_A_MONTH = 30;
/** The band beside the figure, as the forecast's under a week: a model may write longer or shorter than today's. */
const LOW = 0.8;
const HIGH = 1.25;

type Extra = keyof AiSimulator['perCreatorMonthEur'];
const EXTRAS: readonly Extra[] = ['media', 'telegram', 'instagram'];

export interface SimulatedMonth {
  readonly chattingEur: number;
  readonly extras: readonly { readonly line: Extra; readonly eur: number }[];
  readonly totalEur: number;
}

/** One creator's month at `conversations` a day with the model chosen and the lines switched on. */
export function simulatedMonth(
  simulator: AiSimulator,
  model: AiSimulator['models'][number],
  conversations: number,
  on: ReadonlySet<Extra>,
): SimulatedMonth {
  const chattingEur = conversations * model.eurPerConversationDay * DAYS_A_MONTH;
  const extras = EXTRAS.filter((line) => on.has(line)).map((line) => ({
    line,
    eur: simulator.perCreatorMonthEur[line],
  }));
  return { chattingEur, extras, totalEur: chattingEur + extras.reduce((sum, one) => sum + one.eur, 0) };
}

/** What one creator sells a month on average, net of Reveal, among those whose sales were read; null without any. */
function averageSales(forecast: AiForecast | null): number | null {
  const sales = (forecast?.creators ?? []).flatMap((c) =>
    c.salesNextMonthEur === null ? [] : [c.salesNextMonthEur],
  );
  return sales.length === 0 ? null : sales.reduce((sum, eur) => sum + eur, 0) / sales.length;
}

/** A row of bars on one scale: a label, its bar, its figure. */
function Bars({
  title,
  rows,
}: {
  title: string;
  rows: readonly { key: string; label: string; eur: number; colour?: string; strong?: boolean }[];
}): JSX.Element {
  const end = Math.max(0, ...rows.map((r) => r.eur));
  return (
    <article className="cia-part">
      <h3 className="nv-h3 ins-card__title">{title}</h3>
      <ul className="cia-sim-bars">
        {rows.map((r) => (
          <li key={r.key} className={r.strong === true ? 'cia-sim-bar is-on' : 'cia-sim-bar'}>
            <span className="cia-sim-bar__label">{r.label}</span>
            <Meter
              percent={end === 0 ? 0 : (r.eur / end) * 100}
              {...(r.colour !== undefined && { colour: r.colour })}
            />
            <span className="cia-sim-bar__value nv-num">{forecastEur(r.eur)}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Lyah › Coût › Le détail › « Combien coûte une créatrice » (maquette du moniteur validée le 06/12). */
export function Simulator({
  simulator,
  forecast,
  capEur,
}: {
  simulator: AiSimulator | null;
  forecast: AiForecast | null;
  capEur: number;
}): JSX.Element | null {
  const [conversations, setConversations] = useState<number>(SIMULATOR_TRAFFIC[1]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [on, setOn] = useState<ReadonlySet<Extra>>(() => new Set(EXTRAS));

  if (simulator === null || simulator.models.length === 0) {
    return (
      <p className="ins-empty">
        Le calcul apparaît après des conversations tenues par Lyah ces deux dernières semaines.
      </p>
    );
  }
  const keyOf = (m: AiSimulator['models'][number]): string => `${m.provider}/${m.model}`;
  const current = simulator.models.find((m) => m.current) ?? simulator.models[0];
  const model = simulator.models.find((m) => keyOf(m) === chosen) ?? current;
  if (model === undefined || current === undefined) return null;
  const month = simulatedMonth(simulator, model, conversations, on);
  const perDay = month.totalEur / DAYS_A_MONTH;
  const sales = averageSales(forecast);
  const toggle = (line: Extra, value: boolean): void => {
    const next = new Set(on);
    if (value) next.add(line);
    else next.delete(line);
    setOn(next);
  };
  // The current model first, then the others from the cheapest: the choice reads as « garder ou changer ».
  const models = [current, ...simulator.models.filter((m) => m !== current).reverse()];

  const over = perDay > capEur;
  const room = perDay > 0 ? Math.floor(capEur / perDay) : null;
  const inputs = (
    <div className="cia-sim-inputs">
      <div className="cia-sim-field">
        <span className="cia-sim-field__label" id="cia-sim-traffic">
          Conversations par jour
        </span>
        <div className="cia-sim-chips" role="group" aria-labelledby="cia-sim-traffic">
          {SIMULATOR_TRAFFIC.map((n) => (
            <button
              key={n}
              type="button"
              className="nv-chip"
              aria-pressed={n === conversations}
              onClick={() => {
                setConversations(n);
              }}
            >
              {String(n)}
            </button>
          ))}
        </div>
      </div>
      <div className="cia-sim-field">
        <span className="cia-sim-field__label" id="cia-sim-model">
          Modèle du chatting
        </span>
        <div className="cia-sim-chips" role="group" aria-labelledby="cia-sim-model">
          {models.map((m) => (
            <button
              key={keyOf(m)}
              type="button"
              className="nv-chip"
              aria-pressed={m === model}
              onClick={() => {
                setChosen(keyOf(m));
              }}
            >
              {m.current ? `${m.label} (actuel)` : m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="cia-sim-field">
        {/* Counted in the figure, not switched on or off for real (Design, 24/12). */}
        <span className="cia-sim-field__label" id="cia-sim-extras">
          Compter aussi
        </span>
        <ul className="cia-sim-switches" aria-labelledby="cia-sim-extras">
          {EXTRAS.map((line) => (
            <li key={line}>
              <label className="cia-sim-switch">
                <span>{LINE_LABELS[line]}</span>
                <Switch
                  checked={on.has(line)}
                  onChange={(value) => {
                    toggle(line, value);
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  return (
    <div className="cia-sim">
      <div className="cia-sim-hero" aria-live="polite">
        <p className="cia-sim-hero__value nv-num">{`${forecastEur(month.totalEur)} par mois`}</p>
        <p className="cia-sim-hero__note">
          {`entre ${forecastEur(month.totalEur * LOW)} et ${forecastEur(month.totalEur * HIGH)}`}
          {sales === null || sales === 0
            ? ''
            : `, soit ${shareText(month.totalEur / sales)} de ce que vend une créatrice en moyenne, net de Reveal`}
        </p>
        <div className="cia-sim-cap" data-over={over}>
          <span className="cia-sim-cap__say">{`${eurText(perDay)} un jour moyen, sur un plafond de ${eurText(capEur)}`}</span>
          <Meter
            percent={capEur === 0 ? 0 : (perDay / capEur) * 100}
            // An assumption, not a stop: amber, never the red of an urgency (Design, 24/12).
            colour={over ? 'var(--nv-warning)' : 'var(--nv-ink)'}
            label={`${eurText(perDay)} par jour sur un plafond de ${eurText(capEur)}`}
          />
          {over ? (
            <span className="cia-sim-cap__note cia-sim-cap__note--over">
              Au-dessus du plafond : Lyah s’arrêterait avant la fin de la journée. Relève le plafond ou prends
              un modèle moins cher.
            </span>
          ) : room === null ? null : (
            <span className="cia-sim-cap__note">
              {`Le plafond laisse de la place pour ${String(Math.max(1, room))} créatrice${room > 1 ? 's' : ''} comme elle.`}
            </span>
          )}
        </div>
      </div>

      {inputs}

      <div className="ins-pair cia-sim-pair">
        <Bars
          title="Où part cet argent"
          rows={[
            {
              key: 'chatting',
              label: LINE_LABELS.chatting,
              eur: month.chattingEur,
              colour: LINE_COLOURS.chatting,
            },
            ...month.extras.map((e) => ({
              key: e.line,
              label: LINE_LABELS[e.line],
              eur: e.eur,
              colour: LINE_COLOURS[e.line],
            })),
          ]}
        />
        <Bars
          title="Le même mois avec chaque modèle"
          rows={models.map((m) => ({
            key: keyOf(m),
            label: m.label,
            eur: simulatedMonth(simulator, m, conversations, on).totalEur,
            colour: m === model ? 'var(--nv-ink)' : 'var(--nv-ink-faint)',
            strong: m === model,
          }))}
        />
      </div>
      <p className="cia-foot">
        {`Calculé sur ${String(simulator.conversationDays)} journée${simulator.conversationDays > 1 ? 's' : ''} de conversation des ${String(AI_SIMULATOR_DAYS)} derniers jours, au tarif de chaque modèle. Un modèle peut écrire plus long ou plus court : de 20 % de moins à 25 % de plus. Médias, Telegram et Instagram : la prévision du mois prochain, partagée entre les créatrices.`}
      </p>
    </div>
  );
}
