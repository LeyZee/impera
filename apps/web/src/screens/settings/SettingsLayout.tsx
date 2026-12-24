import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { Fragment, useState, useSyncExternalStore, type JSX } from 'react';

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
import { newModelsQuery, salesFeedsQuery, stoppedFeeds } from '@/settings/sales-feed/api';
import { newModelsLabel } from '@/settings/sales-feed/importing';
import { ServicesSection } from '@/settings/services/ServicesSection';
import { TelegramSection } from '@/settings/telegram/TelegramSection';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, SubNav, type SubNavItem } from '@/shell/layout';
import { screenLabel, type ScreenPath } from '@/shell/nav';
import { Empty } from '@/shell/states';
import { ScreenUsagePanel } from '@/usage/ScreenUsagePanel';
import { ViewDurationPanel } from '@/view-as/ViewDurationPanel';

import './settings.css';

/** One line of Réglages' list: a section, and what waits behind it. */
interface SettingsItem {
  readonly to: ScreenPath;
  readonly label: string;
  readonly count?: number;
  /** What the count is, for a screen reader and on hover (« 3 nouvelles créatrices sur Reveal »). */
  readonly countLabel?: string;
  /** Something stopped behind the line, said by a still red dot (a sales read stopped, recette L08-D02). */
  readonly alarm?: string;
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
 * The sections, one line each: on a phone all four groups, each under its title, with a chevron; on a computer the
 * group on screen alone (`label` its name, already lit in the tabs above).
 */
function SettingsList({ groups, label }: { groups: readonly SettingsGroup[]; label?: string }): JSX.Element {
  return (
    <nav className="rgl-list" aria-label={label ?? 'Réglages'}>
      {groups.map((group) => (
        <Fragment key={group.title}>
          <p className="nv-eyebrow rgl-list__group">
            {label === undefined ? group.title : 'Dans cet onglet'}
          </p>
          <ul className="rgl-list__items">
            {group.items.map((one) => (
              <li key={one.to}>
                <Link
                  to={one.to}
                  className="rgl-list__item"
                  activeOptions={{ exact: true, includeSearch: false }}
                  activeProps={{ 'aria-current': 'page' }}
                >
                  <span className="rgl-list__label">{one.label}</span>
                  {one.alarm === undefined ? null : (
                    <>
                      <span className="nv-dot nv-tone--bad" aria-hidden="true" title={one.alarm} />
                      <span className="sr-only">{`, ${one.alarm}`}</span>
                    </>
                  )}
                  {one.count === undefined || one.count === 0 ? null : one.countLabel === undefined ? (
                    <span className="nv-count">{one.count}</span>
                  ) : (
                    <>
                      <span className="nv-count" aria-hidden="true" title={one.countLabel}>
                        {one.count}
                      </span>
                      <span className="sr-only">{`, ${one.countLabel}`}</span>
                    </>
                  )}
                  <span className="rgl-list__chevron" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </nav>
  );
}

/**
 * Réglages: on a computer its four groups are tabs under the title, as in every section, and the group's sections a list
 * beside the one open (audit du 21/12, Design); on a phone the list of all of them is Réglages' screen and a section
 * opens on its own with a way back to it (GES-04), never two bars that scroll one under the other.
 */
export function SettingsLayout(): JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // A count read in the base: a failure or a wait shows the line bare, never a wrong number.
  const newModels = useQuery(newModelsQuery).data;
  const countLabel = newModels === undefined ? null : newModelsLabel(newModels);
  const feeds = useQuery(salesFeedsQuery).data;
  const isStopped = feeds !== undefined && stoppedFeeds(feeds).length > 0;
  const groups = GROUPS.map((group) => ({
    ...group,
    items: group.items.map((one) => {
      if (one.to !== '/reglages/ventes') return one;
      return {
        ...one,
        ...(newModels !== undefined && countLabel !== null ? { count: newModels.total, countLabel } : {}),
        ...(isStopped ? { alarm: 'lecture des ventes arrêtée' } : {}),
      };
    }),
  }));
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
  const group = groups.find((one) => one.items.some((item) => item.label === open?.label));
  // « Se déconnecter » lives in the account's menu, on the phone too (NAV-02, NAV-04).
  return (
    <Page className="rgl-page">
      {wide ? (
        <PageHeader
          title="Réglages"
          lead="Les réglages de toute l’agence."
          tabs={<SubNav label="Réglages" items={groups.map((one) => tabOf(one, one === group))} />}
        />
      ) : (
        <PageHeader
          {...(open === null
            ? {}
            : {
                eyebrow: (
                  // A section is a screen of its own here: the way back to the list, never « page actuelle » (NAV-09).
                  <Link
                    to="/reglages"
                    activeOptions={{ exact: true }}
                    className="nv-btn nv-btn--plain nv-btn--sm rgl-back"
                  >
                    <Icon name="back" />
                    Réglages
                  </Link>
                ),
              })}
          title={open?.label ?? 'Réglages'}
          // A section says its own first sentence: this one is the list's.
          {...(open === null ? { lead: 'Les réglages de toute l’agence.' } : {})}
        />
      )}
      {wide ? (
        <div className="rgl-body" data-alone={(group?.items.length ?? 0) < 2 || undefined}>
          {group === undefined || group.items.length < 2 ? null : (
            <SettingsList groups={[group]} label={group.title} />
          )}
          <div className="rgl-section">
            {/* An address that leads nowhere names itself in its own words. */}
            {open === null || lost ? null : <h2 className="nv-h2 rgl-section__title">{open.label}</h2>}
            <Outlet />
          </div>
        </div>
      ) : (
        <div className="rgl-body" data-open={open === null ? undefined : ''}>
          <SettingsList groups={groups} />
          <div className="rgl-section">
            <Outlet />
          </div>
        </div>
      )}
    </Page>
  );
}

/**
 * A group as a tab: it opens on its first section, and counts what waits in any of them, a read that stopped included,
 * so it is seen from the other groups too (recette L08-D02).
 */
function tabOf(group: SettingsGroup, current: boolean): SubNavItem {
  const count = group.items.reduce(
    (sum, one) => sum + (one.count ?? 0) + (one.alarm === undefined ? 0 : 1),
    0,
  );
  const words = group.items.flatMap((one) =>
    [one.alarm, one.countLabel].filter((word) => word !== undefined),
  );
  return {
    to: group.items[0]?.to ?? FIRST,
    label: group.title,
    current,
    ...(count === 0 ? {} : { count, ...(words.length === 0 ? {} : { countLabel: words.join(', ') }) }),
  };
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
    <div className="flex flex-col gap-4">
      <SecuritySection ownerId={userId} extensionLinks="watch" />
      {/* How long a view of a member's screen lasts (EQ-19): the owner's choice. */}
      <ViewDurationPanel />
      {/* What he opens and what he never does (ADR 0201): read by him alone. */}
      <ScreenUsagePanel />
    </div>
  );
}
