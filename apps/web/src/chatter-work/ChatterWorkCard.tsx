import type { ChatterWorkPeriod, ChatterWorkShare, CreatorSummary } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { useChatterWork } from './api';
import {
  countText,
  durationText,
  isSilent,
  nothingCompared,
  percentOf,
  replyChangeText,
  shareChangeText,
  type ChangeText,
} from './model';
import './chatter-work.css';

import { cn } from '@/lib/utils';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { addDays, clockAt, dayMonth, dayOf, readerZone } from '@/scheduling/time';
import { CHATTER_WORK_ANCHOR, useChatterWorkSample } from '@/settings/alerts/api';
import { Fold } from '@/shell/Fold';
import { Ring } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip, type TipContent } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

/** Who the card speaks of: a member to the owner or a manager, or the chatter to himself. */
export type ChatterWorkSubject =
  | {
      readonly kind: 'member';
      readonly id: string;
      readonly name: string;
      /** The owner, who alone sets the minimum. */
      readonly owner: boolean;
    }
  | { readonly kind: 'self' };

const LENGTHS = [
  { id: '7', label: '7 jours' },
  { id: '30', label: '30 jours' },
] as const;

function Change({ change, before }: { change: ChangeText | null; before?: string }): JSX.Element | null {
  if (change === null) return null;
  return (
    <span className="cwk-was">
      {change.way === null ? change.text : <b data-way={change.way}>{change.text}</b>}
      {before === undefined ? null : ` · ${before} avant`}
    </span>
  );
}

/** A share as a ring in ink, that explains itself under the mouse, the finger or the keyboard. */
function ShareRing({
  tip,
  title,
  share,
  before,
  days,
  big = false,
}: {
  tip: FloatingTip;
  title: string;
  share: ChatterWorkShare;
  before: ChatterWorkShare;
  days: number;
  big?: boolean;
}): JSX.Element {
  const percent = percentOf(share);
  const count =
    share === null ? 'Pas encore compté' : `${countText(share.part)} sur ${countText(share.whole)}`;
  const rows: [string, string][] = [[`${String(days)} jours`, count]];
  if (before !== null)
    rows.push([`${String(days)} jours d’avant`, `${countText(before.part)} sur ${countText(before.whole)}`]);
  const content: TipContent = { title, rows };
  return (
    <div
      className="cwk-ring"
      role="group"
      aria-label={title}
      tabIndex={0}
      {...tip.bind(content, { around: true })}
    >
      <Ring
        share={(percent ?? 0) / 100}
        label={percent === null ? `${title} : ${count}` : `${title} : ${String(percent)} %, ${count}`}
        colour="var(--nv-data-1)"
        className={cn('cwk-ring__figure', big && 'cwk-ring__figure--big')}
      >
        {percent === null ? '–' : `${String(percent)}\u00a0%`}
      </Ring>
    </div>
  );
}

function Figure({
  label,
  value,
  children,
}: {
  label: string;
  value: string | null;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="cwk-fig">
      <dt>{label}</dt>
      <dd>
        {value === null ? (
          <span className="cwk-none">Pas encore compté</span>
        ) : (
          <span className="cwk-value">{value}</span>
        )}
        {children}
      </dd>
    </div>
  );
}

const AGAIN = <span className="cwk-was">Relu dans l’heure.</span>;

function Reply({ reply }: { reply: ChatterWorkPeriod['reply'] }): JSX.Element | null {
  switch (reply.kind) {
    case 'hidden':
      return null;
    case 'not_yet':
      return (
        <Figure label="Délai de réponse" value={null}>
          {AGAIN}
        </Figure>
      );
    case 'none':
      return (
        <Figure label="Délai de réponse" value="–">
          <span className="cwk-words">Aucune réponse mesurée</span>
        </Figure>
      );
    case 'measured':
      return (
        <Figure label="Délai de réponse" value={durationText(reply.seconds)}>
          {reply.under5MinPct === null ? null : (
            <span className="cwk-words">{`${String(reply.under5MinPct)}\u00a0% en moins de 5\u00a0min`}</span>
          )}
          {reply.since === null ? (
            <Change change={replyChangeText(reply.change)} />
          ) : (
            <span className="cwk-was">Depuis le 1er décembre</span>
          )}
        </Figure>
      );
  }
}

/** `null` while a creator the reader does not name is left out. */
const nameOf = (creators: readonly CreatorSummary[], id: string): string | undefined =>
  creators.find((creator) => creator.id === id)?.displayName;

