import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { Fragment, useState, useSyncExternalStore, type JSX } from 'react';

import { useSettingsStates } from './states';

import { SecuritySection } from '@/security/SecuritySection';
import { AgentsSection } from '@/settings/agents/AgentsSection';
import { BudgetSection } from '@/settings/ai-budget/BudgetSection';
import { aiBudgetQueryKey } from '@/settings/ai-budget/api';
import { AiUsageSection } from '@/settings/ai-usage/AiUsageSection';
import { AlertsSection } from '@/settings/alerts/AlertsSection';
import { BackupsSection } from '@/settings/backups/BackupsSection';
import { BillingSection } from '@/settings/billing/BillingSection';
import { InstagramCard } from '@/settings/instagram/InstagramCard';
import { LinkServiceCard } from '@/settings/link-service/LinkServiceCard';
import { PayRulesSection } from '@/settings/pay/PayRulesSection';
import { SalesFeedSection } from '@/settings/sales-feed/SalesFeedSection';
import { ServicesSection } from '@/settings/services/ServicesSection';
import { TelegramSection } from '@/settings/telegram/TelegramSection';
import { Icon } from '@/shell/Icon';
import { StateWord } from '@/shell/StateWord';
import { Page, PageHeader } from '@/shell/layout';
import { screenLabel, type ScreenPath } from '@/shell/nav';
import { Empty } from '@/shell/states';
import { ScreenUsageLine } from '@/usage/ScreenUsageLine';
import { ViewDurationLine } from '@/view-as/ViewDurationLine';

import './settings.css';

/** One line of Réglages' list: a section. */
interface SettingsItem {
  readonly to: ScreenPath;
  readonly label: string;
}

/** A group of Réglages' list: a short title in sentence case, then its sections. */
interface SettingsGroup {
  readonly title: string;
  readonly items: readonly SettingsItem[];
}

const item = (to: ScreenPath): SettingsItem => ({ to, label: screenLabel(to) });

/**
 * Réglages is the owner's alone (NAV-18): every page of it is served to the owner only, and the appearance, which is
 * everyone's, lives in the account's menu (NAV-03). The AI keys, the platforms' sales feeds (CRM-01), the AI spend and
 * credits (ADR 0091), the bots and groups (P3-03, P3-07), the alerts (P4-01), the accounts' pay rules (EQ-03), what
 * each invoice prints (EQ-06), the backups (ADR 0028) and the security of every account (SEC-04).
 * Four groups, never nine tabs (GES-04, decided on 16/11), those of ADR 0134 § 6:
 * Connexions (Plateformes, Bots Telegram), IA, Argent, Protection (« Sécurité » until 21/11, the name of its last screen). The addresses keep their words (`/reglages/ventes`,
 * `/reglages/telegram`): only what the screens are called changed.
 * Every section is the owner's, as the routes guard them: a section a role could not open would not be listed.
 */
const GROUPS: readonly SettingsGroup[] = [
  { title: 'Connexions', items: [item('/reglages/ventes'), item('/reglages/telegram')] },
  {
    title: 'IA',
    // What the AI costs moved to Lyah › Coût (navigation validée le 06/12): it is read, not set. The guide left
    // Réglages for /aide, from the account's menu (names of 06/12).
    items: [item('/reglages/modeles-ia'), item('/reglages/agents-connectes')],
  },
  { title: 'Argent', items: [item('/reglages/regles-de-paie'), item('/reglages/facturation')] },
  {
    title: 'Protection',
    items: [item('/reglages/alertes'), item('/reglages/sauvegardes'), item('/reglages/securite')],
  },
];

/** The section Réglages opens on, on a computer: the list's first. */
const FIRST: ScreenPath = '/reglages/ventes';

/** The section open, by the address; `null` on Réglages itself, the list. */
function openItem(pathname: string): SettingsItem | null {
  const path = pathname.replace(/\/+$/u, '');
  return GROUPS.flatMap((group) => group.items).find((one) => one.to === path) ?? null;
}

/** A computer's width, where the list stands beside the section (settings.css folds it under 821 px). */
const WIDE = '(min-width: 821px)';
const wideQuery = (): MediaQueryList | null => (typeof matchMedia === 'function' ? matchMedia(WIDE) : null);
function subscribeWide(listener: () => void): () => void {
  const list = wideQuery();
  list?.addEventListener('change', listener);
  return () => {
    list?.removeEventListener('change', listener);
  };
}
const useWide = (): boolean =>
  useSyncExternalStore(
    subscribeWide,
    () => wideQuery()?.matches ?? false,
    () => false,
  );

/**
 * The sections, one line each, under their group's title: its name, then where it stands (« À jour », « Un compte sans
 * règles »), so that what waits is seen before it is opened.
 */
