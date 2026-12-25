import {
  FAN_BOOST_KINDS,
  FanBoostIdSchema,
  FAN_SOURCE_MINUTES_MAX,
  TrackingLinkPlacementSchema,
  type FanBoost,
  type FanBoostKind,
  type FanSourceLink,
  type FanSourcesRead,
  type LinkPlacement,
  type TrackingLinkPlacement,
} from '@impera/contracts';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { useWriting, type Writing } from './api';
import { agreementOf, doorsOf, feedersOf, freeLinks, isLate, type Finding, type LaneView } from './model';
import {
  agoWords,
  BOOST_NAME,
  counted,
  exactEuros,
  frNumber,
  longDay,
  PLACE_NAME,
  PLACE_SAID,
  ratioWords,
  SOURCE_NAME,
  wholeEuros,
} from './words';

import { useRedirectLinks } from '@/creators/links/api';
import { Stepper } from '@/creators/shoot/Stepper';
import { DayField } from '@/scheduling/DayField';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { eurosInput, parseEuros } from '@/settings/billing/model';
import { CopyButton } from '@/shell/CopyButton';
import { Dialog } from '@/shell/Dialog';
import { Select } from '@/shell/Select';

/** The windows of Diffusion › Sources: what the owner notes, and what a figure is made of. */

const SOURCES = TrackingLinkPlacementSchema.options;

