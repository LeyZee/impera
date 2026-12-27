import type { CreatorId, FanSourcesRead, LinkPlacement, TrackingLinkPlacement } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import type { JSX, ReactNode } from 'react';

import { Glyph } from './Glyph';
import { clickPeak, doorsOf, feedersOf, weekdayMeans, weekdayPeak } from './model';
import {
  counted,
  exactEuros,
  frNumber,
  NET_COLOUR,
  NET_OF,
  PLACE_NAME,
  plainDay,
  SOURCE_NAME,
  wholeEuros,
} from './words';

import { WEEKDAYS } from '@/screens/dashboard/agency/view';
import { SetupLink } from '@/setup/SetupCard';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';
import { Empty } from '@/shell/states';

interface Bar {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly value: number;
  readonly text: string;
}

function Bars({
  id,
  title,
  colour,
  bars,
  empty,
  note = null,
}: {
  id: string;
  title: string;
  colour: string;
  bars: readonly Bar[];
  empty: string;
  note?: string | null;
}): JSX.Element {
  const tip = useFloatingTip();
  const most = Math.max(...bars.map(({ value }) => value), 0);
  const ticks = niceTicks(most, 2);
  return (
    <section className="nv-plate nv-plate--pad src-card" aria-labelledby={id}>
      <div>
        <h2 className="nv-h3" id={id}>
          {title}
        </h2>
        {note === null ? null : <p className="src-note">{note}</p>}
      </div>
      {most === 0 ? (
        <Empty title={empty} />
      ) : (
        <Columns
          label={title}
          top={ticks.at(-1) ?? most}
          ticks={ticks
            .filter((tick) => tick > 0 && Number.isInteger(tick))
            .map((value) => ({ value, text: frNumber(value) }))}
          columns={bars.map((bar) => ({
            key: bar.key,
            label: bar.label,
            says: `${bar.title} : ${bar.text}`,
            parts: [{ key: 'all', colour, value: bar.value }],
            handlers: tip.bind({ title: bar.title, text: bar.text }, { above: true }),
          }))}
        />
      )}
      {tip.element}
    </section>
  );
}

const hour = (at: number): string => `${String(at)}\u00a0h`;