function SettingsList(): JSX.Element {
  const states = useSettingsStates();
  return (
    <nav className="rgl-list" aria-label="Réglages">
      {GROUPS.map((group) => (
        <Fragment key={group.title}>
          <p className="nv-eyebrow rgl-list__group">{group.title}</p>
          <ul className="rgl-list__items">
            {group.items.map((one) => {
              const state = states[one.to];
              return (
                <li key={one.to}>
                  <Link
                    to={one.to}
                    className="rgl-list__item"
                    aria-label={state === undefined ? one.label : `${one.label}, ${state.text}`}
                    activeOptions={{ exact: true, includeSearch: false }}
                    activeProps={{ 'aria-current': 'page' }}
                  >
                    <span className="rgl-list__words" aria-hidden="true">
                      <span className="rgl-list__label">{one.label}</span>
                      {state === undefined ? null : <StateWord tone={state.tone}>{state.text}</StateWord>}
                    </span>
                    <Icon name="next" className="rgl-list__go" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}
    </nav>
  );
}

/**
 * Réglages: one list of all its sections, beside the one open on a computer (« ok maquette », 23/12: one level, never
 * tabs then a list); on a phone the list is Réglages' screen and a section opens on its own with a way back to it
 * (GES-04).
 */
export function SettingsLayout(): JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // An address under Réglages that leads nowhere (recette 04/12, L07-13): said in the section's place, under one title,
  // and on a phone too, where the list alone would read as if the link had opened Réglages.
  // The router then matches Réglages alone, its deepest route short of the address (as the shell reads it, NAV-01).
  const lost = useRouterState({
    select: (state) => {
      const deepest = (state.matches.at(-1)?.pathname ?? '').replace(/\/+$/u, '');
      return deepest === '/reglages' && state.location.pathname.replace(/\/+$/u, '') !== '/reglages';
    },
  });
  const open = lost ? LOST : openItem(pathname);
  const wide = useWide();
  // « Se déconnecter » lives in the account's menu, on the phone too (NAV-02, NAV-04).
  return (
    <Page className="rgl-page">
      {wide || open === null ? (
        <PageHeader title="Réglages" />
      ) : (
        <PageHeader
          eyebrow={
            // A section is a screen of its own here: the way back to the list, never « page actuelle » (NAV-09).
            <Link
              to="/reglages"
              activeOptions={{ exact: true }}
              className="nv-btn nv-btn--plain nv-btn--sm rgl-back"
            >
              <Icon name="back" />
              Réglages
            </Link>
          }
          title={open.label}
        />
      )}
      <div className="rgl-body" data-open={open === null ? undefined : ''}>
        <SettingsList />
        <div className="rgl-section">
          {/* An address that leads nowhere names itself in its own words. */}
          {!wide || open === null || lost ? null : <h2 className="nv-h2 rgl-section__title">{open.label}</h2>}
          <Outlet />
        </div>
      </div>
    </Page>
  );
}

/** What the header says over an address under Réglages that leads nowhere. */
const LOST = { label: 'Page introuvable' } as const;

/** The page of an address under Réglages that leads nowhere: the header already says it, the way back is Réglages. */
export function SettingsNotFound(): JSX.Element {
  return (
    <Empty
      plate
      icon={<Icon name="search" size={20} />}
      className="nv-notfound"
      title="L’adresse est mal écrite, ou la page a changé de place."
      action={
        <Link to="/reglages" className="nv-btn nv-btn--soft">
          Retour aux Réglages
        </Link>
      }
    />
  );
}

/** Réglages itself: the list on a phone; on a computer, where the list stands beside a section, its first one. */
export function SettingsHome(): JSX.Element | null {
  const wide = useWide();
  return wide ? <Navigate to={FIRST} replace /> : null;
}

/** Réglages › Modèles IA: the Services page of P3-03, as the Connecteurs thread built it. */
export function AiModelsPage(): JSX.Element {
  // One server, two reads: when it is silent, the keys' card says it once and the budget's keeps quiet (ETA-05).
  const client = useQueryClient();
  const [down, setDown] = useState(false);
  return (
    <div className="sv-page">
      <ServicesSection
        onDown={setDown}
        onRetry={() => void client.refetchQueries({ queryKey: aiBudgetQueryKey })}
      />
      <BudgetSection quiet={down} />
    </div>
  );
}

/** Lyah › Coût (ADR 0091): what the AI costs, live, and when to recharge its credits. */
export function AiUsagePage(): JSX.Element {
  return <AiUsageSection />;
}

/** Réglages › Agents connectés (ADR 0026 § 3, ADR 0105 § 1): the owner's agents, their tokens and what they read. */
export function AgentsPage(): JSX.Element {
  return <AgentsSection />;
}

/**
 * Réglages › Plateformes: the key of each platform's sales feed, its webhook and the owner's links (CRM-01), then the
 * key of the redirect service (INS-02), then her Instagram account read only (INS-01).
 */
export function SalesFeedPage(): JSX.Element {
  return (
    <div className="sv-page">
      <SalesFeedSection />
      <LinkServiceCard />
      <InstagramCard />
    </div>
  );
}

/** Réglages › Alertes: her own alerts and the system's, on each creator (P4-01). */
export function AlertsPage(): JSX.Element {
  return <AlertsSection />;
}

/** Réglages › Bots Telegram: the bots of the creators' channels (ADR 0080, 27/11/2026). */
export function TelegramPage(): JSX.Element {
  return <TelegramSection />;
}

/** Réglages › Règles de paie: each account's currency, VAT, platform commission and source of sales (EQ-03). */
export function PayRulesPage(): JSX.Element {
  return <PayRulesSection />;
}

/** Réglages › Facturation: the agency's identity, service, payment terms and logo on each invoice (EQ-06). */
export function BillingPage(): JSX.Element {
  return <BillingSection />;
}

/** Réglages › Sauvegardes: the nightly export and the restore test (EQ-17, ADR 0028). */
export function BackupsPage(): JSX.Element {
  return <BackupsSection />;
}

/** Réglages › Sécurité (SEC-04): the owner's sessions and backup codes, and every account's second factor. */
export function SecurityPage({ userId }: { userId: string }): JSX.Element {
  return (
    <SecuritySection ownerId={userId} extensionLinks="watch">
      {/* How long a view of a member's screen lasts (EQ-19): the owner's choice. */}
      <ViewDurationLine />
      {/* What he opens and what he never does (ADR 0201): read by him alone. */}
      <ScreenUsageLine />
    </SecuritySection>
  );
}
