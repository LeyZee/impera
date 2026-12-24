import { railKindOf, type Me } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import type { JSX, ReactNode } from 'react';

import { Icon } from '../shell/Icon';

import { PublicBrand } from './PublicBrand';
import './first-welcome.css';

import { useCreators } from '@/creators/api';
import { usePhone } from '@/her-phone/phone';
import { HerWelcome } from '@/her-phone/welcome/HerWelcome';
import { isStandalone, platformOf } from '@/pwa/install';
import { pushState } from '@/pwa/push';
import { useMyShifts } from '@/scheduling/api';
import { swapShiftLine } from '@/scheduling/model';
import { readerZone } from '@/scheduling/time';
import { fetchOwnPasskeys } from '@/security/api';

/**
 * The welcome of a first sign-in (recette 27/11, P1, maquette validée par Charles le 27/11): shown once, right after
 * the backup codes and the offer of Face ID, before the app. One page per role: the model's three settings of a minute,
 * the chatter's three steps before his first shift, the manager's places to look and what stays the owner's. Every
 * step opens its own page; « plus tard » opens the app, and what is not done waits in « À faire » or in Réglages. One
 * big button calls, the steps' own stay soft (recette 04/12, L03-02).
 */
export type WelcomeRole = 'creator' | 'chatter' | 'manager';

/**
 * Who gets a welcome, and which: the one of the menu the account has (recette 04/12, L07-09). A manager on leave has
 * the chatter's menu, so the chatter's welcome; an agency account without a team record is no role of its own
 * (Charles, 04/12/2026) and gets the chatter's too. The owner sets the agency up himself and has none; a member who is
 * not at work (suspended, gone) none either, his Aujourd'hui says why (recette 04/12, L03-29).
 */
export function welcomeRoleOf(user: Me): WelcomeRole | null {
  const kind = railKindOf(user);
  if (kind === 'owner') return null;
  if (kind === 'creator') return 'creator';
  if (user.team?.status === 'suspended' || user.team?.status === 'left') return null;
  return kind === 'manager' ? 'manager' : 'chatter';
}

/**
 * The address she opened before the welcome came in its place (recette L08-B08: a notification's link), so that its
 * last button resumes it; `null` for the app's root, where each role's own home is the place to go.
 */
export function askedAddress(location: Pick<Location, 'pathname' | 'search' | 'hash'>): string | null {
  if (location.pathname === '' || location.pathname === '/') return null;
  return `${location.pathname}${location.search}${location.hash}`;
}

const firstNameOf = (user: Me): string => user.name.trim().split(/\s+/u)[0] ?? '';

export function FirstWelcome({
  user,
  role,
  asked = null,
  onGo,
}: {
  user: Me;
  role: WelcomeRole;
  /** The address she opened, resumed by the last button (`askedAddress`); `null` goes to her home. */
  asked?: string | null;
  /** Leaves the welcome for this page of the app. */
  onGo: (to: string) => void;
}): JSX.Element {
  const name = firstNameOf(user);
  const phone = usePhone();
  // On her phone, one thing a screen (maquette du 24/12).
  if (role === 'creator' && phone)
    return (
      <HerWelcome
        name={name}
        onDone={() => {
          onGo(asked ?? '/aujourdhui');
        }}
      />
    );
  return (
    <main className="nv-aura fw">
      <section className="nv-plate nv-plate--pad fw__card" aria-labelledby="fw-title">
        <PublicBrand page="Bienvenue" />
        {role === 'creator' ? (
          <CreatorWelcome name={name} asked={asked} onGo={onGo} />
        ) : role === 'chatter' ? (
          <ChatterWelcome name={name} asked={asked} onGo={onGo} />
        ) : (
          <ManagerWelcome name={name} user={user} asked={asked} onGo={onGo} />
        )}
      </section>
    </main>
  );
}

function Hello({ name, lead, children }: { name: string; lead: string; children?: ReactNode }): JSX.Element {
  return (
    <div className="fw__hello nv-enter" style={{ '--nv-i': 0 }}>
      <h1 id="fw-title" className="fw__title">
        {name === '' ? 'Bienvenue' : `Bienvenue, ${name}`}
      </h1>
      <p className="fw__lead">{lead}</p>
      {children}
    </div>
  );
}

const CHECK = <Icon name="done" />;

