import type { ContentStock, CreatorLimits, Me, TrophyCase } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { Row, Rows } from '../parts';
import { openSheet } from '../store';

import { StreakCard } from './StreakCard';
import { streakViewOf } from './streak';
import { aheadWords } from './words';

import { SoundsToggle } from '@/rewards/SoundsToggle';
import { useHerTrophyCase } from '@/rewards/api';
import { earnedCount } from '@/rewards/case/arrange';
import { dayOf, readerZone } from '@/scheduling/time';
import { useMyLimits } from '@/screens/today/her-limits/api';
import { AppearanceChoice } from '@/shell/AppearanceChoice';
import { Avatar } from '@/shell/Avatar';
import { Dialog } from '@/shell/Dialog';
import { readAppearance, type Appearance } from '@/shell/appearance';
import { Meter } from '@/shell/figures/figures';
import { Page } from '@/shell/layout';
import { useStock } from '@/stock/api';

const APPEARANCE: Readonly<Record<Appearance, string>> = { night: 'Nuit', day: 'Jour', device: 'Appareil' };

/**
 * Moi, on her phone (maquette validée par Charles le 24/12): who she is, what she has won and what she has ahead, then
 * everything about her a tap away. Nothing here waits on her: what does is in Aujourd'hui.
 */
export function HerMe({ user }: { user: Me }): JSX.Element {
  const trophies = useHerTrophyCase(true).data;
  const stock = useStock({ kind: 'self' }).data;
  const limits = useMyLimits().data;
  const [looks, setLooks] = useState(false);
  const streak = streakViewOf(trophies, dayOf(new Date(), readerZone()));
  return (
    <Page className="hp-page">
      <header className="hp-who">
        <Avatar kind="creator" name={user.name} size={56} />
        <h1>{user.name}</h1>
      </header>
      {streak === null ? null : <StreakCard streak={streak} />}
      <div className="hp-duo">
        <Trophies read={trophies} />
        <Contents stock={stock} />
      </div>
      <Rows label="Avec l’agence">
        <Row
          icon="message"
          title="Écrire à l’agence"
          onOpen={() => {
            openSheet('agency');
          }}
        />
        <Row
          icon="calendar"
          title="Je serai absente"
          onOpen={() => {
            openSheet('absence');
          }}
        />
        <Row
          icon="blocked"
          title="Mes limites"
          end={countOf(limits)}
          onOpen={() => {
            openSheet('limits');
          }}
        />
      </Rows>
      <Rows label="Sur moi">
        <Row
          icon="care"
          title="Ce que l’agence sait de moi"
          detail="Mon portrait, rubrique par rubrique"
          link={{ to: '/moi/profil' }}
        />
        <Row
          icon="chatter"
          title="Ce que mon équipe sait de moi"
          detail="Mes réponses, et ce dont je ne parle pas"
          link={{ to: '/aujourdhui/ce-que-ton-equipe-sait' }}
        />
        <Row icon="link" title="Mes liens" link={{ to: '/moi/liens' }} />
      </Rows>
      <Rows label="Mon appli">
        <Row icon="notifications" title="Notifications" link={{ to: '/notifications' }} />
        <Row
          icon="night"
          title="Apparence et sons"
          end={APPEARANCE[readAppearance()]}
          onOpen={() => {
            setLooks(true);
          }}
        />
        <Row icon="security" title="Connexion et appareils" link={{ to: '/moi/compte' }} />
        <Row icon="help" title="Aide" link={{ to: '/aide' }} />
      </Rows>
      {looks ? (
        <Dialog
          title="Apparence et sons"
          onClose={() => {
            setLooks(false);
          }}
        >
          <div className="hp-looks">
            <AppearanceChoice bare />
            <p className="hp-quiet">
              «&nbsp;Appareil&nbsp;» suit le réglage clair ou sombre de ton téléphone.
            </p>
            <div className="hp-looks__line">
              <span>Un son quand tu gagnes un trophée</span>
              <SoundsToggle user={user} />
            </div>
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}

const countOf = (limits: CreatorLimits | undefined): string | null =>
  limits === undefined || limits.stops.length === 0 ? null : String(limits.stops.length);

function Trophies({ read }: { read: TrophyCase | undefined }): JSX.Element {
  const [won, all] = read === undefined ? [0, 0] : [earnedCount(read), read.items.length];
  return (
    <Link to="/moi/trophees" className="hp-card hp-duo__card">
      <h2 className="nv-h3">Trophées</h2>
      {all === 0 ? null : (
        <>
          <span className="hp-quiet nv-num">
            {won} sur {all}
          </span>
          <Meter percent={(won / all) * 100} colour="var(--nv-ink)" />
        </>
      )}
    </Link>
  );
}

function Contents({ stock }: { stock: ContentStock | undefined }): JSX.Element {
  return (
    <Link to="/contenu" className="hp-card hp-duo__card">
      <h2 className="nv-h3">Mes contenus</h2>
      {stock === undefined ? null : <span className="hp-quiet nv-num">{aheadWords(stock)}</span>}
    </Link>
  );
}