export function Facts({ rows }: { rows: readonly (readonly [string, string])[] }): JSX.Element {
  return (
    <dl className="src-facts">
      {rows.map(([word, value]) => (
        <div key={word}>
          <dt>{word}</dt>
          <dd className="nv-num">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The foot of every window that writes: why it did not, « Annuler », and its one gesture. */
function Foot({
  writing,
  save,
  aside,
  disabled = false,
  onClose,
}: {
  writing: Writing;
  save: string;
  aside?: ReactNode;
  disabled?: boolean;
  onClose: () => void;
}): JSX.Element {
  return (
    <>
      {writing.refusal === null ? null : (
        <p className="src-refusal" role="alert">
          {writing.refusal}
        </p>
      )}
      <div className="tm-dialog__foot">
        {aside}
        <button type="button" className="nv-btn nv-btn--plain" disabled={writing.busy} onClick={onClose}>
          Annuler
        </button>
        <button type="submit" className="nv-btn nv-btn--neon" disabled={disabled || writing.busy}>
          {writing.busy ? 'Enregistrement…' : save}
        </button>
      </div>
    </>
  );
}

/** The address of a network to her channel: made by the bot in one gesture, then to copy where the network leads. */
export function DoorDialog({
  creatorId,
  read,
  place,
  onClose,
}: {
  creatorId: string;
  read: FanSourcesRead;
  place: LinkPlacement;
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  const shown = useRef<HTMLParagraphElement>(null);
  const given = useRef<HTMLDivElement>(null);
  const address = doorsOf(read).find((door) => door.place === place)?.address ?? null;
  const [asked] = useState(address === null);
  const name = PLACE_NAME[place];
  // The form leaves with its button, and the focus with them: it goes to the next gesture, inside the window.
  useEffect(() => {
    if (asked && address !== null) given.current?.querySelector('button')?.focus();
  }, [asked, address]);
  return (
    <Dialog
      title={`${name}, vers le canal`}
      lead={
        address === null
          ? 'Ce réseau reçoit sa propre adresse du canal. Telegram compte alors ceux qui entrent par là.'
          : `Mets cette adresse dans ta page pour ${PLACE_SAID[place]}, à la place de celle du canal.`
      }
      busy={writing.busy}
      onClose={onClose}
    >
      <p className="sr-only" role="status">
        {asked && address !== null ? 'Adresse créée.' : ''}
      </p>
      {address === null ? (
        <form
          className="tm-dialog__body"
          onSubmit={(event) => {
            event.preventDefault();
            void writing.invite(place);
          }}
        >
          <Foot writing={writing} save="Créer l’adresse" onClose={onClose} />
        </form>
      ) : (
        <div className="tm-dialog__body" ref={given}>
          <p className="src-address" ref={shown}>
            {address}
          </p>
          <CopyButton text={address} label="Copier l’adresse" shown={shown} />
          <p className="src-note">
            Ne la mets nulle part ailleurs : tous ceux qui entrent par elle comptent pour ce réseau.
          </p>
        </div>
      )}
    </Dialog>
  );
}

/** Hours a week, whole ones: an average is enough to compare. */
export const hoursOf = (minutes: number | null): number | null =>
  minutes === null ? null : Math.max(1, Math.round(minutes / 60));
export const HOURS_MAX = FAN_SOURCE_MINUTES_MAX / 60;

export function HoursDialog({
  creatorId,
  read,
  onClose,
}: {
  creatorId: string;
  read: FanSourcesRead;
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  const [hours, setHours] = useState(
    () => new Map(read.sources.map((one) => [one.source, hoursOf(one.minutesPerWeek)])),
  );
  const feeders = feedersOf(read);
  return (
    <Dialog
      title="Tes heures par semaine"
      lead="Une moyenne suffit : contenu, posts et réponses compris."
      busy={writing.busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        onSubmit={(event) => {
          event.preventDefault();
          void writing
            .hours(
              [...hours].map(([source, its]) => ({ source, minutesPerWeek: its === null ? null : its * 60 })),
            )
            .then((done) => {
              if (done) onClose();
            });
        }}
      >
        <ul className="src-set">
          {read.sources.map(({ source }) => (
            <li key={source}>
              <span>
                {SOURCE_NAME[source]}
                {source === 'telegram' && feeders !== null ? <small>{feeders} ensemble</small> : null}
              </span>
              <Stepper
                label={`Heures par semaine, ${SOURCE_NAME[source]}`}
                value={hours.get(source) ?? null}
                min={1}
                max={HOURS_MAX}
                unit="h"
                disabled={writing.busy}
                onEmpty={() => {
                  setHours(new Map(hours).set(source, null));
                }}
                onChange={(value) => {
                  setHours(new Map(hours).set(source, value));
                }}
              />
            </li>
          ))}
        </ul>
        <Foot writing={writing} save="Enregistrer" onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** A whole number typed by hand, or null when it is not one within the bounds. */
export const wholeOf = (text: string, max: number): number | null => {
  const clean = text.replace(/\s/gu, '');
  if (!/^\d{1,6}$/u.test(clean)) return null;
  const value = Number(clean);
  return value >= 1 && value <= max ? value : null;
};

export function MinimumDialog({
  creatorId,
  read,
  onClose,
}: {
  creatorId: string;
  read: FanSourcesRead;
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  const id = useId();
  const [text, setText] = useState(String(read.settings.minimumFans ?? ''));
  const value = wholeOf(text, 100_000);
  return (
    <Dialog
      title="À partir de combien de fans"
      lead="En dessous, Impera ne désigne aucune source gagnante."
      busy={writing.busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (value === null) return;
          void writing.settings({ minimumFans: value }).then((done) => {
            if (done) onClose();
          });
        }}
      >
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={id}>
            Fans au moins, par source et sur la période
          </label>
          <input
            id={id}
            className="nv-field__control nv-glass nv-num"
            inputMode="numeric"
            autoComplete="off"
            data-autofocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        <Foot writing={writing} save="Enregistrer" disabled={value === null} onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** Where her tracking links are placed: each choice is written at once, one link never waits for the others. */
export function PlaceDialog({
  creatorId,
  links,
  onClose,
}: {
  creatorId: string;
  /** Those without a place when it opened: a link placed stays in sight until the window closes. */
  links: readonly FanSourceLink[];
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  const [shown] = useState(links);
  const [placed, setPlaced] = useState<ReadonlyMap<string, TrackingLinkPlacement>>(new Map());
  const id = useId();
  return (
    <Dialog
      title="Où sont posés ses liens ?"
      lead="Leurs fans comptent dès que tu choisis."
      busy={writing.busy}
      onClose={onClose}
    >
      <div className="tm-dialog__body">
        <ul className="src-set">
          {shown.map((link) => (
            <li key={link.platformLinkId}>
              <label htmlFor={`${id}-${link.platformLinkId}`}>
                {link.name}
                <small className="nv-num">{counted(link.lifeFans, 'fan')} depuis le début</small>
              </label>
              <Select<TrackingLinkPlacement | ''>
                id={`${id}-${link.platformLinkId}`}
                value={placed.get(link.platformLinkId) ?? ''}
                disabled={writing.busy}
                options={[
                  { value: '', label: 'Choisir', disabled: true },
                  ...SOURCES.map((source) => ({ value: source, label: SOURCE_NAME[source] })),
                ]}
                onChange={(next) => {
                  if (next === '') return;
                  void writing.place(link, next).then((done) => {
                    if (done) setPlaced((was) => new Map(was).set(link.platformLinkId, next));
                  });
                }}
              />
            </li>
          ))}
        </ul>
        {writing.refusal === null ? null : (
          <p className="src-refusal" role="alert">
            {writing.refusal}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--soft" onClick={onClose}>
            Terminé
          </button>
        </div>
      </div>
    </Dialog>
  );
}

const KINDS = FAN_BOOST_KINDS.map((id) => ({ id, label: BOOST_NAME[id] }));

/** A boost bought by hand in the platform, noted here: a new one, or one to correct. */
export function BoostDialog({
  creatorId,
  boost,
  today,
  netPerFanMinor,
  onClose,
}: {
  creatorId: string;
  boost: FanBoost | null;
  today: string;
  netPerFanMinor: number | null;
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  // Drawn once: a write sent twice notes one boost.
  const [boostId] = useState(() => boost?.id ?? FanBoostIdSchema.parse(crypto.randomUUID()));
  const [kind, setKind] = useState<FanBoostKind>(boost?.kind ?? 'feed');
  const [day, setDay] = useState(boost?.day ?? today);
  const [paid, setPaid] = useState(boost === null ? '' : eurosInput(boost.paidMinor));
  const [unreadable, setUnreadable] = useState(false);
  const [removing, setRemoving] = useState(false);
  const id = useId();
  const paidMinor = parseEuros(paid);
  // Not while the cents are still being typed: « 12, » is on its way.
  const wrongAmount = paidMinor === null && !/^(?:[\d\s]+[,.])?$/u.test(paid.trim());
  const { result } = boost ?? { result: null };
  const close = (done: boolean): void => {
    if (done) onClose();
  };
  return (
    <Dialog
      title={
        boost === null
          ? 'Noter un boost'
          : `Boost ${BOOST_NAME[boost.kind]}, ${longDay(boost.day).toLowerCase()}`
      }
      busy={writing.busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (paidMinor === null || unreadable) return;
          void writing.boost(boostId, { kind, day, paidMinor }).then(close);
        }}
      >
        {result === null ? null : (
          <>
            <Facts
              rows={[
                ['Nouveaux fans ce jour-là', frNumber(result.fans)],
                ['Un même jour, d’habitude', frNumber(result.usualFans)],
                ['En plus', result.extraFans > 0 ? `+${frNumber(result.extraFans)}` : 'aucun'],
                ...(result.costPerFanMinor === null
                  ? []
                  : [['Payé par fan en plus', exactEuros(result.costPerFanMinor)] as const]),
                ...(netPerFanMinor === null
                  ? []
                  : [['Un fan de ses liens rapporte', exactEuros(netPerFanMinor)] as const]),
              ]}
            />
            <p className="src-fine">
              D’habitude : la moyenne{' '}
              {result.weeks === 1 ? 'du même jour la semaine' : `des ${String(result.weeks)} mêmes jours`}{' '}
              d’avant. Un post sorti ce jour-là compte aussi dans l’écart.
            </p>
          </>
        )}
        <ViewChoice label="Quel boost" options={KINDS} value={kind} onChange={setKind} />
        <div className="src-fields">
          <div className="nv-field">
            <label className="nv-field__label" htmlFor={`${id}-day`}>
              Jour
            </label>
            <DayField
              id={`${id}-day`}
              value={day}
              today={today}
              toward="year"
              onChange={setDay}
              onUnreadable={setUnreadable}
            />
          </div>
          <div className="nv-field">
            <label className="nv-field__label" htmlFor={`${id}-paid`}>
              Payé, TVA comprise (€)
            </label>
            <input
              id={`${id}-paid`}
              className="nv-field__control nv-glass nv-num"
              inputMode="decimal"
              autoComplete="off"
              value={paid}
              aria-invalid={wrongAmount}
              onChange={(event) => {
                setPaid(event.target.value);
              }}
            />
            {wrongAmount ? (
              <p className="tm-hint tm-hint--error" role="alert">
                Un montant en euros, par exemple 12,50.
              </p>
            ) : null}
          </div>
        </div>
        {kind === 'stories' && day >= today ? (
          <p className="src-fine">Sans story en ligne ce jour-là, il ne montre rien et l’argent est perdu.</p>
        ) : null}
        <Foot
          writing={writing}
          save={boost === null ? 'Noter' : 'Enregistrer'}
          disabled={paidMinor === null || unreadable}
          onClose={onClose}
          aside={
            boost === null ? undefined : (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--destructive src-remove"
                disabled={writing.busy}
                onClick={() => {
                  if (removing) void writing.removeBoost(boost.id).then(close);
                  else setRemoving(true);
                }}
              >
                {removing ? 'Oui, le retirer' : 'Retirer'}
              </button>
            )
          }
        />
      </form>
    </Dialog>
  );
}

/** What the owner reads in the platform and notes here: her place in Discover, her last public post. */
export function NoteDialog({
  creatorId,
  read,
  what,
  onClose,
}: {
  creatorId: string;
  read: FanSourcesRead;
  what: 'discover' | 'post';
  onClose: () => void;
}): JSX.Element {
  const writing = useWriting(creatorId);
  const id = useId();
  const { discover, lastPublicPostOn } = read.settings;
  const today = read.span.to;
  const [rank, setRank] = useState(String(discover?.rank ?? ''));
  const [day, setDay] = useState(what === 'post' ? (lastPublicPostOn ?? today) : today);
  const [unreadable, setUnreadable] = useState(false);
  const place = wholeOf(rank, 100_000);
  const ready = !unreadable && day <= today && (what === 'post' || place !== null);
  return (
    <Dialog
      title={what === 'post' ? 'Dernier post public' : 'Sa place dans Discover'}
      lead={
        what === 'post' ? 'Sans lui, elle n’est pas dans le feed public.' : 'Celle que tu lis dans Reveal.'
      }
      busy={writing.busy}
      onClose={onClose}
    >
      <form
        className="tm-dialog__body"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          void writing
            .settings(
              what === 'post' || place === null
                ? { lastPublicPostOn: day }
                : { discover: { rank: place, day } },
            )
            .then((done) => {
              if (done) onClose();
            });
        }}
      >
        <div className="src-fields">
          {what === 'post' ? null : (
            <div className="nv-field">
              <label className="nv-field__label" htmlFor={`${id}-rank`}>
                Place
              </label>
              <input
                id={`${id}-rank`}
                className="nv-field__control nv-glass nv-num"
                inputMode="numeric"
                autoComplete="off"
                data-autofocus
                value={rank}
                onChange={(event) => {
                  setRank(event.target.value);
                }}
              />
            </div>
          )}
          <div className="nv-field">
            <label className="nv-field__label" htmlFor={`${id}-day`}>
              {what === 'post' ? 'Posté le' : 'Lue le'}
            </label>
            <DayField
              id={`${id}-day`}
              value={day}
              today={today}
              toward="past"
              invalid={day > today}
              onChange={setDay}
              onUnreadable={setUnreadable}
            />
          </div>
        </div>
        <Foot writing={writing} save="Noter" disabled={!ready} onClose={onClose} />
      </form>
    </Dialog>
  );
}

const TRUST: readonly (readonly [string, string, 'Compté' | 'Estimé'])[] = [
  [
    'Visites et clics',
    'Ses pages, lues toutes les heures. Les robots reconnus sont retirés, certains passent encore : fie-toi aux clics.',
    'Compté',
  ],
  [
    'Arrivées, fans et argent',
    'Reveal, par lien de suivi. Net de TVA et de commission, remboursements non retirés.',
    'Compté',
  ],
  ['Fans sans lien de suivi', 'Tous les nouveaux fans de Reveal, moins ceux de ses liens.', 'Compté'],
  ['Bonus de visibilité', 'Calculé avec la règle publique de Reveal.', 'Estimé'],
];

/** Where the figures come from, and whether the two counts say the same. */
export function TrustDialog({
  read,
  now,
  onClose,
}: {
  read: FanSourcesRead;
  now: Date;
  onClose: () => void;
}): JSX.Element {
  const agreement = agreementOf(read);
  return (
    <Dialog title="D’où viennent ces chiffres" onClose={onClose}>
      <ul className="src-trusts">
        {TRUST.map(([what, how, tag]) => (
          <li key={what}>
            <div>
              <p className="src-trusts__what">{what}</p>
              <p>{how}</p>
            </div>
            <span className={`nv-tag nv-tag--${tag === 'Estimé' ? 'inferred' : 'declared'}`}>{tag}</span>
          </li>
        ))}
      </ul>
      {agreement === null ? null : (
        <div className="src-agree">
          <b className="nv-num">{`${String(agreement.percent)}\u00a0%`}</b>
          <p>
            {counted(agreement.clicks, 'clic parti', 'clics partis')} de ses pages vers Reveal,{' '}
            {counted(agreement.arrived, 'arrivée', 'arrivées')} comptées par Reveal.{' '}
            {agreement.agrees
              ? 'L’écart : doubles clics, robots ou abandons, impossible à trier.'
              : 'L’écart est trop grand pour un simple abandon : vérifie qu’aucun autre lien ne mène au même endroit.'}
          </p>
        </div>
      )}
      {read.readAt === null ? null : (
        <p className="src-fine">
          Reveal lu {agoWords(read.readAt, now)}
          {isLate(read.readAt, now) ? ' : la lecture est en retard, les chiffres datent de ce moment.' : '.'}
        </p>
      )}
    </Dialog>
  );
}

const dash = (value: number | null): string => (value === null ? '–' : frNumber(value));

/** « 84, soit 1 sur 9 »: never « 84, 1 sur 9 », which reads as a decimal. */
const clickedWords = ({ clicks, visits }: LaneView): string => {
  const ratio = ratioWords(clicks ?? 0, visits ?? 0);
  return ratio === null ? dash(clicks) : `${dash(clicks)}, soit ${ratio}`;
};

/** The whole way as a table: what the drawing says, for whoever reads figures better. */
export function TableDialog({
  lanes,
  heads,
  onClose,
}: {
  lanes: readonly LaneView[];
  heads: {
    readonly visits: number | null;
    readonly arrived: number | null;
    readonly fans: number | null;
    readonly net: number | null;
  };
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog title="Le parcours en tableau" className="src-wide" onClose={onClose}>
      <div className="src-scroll">
        <table className="src-table nv-num">
          <thead>
            <tr>
              <th scope="col">Endroit</th>
              <th scope="col">Visites</th>
              <th scope="col" data-more="">
                Clics
              </th>
              <th scope="col">Reveal</th>
              <th scope="col">Fans</th>
              <th scope="col">Net</th>
            </tr>
          </thead>
          <tbody>
            {lanes.map((lane) => (
              <tr key={lane.key}>
                <th scope="row">{lane.name}</th>
                <td>{lane.kind === 'out' ? '–' : dash(lane.visits)}</td>
                <td data-more="">{dash(lane.clicks)}</td>
                <td>
                  {lane.kind === 'in'
                    ? 'via le canal'
                    : lane.kind === 'through' || lane.kind === 'out'
                      ? frNumber(lane.middle)
                      : '–'}
                </td>
                <td>{lane.kind === 'in' || lane.kind === 'lost' ? '–' : frNumber(lane.end)}</td>
                <td>{lane.kind === 'through' || lane.kind === 'out' ? (lane.to?.value ?? '–') : '–'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">En tout</th>
              <td>{dash(heads.visits)}</td>
              <td data-more="">–</td>
              <td>{dash(heads.arrived)}</td>
              <td>{dash(heads.fans)}</td>
              <td>{heads.net === null ? '–' : wholeEuros(heads.net)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Dialog>
  );
}

/** What to do about one finding; Impera reads her links and changes none. */
export function FindingDialog({
  creatorId,
  finding,
  read,
  onClose,
}: {
  creatorId: string;
  finding: Exclude<Finding, { kind: 'unplaced' }>;
  read: FanSourcesRead;
  onClose: () => void;
}): JSX.Element {
  if (finding.kind === 'weak') {
    const { lane, best } = finding;
    return (
      <Dialog title={`La page de ${lane.name}`} onClose={onClose}>
        <Facts
          rows={[
            ['Visites', dash(lane.visits)],
            ['Cliquent', clickedWords(lane)],
            [`Pour comparer, ${best.said}`, ratioWords(best.clicks ?? 0, best.visits ?? 0) ?? '–'],
          ]}
        />
        <p>
          <b>À essayer en premier :</b>{' '}
          {lane.kind === 'in'
            ? 'remplace la page par un lien direct vers le canal : les clics restent comptés.'
            : 'garde un seul bouton en haut de la page, celui de Reveal.'}
        </p>
        <p className="src-fine">
          Change une seule chose à la fois, et reviens lire ces chiffres deux semaines après.
        </p>
      </Dialog>
    );
  }
  if (finding.kind === 'lost') {
    const free = freeLinks(read);
    return (
      <Dialog title={`Le lien « ${finding.redirect.name} »`} onClose={onClose}>
        <p>
          {finding.redirect.leadsTo?.kind === 'several'
            ? 'Sa page mène à plusieurs liens de suivi : on ne sait pas lequel a servi. Garde un seul bouton vers Reveal.'
            : 'Il ne mène à aucun de ses liens de suivi. Mets-en un à la place, dans ton service de liens.'}
        </p>
        {free.length === 0 || finding.redirect.leadsTo?.kind === 'several' ? null : (
          <Facts
            rows={free.map((link) => [
              link.name,
              link.placement === null ? 'libre' : `placé sur ${SOURCE_NAME[link.placement]}`,
            ])}
          />
        )}
        <p className="src-fine">Impera lit ses pages, il n’y change jamais rien.</p>
      </Dialog>
    );
  }
  return (
    <UnusedDialog
      creatorId={creatorId}
      redirectId={finding.redirect.id}
      name={finding.redirect.name}
      onClose={onClose}
    />
  );
}

function UnusedDialog({
  creatorId,
  redirectId,
  name,
  onClose,
}: {
  creatorId: string;
  redirectId: string;
  name: string;
  onClose: () => void;
}): JSX.Element {
  const links = useRedirectLinks(creatorId);
  const shown = useRef<HTMLElement>(null);
  const url = links.data?.find((link) => link.id === redirectId)?.url;
  return (
    <Dialog title={`Le lien « ${name} »`} onClose={onClose}>
      <p>
        Personne n’est passé par lui sur ces jours. S’il devait servir, c’est sans doute une autre adresse qui
        est en place : ses visites se mélangent alors à celles de l’autre.
      </p>
      {url === undefined ? null : (
        <p className="src-address">
          <code ref={shown}>{url}</code>
          <CopyButton text={url} label="Copier le bon lien" shown={shown} />
        </p>
      )}
    </Dialog>
  );
}