function Step({
  n,
  next = false,
  title,
  text,
  action,
  done = null,
  calls = true,
  onClick,
}: {
  n: number;
  /** The first step still to do: the one the eye reads after the greeting. */
  next?: boolean;
  /** Its button in neon when it is next; `false` where the foot's big button already calls to it (L03-02). */
  calls?: boolean;
  title: string;
  text: string;
  action: string;
  /** Said in place of the button once the step is done. */
  done?: string | null;
  onClick: () => void;
}): JSX.Element {
  return (
    <li
      className="fw__step nv-tile nv-enter"
      style={{ '--nv-i': n }}
      data-done={done === null ? undefined : 'true'}
      data-next={next && done === null ? 'true' : undefined}
    >
      <span className="fw__num" aria-hidden="true">
        {done === null ? n : CHECK}
      </span>
      <span className="fw__what">
        <b>{title}</b>
        <span>{text}</span>
      </span>
      {done === null ? (
        <button
          type="button"
          className={next && calls ? 'nv-btn nv-btn--neon nv-btn--sm' : 'nv-btn nv-btn--soft nv-btn--sm'}
          onClick={onClick}
        >
          {action}
        </button>
      ) : (
        <span className="fw__state">{done}</span>
      )}
    </li>
  );
}

function CreatorWelcome({
  name,
  asked,
  onGo,
}: {
  name: string;
  asked: string | null;
  onGo: (to: string) => void;
}): JSX.Element {
  // A key added just before (the offer after the backup codes) shows as done; a read that fails offers it again.
  const keys = useQuery({ queryKey: ['passkeys', 'own'], queryFn: fetchOwnPasskeys, retry: false });
  const hasKey = (keys.data?.length ?? 0) > 0;
  const installed = isStandalone();
  // Her notifications, read from this browser: « Activées » once on, as the two steps above say theirs (L04-13).
  const push = useQuery({ queryKey: ['push', 'state'], queryFn: pushState, retry: false });
  // A computer has no Face ID nor home screen: its words say what it has (recette L04-13).
  const phone = platformOf(navigator.userAgent, navigator.maxTouchPoints) !== 'other';
  return (
    <>
      <Hello
        name={name}
        lead="Ton espace est prêt. Trois réglages d’une minute, et l’agence s’occupe du reste."
      />
      <ol className="fw__steps">
        <Step
          n={1}
          next={!hasKey}
          title={phone ? 'Connexion avec Face ID' : 'Connexion avec une clé d’accès'}
          text={
            phone
              ? 'Un geste suffit pour entrer, sans mot de passe ni code.'
              : 'Touch ID, Windows Hello ou ton téléphone : un geste suffit, sans mot de passe ni code.'
          }
          action="Activer"
          done={hasKey ? 'Activée' : null}
          onClick={() => {
            onGo('/moi/compte');
          }}
        />
        {/* Recette navigation 27/11 (MOD-03) : sur iPhone, les notifications n'arrivent que dans Impera posée sur
            l'écran d'accueil ; l'installation vient donc avant elles, et une app déjà posée la montre faite. */}
        <Step
          n={2}
          next={hasKey && !installed}
          title={phone ? 'Mets Impera sur ton écran d’accueil' : 'Installe Impera sur ton ordinateur'}
          text={
            phone
              ? 'Elle s’ouvre comme une app, en plein écran.'
              : 'Elle s’ouvre comme une app, dans sa fenêtre.'
          }
          action="Me montrer"
          done={installed ? 'Faite' : null}
          onClick={() => {
            onGo('/aide/installer');
          }}
        />
        <Step
          n={3}
          next={hasKey && installed}
          title="Active les notifications"
          text="Tu sais tout de suite quand l’agence te demande un contenu, ou qu’un fan achète."
          action="Activer"
          done={push.data === 'on' ? 'Activées' : null}
          onClick={() => {
            onGo('/notifications');
          }}
        />
      </ol>
      <p className="nv-note fw__info nv-enter" style={{ '--nv-i': 4 }}>
        Chaque jour, <b>« Ma journée »</b> te dit quoi déposer, trois choses au plus. Tu coches quand c’est
        fait.
      </p>
      <div className="fw__foot nv-enter" style={{ '--nv-i': 5 }}>
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            onGo(asked ?? '/aujourdhui');
          }}
        >
          {asked === null ? 'Voir ma journée' : 'Continuer'}
        </button>
        {/* Face ID lives in Moi › Sécurité, the notifications in Moi › Préférences: « dans Moi » says both (L04-13). */}
        <p className="fw__note">Ce qui n’est pas fait t’attendra dans Moi.</p>
      </div>
    </>
  );
}