function Creators({
  period,
  creators,
}: {
  period: ChatterWorkPeriod;
  creators: readonly CreatorSummary[];
}): JSX.Element | null {
  const rows = period.creators
    .map((row) => ({ ...row, name: nameOf(creators, row.creatorId) }))
    .filter((row) => row.name !== undefined);
  // One creator: the total already says it all.
  if (rows.length < 2) return null;
  const said = (share: ChatterWorkShare): string => {
    const percent = percentOf(share);
    return percent === null ? '–' : `${String(percent)}\u00a0%`;
  };
  const cell = (share: ChatterWorkShare): JSX.Element => (
    <td>
      {said(share)}
      <small>
        {share === null ? 'Pas encore compté' : `${countText(share.part)} sur ${countText(share.whole)}`}
      </small>
    </td>
  );
  return (
    <Fold title="Par créatrice" sum={rows.map((row) => `${row.name ?? ''} ${said(row.buyers)}`).join(', ')}>
      <table className="cwk-table nv-num">
        <thead>
          <tr>
            <th scope="col">Créatrice</th>
            <th scope="col">Fans qui achètent</th>
            <th scope="col">PPV achetés</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.creatorId}>
              <th scope="row">{row.name}</th>
              {cell(row.buyers)}
              {cell(row.ppv)}
            </tr>
          ))}
        </tbody>
      </table>
    </Fold>
  );
}

function Figures({
  period,
  creators,
  subject,
  tip,
}: {
  period: ChatterWorkPeriod;
  creators: readonly CreatorSummary[];
  subject: ChatterWorkSubject;
  tip: FloatingTip;
}): JSX.Element {
  const { buyers, ppv, messages } = period;
  const wrote = subject.kind === 'self' ? 'tu as écrit' : `${subject.name} a écrit`;
  const buyersChange = shareChangeText(period.buyersChange);
  const ppvChange = shareChangeText(period.ppvChange);
  const buyersWas = period.buyersChange.kind === 'change' ? period.buyersChange.before : null;
  const lines = 1 + (period.reply.kind === 'hidden' ? 0 : 1) + (messages === null ? 0 : 1);
  return (
    <>
      <dl className="cwk-figs" data-lines={lines}>
        <div className="cwk-hero">
          <ShareRing
            tip={tip}
            title="Fans qui achètent"
            share={buyers}
            before={period.buyersBefore}
            days={period.days}
            big
          />
          <div>
            <dt>Fans qui achètent</dt>
            <dd>
              <span className="cwk-words">
                {buyers === null
                  ? 'Pas encore compté. Relu dans l’heure.'
                  : `${countText(buyers.part)} acheteur${buyers.part > 1 ? 's' : ''} sur ${countText(buyers.whole)} fan${buyers.whole > 1 ? 's' : ''} à qui ${wrote}`}
              </span>
              <Change
                change={buyersChange}
                {...(buyersWas === null ? {} : { before: `${String(buyersWas)}\u00a0%` })}
              />
            </dd>
          </div>
        </div>
        <div className="cwk-fig cwk-fig--ring">
          <ShareRing tip={tip} title="PPV achetés" share={ppv} before={period.ppvBefore} days={period.days} />
          <div>
            <dt>PPV achetés</dt>
            <dd>
              <span className="cwk-words">
                {ppv === null
                  ? 'Pas encore compté'
                  : ppv.whole === 0
                    ? 'Aucun PPV envoyé'
                    : `${countText(ppv.part)} sur ${countText(ppv.whole)} envoyé${ppv.whole > 1 ? 's' : ''}`}
              </span>
              <Change change={ppvChange} />
            </dd>
          </div>
        </div>
        <Reply reply={period.reply} />
        {messages === null ? null : (
          <Figure label="Messages envoyés" value={messages.sent === null ? null : countText(messages.sent)}>
            {messages.sent === null ? (
              AGAIN
            ) : messages.fromScripts === null ? null : (
              <span className="cwk-words">dont {countText(messages.fromScripts)} d’un script</span>
            )}
          </Figure>
        )}
      </dl>
      <Creators period={period} creators={creators} />
    </>
  );
}

