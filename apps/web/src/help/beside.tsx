import { railKindOf, type Me } from '@impera/contracts';
import { createContext, useContext, useId, useMemo, useState, type JSX, type ReactNode } from 'react';

import { french, Guide } from './Guide';
import { HELP, type HelpAudience, type HelpGuide } from './guides';

import { NavIcon } from '@/shell/NavIcon';

/**
 * The person's colour, the only one of the help (choix de Charles du 21/11) : or pour le propriétaire, bleu pour le
 * manager, violet pour le chatteur, rose pour la modèle, taken from the content hues so both themes hold.
 */
export const AUDIENCE_COLOUR: Readonly<Record<HelpAudience, string>> = {
  owner: 'var(--nv-content-6)',
  manager: 'var(--nv-content-1)',
  chatter: 'var(--nv-content-5)',
  creator: 'var(--nv-content-2)',
};

/** Whose guide a person reads: the owner's, a creator's, a manager's; anyone else on the team reads the chatter's. */
export function audienceOf(user: Me): HelpAudience {
  const kind = railKindOf(user);
  return kind === 'owner' || kind === 'creator' || kind === 'manager' ? kind : 'chatter';
}

/**
 * The guides folded beside their screen (demande de Charles du 21/11 : « petits guides repliés à côté du geste »), by
 * the screen's address and by whose guide it is. Only screens that are on main, only a guide whose gesture is done on
 * that very screen, and not where the screen already explains it (Réglages › Sauvegardes has its own « Comment se joue un
 * essai »); the same guide stays whole in Moi › Aide (Réglages › Aide for the owner).
 */
export const GUIDES_BESIDE: Readonly<Record<string, Partial<Record<HelpAudience, readonly string[]>>>> = {
  '/': { owner: ['choisir-le-mode-de-l-ia', 'un-fan-a-l-age-douteux'], manager: ['un-fan-a-l-age-douteux'] },
  '/creatrices': { owner: ['mettre-une-creatrice-en-route'] },
  '/suivi/alertes': { owner: ['une-alerte-urgente'], manager: ['une-alerte'] },
  '/equipe/planning': { manager: ['construire-le-planning'] },
  '/equipe/rapports': { manager: ['valider-les-rapports-de-fin-de-shift'] },
  '/equipe/membres': { owner: ['ajouter-un-membre'] },
  '/equipe/annonces': { manager: ['une-annonce-a-l-equipe'] },
  '/paie/quinzaine': { owner: ['cloturer-la-quinzaine'] },
  '/paie/primes-malus': { manager: ['primes-et-malus'] },
  '/lyah/playground': { manager: ['corriger-l-ia'] },

  '/lyah/cout': { owner: ['surveiller-le-cout-de-l-ia'] },
  '/reglages/agents-connectes': { owner: ['brancher-un-agent-ia'] },
  '/reglages/telegram': { owner: ['publier-sur-son-canal'] },
  '/reglages/regles-de-paie': { owner: ['ppv-achete-apres-le-shift'] },
  '/reglages/securite': { owner: ['ton-code-a-deux-facteurs'] },
  '/planning': {
    chatter: ['tes-dispos', 'echanger-un-shift', 'demander-un-conge', 'tes-shifts-dans-ton-calendrier'],
  },
  '/commissions': { chatter: ['ta-commission-et-tes-factures'] },
  '/contenu': { creator: ['deposer-ton-contenu'] },
  '/semaine': { creator: ['ta-semaine-de-tournage', 'tes-dispos-cam'] },
  '/moi/trophees': { chatter: ['ton-rang-et-ta-progression'] },
  '/moi/compte': { manager: ['ton-code-a-deux-facteurs'], chatter: ['ton-code-a-deux-facteurs'] },
  '/moi/liens': { creator: ['tes-liens'] },
  '/moi/profil': { creator: ['ta-persona'] },
};

interface Beside {
  readonly guides: readonly HelpGuide[];
  readonly colour: string;
}

/** The guides of the screen on display; read by the page's header, which folds them under its title. */
const BesideContext = createContext<Beside | null>(null);

/** The guides `audience` reads beside the screen at `pathname`, in the order given. */
export function guidesBeside(pathname: string, audience: HelpAudience): readonly HelpGuide[] {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/u, '') : pathname;
  const ids = GUIDES_BESIDE[path]?.[audience] ?? [];
  return ids.flatMap((id) => HELP[audience].guides.filter((guide) => guide.id === id));
}

export function GuidesBesideProvider({
  user,
  pathname,
  children,
}: {
  user: Me;
  pathname: string;
  children: ReactNode;
}): JSX.Element {
  const audience = audienceOf(user);
  const value = useMemo<Beside | null>(() => {
    const guides = guidesBeside(pathname, audience);
    return guides.length === 0 ? null : { guides, colour: AUDIENCE_COLOUR[audience] };
  }, [pathname, audience]);
  return <BesideContext.Provider value={value}>{children}</BesideContext.Provider>;
}

/**
 * A page's guides (Nuit pro § header, audit des dashboards du 21/12): a « ? » among the header's actions, never a line
 * that pushes the content of a screen read every day; pressed, « Pas à pas » opens under the header, each guide folded,
 * and closes on the same button or on another screen. `null` outside the shell or on a screen without a guide.
 */
export function useGuidesBeside(): {
  readonly button: JSX.Element;
  readonly panel: JSX.Element | null;
} | null {
  const beside = useContext(BesideContext);
  const id = useId();
  // What is open is this screen's own: another screen's guides start closed.
  const [openFor, setOpenFor] = useState<Beside | null>(null);
  if (beside === null) return null;
  const isOpen = openFor === beside;
  return {
    button: (
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-page__help"
        aria-label="Pas à pas"
        title={`Pas à pas : ${beside.guides.map((guide) => french(guide.title)).join(' · ')}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => {
          setOpenFor(isOpen ? null : beside);
        }}
      >
        <NavIcon name="help" />
      </button>
    ),
    panel: isOpen ? (
      <section id={id} className="nv-page__guides" aria-label="Pas à pas">
        {beside.guides.map((guide) => (
          <Guide key={guide.id} guide={guide} colour={beside.colour} />
        ))}
      </section>
    ) : null,
  };
}