function ChatterWelcome({
  name,
  asked,
  onGo,
}: {
  name: string;
  asked: string | null;
  onGo: (to: string) => void;
}): JSX.Element {
  const shifts = useMyShifts().data;
  const first = shifts?.current ?? shifts?.next ?? null;
  return (
    <>
      <Hello
        name={name}
        lead="Avant ton premier shift, trois choses à faire sur ton ordinateur. Compte dix minutes."
      />
      <ol className="fw__steps">
        <Step
          n={1}
          next
          calls={false}
          title="Installe l’extension Impera"
          text="Ton outil pendant le shift : dans Chrome, à côté de Reveal."
          action="Installer"
          onClick={() => {
            onGo('/aide/extension');
          }}
        />
        <Step
          n={2}
          title="Relie-la à ton compte"
          text="Dans Moi › Compte, « Relier l’extension » : un code à coller dans l’extension, une fois par navigateur."
          action="Relier"
          onClick={() => {
            onGo('/moi/compte');
          }}
        />
        <Step
          n={3}
          title="Complète ton dossier"
          text="Tes coordonnées et ta facturation : sans elles, pas de facture à ton nom."
          action="Remplir"
          onClick={() => {
            onGo('/moi/dossier');
          }}
        />
      </ol>
      {first === null ? null : (
        <p className="nv-note fw__info nv-enter" style={{ '--nv-i': 4 }}>
          {/* Never « premier »: the account may already have shifts behind it (recette L05-171). */}
          {shifts?.current === null || shifts?.current === undefined
            ? 'Ton prochain shift'
            : 'Ton shift en cours'}{' '}
          : <b>{swapShiftLine(first.startsAt, first.endsAt, first.creatorName, readerZone())}</b>
        </p>
      )}
      <div className="fw__foot nv-enter" style={{ '--nv-i': 5 }}>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          onClick={() => {
            onGo('/aide/extension');
          }}
        >
          Commencer par l’extension
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm fw__later"
          onClick={() => {
            onGo(asked ?? '/');
          }}
        >
          Plus tard
        </button>
        <p className="fw__note">Ces étapes restent dans « À faire » tant qu’elles ne sont pas faites.</p>
      </div>
    </>
  );
}

function ManagerWelcome({
  name,
  user,
  asked,
  onGo,
}: {
  name: string;
  user: Me;
  asked: string | null;
  onGo: (to: string) => void;
}): JSX.Element {
  const mine = new Set<string>(user.creatorIds);
  const creators = (useCreators().data ?? []).filter((creator) => mine.has(creator.id));
  return (
    <>
      <Hello name={name} lead="Tu veilles sur les créatrices qui te sont confiées et sur leurs chatteurs.">
        {creators.length === 0 ? null : (
          <ul className="fw__chips" aria-label="Tes créatrices">
            {creators.map((creator) => (
              <li key={creator.id} className="nv-chip">
                {creator.displayName}
              </li>
            ))}
          </ul>
        )}
      </Hello>
      <ol className="fw__steps">
        <Step
          n={1}
          next
          calls={false}
          title="Dashboard, chaque matin"
          text="Ce qui attend : les fans sans réponse, les rapports à valider."
          action="Ouvrir"
          onClick={() => {
            onGo('/');
          }}
        />
        <Step
          n={2}
          title="Messages, pendant les shifts"
          text="Les conversations en direct, et la main à reprendre quand Lyah s’arrête."
          action="Ouvrir"
          onClick={() => {
            onGo('/suivi');
          }}
        />
        <Step
          n={3}
          title="Équipe › Planning"
          text="Les shifts de la semaine : tu y remplaces un absent."
          action="Ouvrir"
          onClick={() => {
            onGo('/equipe/planning');
          }}
        />
      </ol>
      <div className="fw__role nv-enter" style={{ '--nv-i': 4 }}>
        <div className="fw__col nv-tile">
          <h2 className="nv-eyebrow">Toi</h2>
          <ul>
            <li>Valider les rapports</li>
            <li>Poser un malus</li>
            <li>Rendre la main à Lyah</li>
          </ul>
        </div>
        <div className="fw__col nv-tile">
          <h2 className="nv-eyebrow">Le propriétaire</h2>
          <ul>
            <li>Primes, prix, paie</li>
            <li>Activer une persona</li>
            <li>Ajouter un membre</li>
          </ul>
        </div>
      </div>
      <div className="fw__foot nv-enter" style={{ '--nv-i': 5 }}>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          onClick={() => {
            onGo(asked ?? '/');
          }}
        >
          {asked === null ? 'Ouvrir le Dashboard' : 'Continuer'}
        </button>
        <p className="fw__note">
          L’extension s’installe depuis Moi › Compte › Aide : elle sert aussi à reprendre une conversation.
        </p>
      </div>
    </>
  );
}
