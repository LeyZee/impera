import type { ToTalk, ToTalkFan } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useToTalk } from './api';
import { standingOf, TIER_WORDS, whenOf } from './view';
import './to-talk.css';

/**
 * « À qui parler » (accueil du chatteur, Charles 21/11): the method's order on his shift's creator. Payers who wait,
 * then the new ones, then the big payers gone quiet; each with his tier, what he spent and when he last bought, as
 * Reveal shows it. The one « À toi » already names in large is left to it. A doubt on age is said in red and never
 * listed: a human lifts it first.
 */
export function ToTalkCard({
  creatorId,
  now,
  led,
}: {
  creatorId: string;
  now: Date;
  /** The conversation « À toi » leads with; null when something else goes before it. */
  led: string | null;
}): JSX.Element | null {
  const read = useToTalk(creatorId);
  const data = read.data;
  // Silent while it loads or fails: Messages stays the way in.
  if (data === undefined) return null;
  const others = (fans: readonly ToTalkFan[]): readonly ToTalkFan[] =>
    fans.filter((fan) => fan.conversationId !== led);
  const left = others([...data.waiting, ...data.newcomers, ...data.silent]).length;
  if (left === 0 && data.ageHeld === 0) return null;
  return (
    <section className="nv-plate tt-card nv-enter" aria-labelledby="tt-title">
      <header className="tt-head">
        <h2 id="tt-title" className="nv-h3">
          {led === null ? 'À qui parler' : 'À qui parler ensuite'}
        </h2>
        {/* Recette navigation 27/11 (CH-02) : Messages lit la conversation, on écrit dans Reveal avec le copilote. */}
        {left === 0 ? null : (
          <span className="tt-hint tt-head__order">
            Dans cet ordre. Tu leur écris dans Reveal, le copilote de l’extension t’aide.
          </span>
        )}
      </header>
      <Group title="Payeurs qui attendent" fans={others(data.waiting)} creatorId={creatorId} now={now} />
      <Group title="Nouveaux à accueillir" fans={others(data.newcomers)} creatorId={creatorId} now={now} />
      <Group
        title="Gros fans silencieux"
        fans={others(data.silent)}
        creatorId={creatorId}
        now={now}
        action="Relancer"
      />
      <AgeHeld data={data} creatorId={creatorId} />
    </section>
  );
}

function Group({
  title,
  fans,
  creatorId,
  now,
  action = 'Ouvrir',
}: {
  title: string;
  fans: readonly ToTalkFan[];
  creatorId: string;
  now: Date;
  action?: string;
}): JSX.Element | null {
  if (fans.length === 0) return null;
  return (
    <div className="tt-group">
      <h3 className="nv-h3 tt-group__title">{title}</h3>
      <ul className="tt-list">
        {fans.map((fan) => {
          const when = whenOf(fan, now);
          return (
            <li key={fan.conversationId}>
              <Link
                to="/suivi"
                search={{ conversation: fan.conversationId, creatrice: creatorId }}
                className="tt-row nv-tap"
                aria-label={`${fan.fanDisplayName} : ${action.toLowerCase()} sa conversation dans Messages`}
              >
                <span className="tt-who">
                  <span className="tt-who__top">
                    <b className="tt-name">{fan.fanDisplayName}</b>
                    <Tier fan={fan} />
                  </span>
                  <span className="tt-standing nv-num">{standingOf(fan, now)}</span>
                </span>
                <span className="tt-when nv-num" data-long={when.long || undefined}>
                  {when.text}
                </span>
                <span className="nv-btn nv-btn--soft nv-btn--sm tt-go" aria-hidden="true">
                  {action}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Tier({ fan }: { fan: ToTalkFan }): JSX.Element | null {
  return fan.tier === null ? null : (
    <span className="tt-tier" data-tier={fan.tier}>
      {TIER_WORDS[fan.tier]}
    </span>
  );
}

function AgeHeld({ data, creatorId }: { data: ToTalk; creatorId: string }): JSX.Element | null {
  if (data.ageHeld === 0) return null;
  return (
    <Link to="/suivi" search={{ creatrice: creatorId }} className="tt-held nv-tap">
      <span className="tt-held__dot" aria-hidden="true" />
      <span className="tt-held__text">
        {data.ageHeld === 1
          ? '1 conversation bloquée : doute sur l’âge, un manager doit lever'
          : `${String(data.ageHeld)} conversations bloquées : doute sur l’âge, un manager doit lever`}
      </span>
      <span className="tt-held__see">Voir</span>
    </Link>
  );
}
