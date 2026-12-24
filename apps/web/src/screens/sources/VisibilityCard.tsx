import type { FanBoost, FanSourcesRead } from '@impera/contracts';
import { useState, type JSX, type ReactNode } from 'react';

import { BoostDialog, NoteDialog } from './dialogs';
import { boostsOf } from './model';
import { BOOST_NAME, counted, exactEuros, frNumber, longDay, plainDay, plainEuros } from './words';

import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Meter } from '@/shell/figures/figures';

function Line({
  title,
  note,
  value,
  onOpen,
}: {
  title: string;
  note: string;
  value: ReactNode;
  onOpen: () => void;
}): JSX.Element {
  return (
    <li>
      <button type="button" className="src-line" onClick={onOpen}>
        <span>
          {title}
          <small>{note}</small>
        </span>
        <b className="nv-num">{value}</b>
        <Icon name="next" />
      </button>
    </li>
  );
}

type Open =
  | { readonly kind: 'boost'; readonly boost: FanBoost | null }
  | { readonly kind: 'discover' }
  | { readonly kind: 'post' };

/** What came of it, and what to set it against: the owner judges. */
function resultOf({ result }: FanBoost, netPerFanMinor: number | null): string {
  if (result === null) return 'Pas de jour semblable pour comparer';
  if (result.extraFans <= 0) return 'Aucun fan de plus que d’habitude';
  const more = `${counted(result.extraFans, 'fan')} de plus que d’habitude`;
  return netPerFanMinor === null ? more : `${more}. Un fan rapporte ${exactEuros(netPerFanMinor)}`;
}

/** Her visibility bonus on the platform, the boosts bought there, and what the owner reads there by hand. */
export function VisibilityCard({
  creatorId,
  read,
}: {
  creatorId: string;
  read: FanSourcesRead;
}): JSX.Element {
  const [open, setOpen] = useState<Open | null>(null);
  const { visibility, netPerFanMinor, settings } = read;
  const today = read.span.to;
  const { ahead, over } = boostsOf(read.boosts, today);
  const line = (boost: FanBoost): JSX.Element => (
    <Line
      key={boost.id}
      title={`Boost ${BOOST_NAME[boost.kind]}, ${boost.day >= today ? longDay(boost.day).toLowerCase() : plainDay(boost.day)}`}
      note={
        boost.day < today
          ? resultOf(boost, netPerFanMinor)
          : boost.kind === 'stories'
            ? 'Il lui faut une story en ligne ce jour-là'
            : boost.day === today
              ? 'En cours, le résultat demain'
              : 'À venir'
      }
      value={
        boost.result?.costPerFanMinor == null
          ? plainEuros(boost.paidMinor)
          : `${exactEuros(boost.result.costPerFanMinor)} le fan`
      }
      onOpen={() => {
        setOpen({ kind: 'boost', boost });
      }}
    />
  );
  return (
    <section className="nv-plate nv-plate--pad src-card" aria-labelledby="src-visibility">
      <header className="src-head">
        <h2 className="nv-h3" id="src-visibility">
          Visibilité et boosts sur Reveal
        </h2>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            setOpen({ kind: 'boost', boost: null });
          }}
        >
          Noter un boost
        </button>
      </header>
      {visibility === null ? null : (
        <div className="src-bonus">
          <p>
            <b className="nv-num">{`+${String(visibility.percent)}\u00a0%`}</b>{' '}
            {visibility.fansToNext === null || visibility.nextPercent === null
              ? 'de visibilité dans les feeds, le maximum'
              : `de visibilité. Encore ${counted(visibility.fansToNext, 'fan amené', 'fans amenés')} pour +${String(visibility.nextPercent)}\u00a0%`}
          </p>
          <Meter
            percent={visibility.maxPercent === 0 ? 0 : (visibility.percent / visibility.maxPercent) * 100}
          />
          <small>Estimé avec les fans de ses liens sur 30 jours.</small>
        </div>
      )}
      {ahead.length === 0 ? null : <ul className="src-lines">{ahead.map(line)}</ul>}
      <Fold
        title={
          over.length === 0
            ? 'Ce que tu lis dans Reveal'
            : counted(over.length, 'boost passé', 'boosts passés')
        }
      >
        <ul className="src-lines">
          {over.map(line)}
          <Line
            title="Sa place dans Discover"
            note={
              settings.discover === null ? 'Pas encore notée' : `Notée le ${plainDay(settings.discover.day)}`
            }
            value={
              settings.discover === null
                ? 'Noter'
                : `${frNumber(settings.discover.rank)}${settings.discover.rank === 1 ? 're' : 'e'}`
            }
            onOpen={() => {
              setOpen({ kind: 'discover' });
            }}
          />
          <Line
            title="Dernier post public"
            note="Sans lui, elle n’est pas dans le feed public"
            value={settings.lastPublicPostOn === null ? 'Noter' : plainDay(settings.lastPublicPostOn)}
            onOpen={() => {
              setOpen({ kind: 'post' });
            }}
          />
        </ul>
      </Fold>
      {open === null ? null : open.kind === 'boost' ? (
        <BoostDialog
          creatorId={creatorId}
          boost={open.boost}
          today={today}
          netPerFanMinor={netPerFanMinor}
          onClose={() => {
            setOpen(null);
          }}
        />
      ) : (
        <NoteDialog
          creatorId={creatorId}
          read={read}
          what={open.kind}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}