/** « Lu aujourd’hui à 4 h 07, chiffres jusqu’à hier soir. », in the reader's own hour. */
function readText(readAt: string, to: string): string {
  const zone = readerZone();
  const today = dayOf(new Date(), zone);
  const day = dayOf(readAt, zone);
  const read = `${day === today ? 'aujourd’hui' : `le ${dayMonth(day)}`} à ${clockAt(readAt, zone)}`;
  return `Lu ${read}, chiffres jusqu’${to === addDays(today, -1) ? 'à hier soir' : `au ${dayMonth(to)} au soir`}.`;
}

/**
 * « Son travail dans Reveal » (ADR 0092, avenant du 24/12/2026; maquette « chiffres-chatteur-2412 »): what the platform
 * counted of one chatter over 7 or 30 days, read against his own period before, never against a colleague's, and with
 * no effect on his pay. In his record for the owner and a manager, in Moi for himself, without his messages (ADR 0104
 * § 11).
 */
export function ChatterWorkCard({
  subject,
  creators,
}: {
  subject: ChatterWorkSubject;
  creators: readonly CreatorSummary[];
}): JSX.Element | null {
  const [days, setDays] = useState<'7' | '30'>('30');
  const tip = useFloatingTip();
  const self = subject.kind === 'self';
  const work = useChatterWork(self ? null : subject.id);
  const owner = !self && subject.owner;
  const sample = useChatterWorkSample(owner);
  const data = work.data;
  // Nothing he can do about it: the link is the agency's to pose.
  if (data === undefined ? !work.isError : self && data.state === 'unlinked') return null;

  const period = data?.state === 'read' ? data.periods.find((one) => String(one.days) === days) : undefined;
  let content: ReactNode;
  if (data === undefined) {
    content = <Failure inline onRetry={() => void work.refetch()} />;
  } else if (data.state === 'unlinked') {
    content = (
      <div className="cwk-empty">
        <p>
          {self ? 'Ton compte n’est relié' : `${subject.name} n’est relié`} à aucun chatteur de Reveal, ses
          chiffres ne peuvent pas être lus.
        </p>
        <Link to="/equipe/reveal" className="nv-btn nv-btn--soft nv-btn--sm">
          Relier son compte
        </Link>
      </div>
    );
  } else if (data.state === 'waiting') {
    content = (
      <p className={data.failing ? 'cwk-late' : 'cwk-text'}>
        {data.failing
          ? 'Reveal ne répond pas, et rien n’a encore été lu. Impera réessaie dans l’heure.'
          : 'Pas encore lu dans Reveal. Les chiffres arrivent dans l’heure.'}
      </p>
    );
  } else if (period !== undefined) {
    const unset = owner && sample.data?.minCount === null;
    content = (
      <>
        {data.failing ? (
          <p className="cwk-late" role="status">
            Reveal ne répond pas. Voici les derniers chiffres lus, Impera réessaie dans l’heure.
          </p>
        ) : null}
        {isSilent(period) ? (
          <p className="cwk-text">
            {self ? 'Tu n’as écrit' : `${subject.name} n’a écrit`} à aucun fan dans Reveal sur ces {days}{' '}
            jours.
          </p>
        ) : (
          <Figures key={days} period={period} creators={creators} subject={subject} tip={tip} />
        )}
        <p className="cwk-hint">
          {readText(data.readAt, period.to)} Seulement ce qui part de {self ? 'ton' : 'son'} compte Reveal.{' '}
          {isSilent(period) || !nothingCompared(period) ? null : unset ? (
            <>
              Pour comparer avec la période d’avant,{' '}
              <Link to="/reglages/alertes" hash={CHATTER_WORK_ANCHOR} className="cwk-link">
                choisis un minimum
              </Link>
              .{' '}
            </>
          ) : (
            'Pas encore de période à comparer. '
          )}
          {self && period.reply.kind === 'measured'
            ? 'Le délai est celui de ta première réponse, sur toute la période ; ton bilan, lui, compte chaque réponse, par moment de la journée. '
            : null}
          Rien ici ne change {self ? 'ta' : 'sa'} paie.
        </p>
      </>
    );
  }
  return (
    <section
      className="nv-plate nv-plate--pad cwk nv-enter"
      aria-label={self ? 'Ton travail dans Reveal' : 'Son travail dans Reveal'}
    >
      <div className="cwk-head">
        <h3 className="nv-h3">{self ? 'Ton travail dans Reveal' : 'Son travail dans Reveal'}</h3>
        {data?.state === 'read' ? (
          <ViewChoice label="Période" options={LENGTHS} value={days} onChange={setDays} />
        ) : null}
      </div>
      {content}
      {tip.element}
    </section>
  );
}