/** Who comes into her channel, by network: each one its own address, or its gesture to get one (ADR 0206 § 9). */
function Doors({
  creatorId,
  read,
  onDoor,
}: {
  creatorId: CreatorId;
  read: FanSourcesRead;
  onDoor: (place: LinkPlacement) => void;
}): JSX.Element {
  return (
    <section className="nv-plate nv-plate--pad src-card" aria-labelledby="src-doors">
      <div>
        <h2 className="nv-h3" id="src-doors">
          D’où ils entrent dans le canal
        </h2>
        <p className="src-note">
          {read.channelArrivals === null
            ? 'Son canal n’est pas encore choisi.'
            : 'Telegram compte ceux qui entrent par l’adresse de chaque réseau. Impera ne garde que le nombre.'}
        </p>
      </div>
      {read.channelArrivals === null ? (
        <p>
          <SetupLink target={{ kind: 'sheet', sheet: 'telegram', creatorId }} className="src-quiet">
            Choisir son canal
          </SetupLink>
        </p>
      ) : (
        <ul className="src-lines">
          {doorsOf(read).map(({ place, entered, since }) => (
            <li key={place}>
              <button
                type="button"
                className="src-line"
                onClick={() => {
                  onDoor(place);
                }}
              >
                <Glyph net={NET_OF[place]} />
                <span>
                  {PLACE_NAME[place]}
                  {entered === null ? (
                    <small>Pas encore compté</small>
                  ) : since === null ? null : (
                    <small>Compté depuis le {plainDay(since)}</small>
                  )}
                </span>
                <b className="nv-num">
                  {entered === null ? 'Compter' : counted(entered, 'entrée', 'entrées')}
                </b>
                <Icon name="next" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One source opened: what a fan of it brings, when they click and come, his time there, and its links. */
export function SourceView({
  creatorId,
  read,
  source,
  period,
  onHours,
  onDoor,
  onBack,
}: {
  creatorId: CreatorId;
  read: FanSourcesRead;
  source: TrackingLinkPlacement;
  /** The page's own period control, kept at its place. */
  period: ReactNode;
  onHours: () => void;
  onDoor: (place: LinkPlacement) => void;
  onBack: () => void;
}): JSX.Element {
  const its = read.sources.find((one) => one.source === source);
  const { minimumFans } = read.settings;
  const name = SOURCE_NAME[source];
  const colour = NET_COLOUR[source];
  const over = `en ${counted(read.span.covered, 'jour')}`;
  const back = (
    <div className="src-back">
      <button type="button" className="nv-btn nv-btn--plain" onClick={onBack}>
        <Icon name="back" />
        Sources
      </button>
      <h2 className="nv-h2">
        <Glyph net={source} />
        {name}
      </h2>
      {period}
    </div>
  );
  if (its === undefined)
    return (
      <>
        {back}
        <Empty plate title={`Aucun lien de suivi posé sur ${name}.`} />
      </>
    );
  const hours = its.clicksByHour ?? [];
  const peak = clickPeak(hours, minimumFans);
  const means = weekdayMeans(read, source);
  const bestDay = weekdayPeak(means, its.fans, minimumFans);
  const links = read.links.filter((link) => link.placement === source);
  const feeders = source === 'telegram' ? feedersOf(read) : null;
  return (
    <>
      {back}
      <Answer
        label="Un fan venu d’ici a rapporté"
        value={its.life.netPerFanMinor === null ? '–' : exactEuros(its.life.netPerFanMinor)}
      >
        {its.life.netPerFanMinor === null
          ? 'Reveal n’a pas encore donné ce qu’ils ont dépensé.'
          : `net en moyenne, sur ${counted(its.life.fans, 'fan')} depuis le début. Le reste de la page est sur ${counted(read.span.covered, 'jour')}.`}
      </Answer>
      <div className="src-pair">
        <Bars
          id="src-hours"
          title={
            peak === null
              ? 'Quand ils cliquent'
              : `Ils cliquent surtout de ${hour(peak.from)} à ${hour(peak.to)}`
          }
          colour={colour}
          empty="Ses clics ne sont pas encore lus heure par heure."
          bars={hours.map((clicks, at) => ({
            key: String(at),
            label: at % 6 === 0 ? hour(at) : '',
            title: `${hour(at)} à ${hour((at + 1) % 24)}`,
            value: clicks,
            text: `${counted(clicks, 'clic')} ${over}`,
          }))}
        />
        <Bars
          id="src-weekdays"
          title={bestDay === null ? 'Quand ils deviennent fans' : `Ils deviennent fans surtout ${bestDay}`}
          colour={colour}
          empty="Aucun fan venu d’ici sur ces jours."
          note="En moyenne par jour"
          bars={means.map((mean, at) => ({
            key: String(at),
            label: WEEKDAYS[at]?.slice(0, 1) ?? '',
            title: WEEKDAYS[at] ?? '',
            value: mean,
            text: `${frNumber(mean, { maximumFractionDigits: 1 })}\u00a0${mean < 2 ? 'fan' : 'fans'} par jour en moyenne`,
          }))}
        />
      </div>
      {source === 'telegram' ? <Doors creatorId={creatorId} read={read} onDoor={onDoor} /> : null}
      <div className="src-pair">
        <section className="nv-plate nv-plate--pad src-card" aria-labelledby="src-time">
          <h2 className="nv-h3" id="src-time">
            Ton temps ici
          </h2>
          <button type="button" className="src-line" onClick={onHours}>
            <span>
              {its.netPerHourMinor === null
                ? its.minutesPerWeek === null
                  ? 'Heures pas encore notées'
                  : 'Net pas encore tout lu'
                : `${wholeEuros(its.netPerHourMinor)} net l’heure`}
              <small>{feeders === null ? 'Contenu, posts et réponses' : `${feeders} ensemble`}</small>
            </span>
            <b className="nv-num">
              {its.minutesPerWeek === null
                ? 'Noter'
                : `${frNumber(its.minutesPerWeek / 60, { maximumFractionDigits: 1 })}\u00a0h par semaine`}
            </b>
            <Icon name="next" />
          </button>
        </section>
        <section className="nv-plate nv-plate--pad src-card" aria-labelledby="src-its-links">
          <h2 className="nv-h3" id="src-its-links">
            {links.length > 1 ? 'Ses liens de suivi ici' : 'Son lien de suivi ici'}
          </h2>
          <ul className="src-lines">
            {links.map((link) => (
              <li key={link.platformLinkId} className="src-line">
                <span>
                  {link.name}
                  <small className="nv-num">{counted(link.lifeFans, 'fan')} depuis le début</small>
                </span>
                <b className="nv-num">{counted(link.fans, 'fan')}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
