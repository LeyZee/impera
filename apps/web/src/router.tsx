import {
  awaitsTeamRecord,
  ContentDropIdSchema,
  CreatorIdSchema,
  CustomOrderIdSchema,
  TrackingLinkPlacementSchema,
  type CreatorId,
  type CustomOrderId,
  type DropCategory,
  type Me,
  ReleaseIdSchema,
  ReleasePartKindSchema,
  type ReleasePartKind,
  type TrackingLinkPlacement,
} from '@impera/contracts';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { useCallback, useEffect, useEffectEvent, useRef, type JSX } from 'react';

import { followCreator } from './agent/followed';
import { scopedCreatorId, scopedOf, useCreatorScope } from './agent/scope';
import { useCreators } from './creators/api';
import {
  CREATOR_GONE,
  creatorsSearch,
  legacyCreatorsSearch,
  parseCreatorsSearch,
  sheetOf,
  sheetsFor,
} from './creators/search';
import { isPhoneWidth, usePhone } from './her-phone/phone';
import { openDrop } from './her-phone/store';
import { pageChange, pageChangesPlay } from './her-phone/transition';
import { lazyScreen, screen } from './lib/screen';
import { parsePaySearch } from './payroll/model';
import { CreatorRewardRevealGate } from './rewards/CreatorRewardRevealGate';
import { playsTheGame } from './rewards/api';
import { myPlanningSearch, teamPlanningSearch } from './scheduling/calendar';
import { myAwayOf } from './scheduling/model';
import { parseAgendaSearch, viewOf, vueOf } from './screens/agenda/search';
import { DROP_TILES } from './screens/content/model';
import {
  agencySelectionOf,
  agencySearch,
  dashboardSearch,
  parseDashboardSearch,
  periodOf,
} from './screens/dashboard/logic';
import type { Open as AnswerOpen } from './screens/fans/AnswerPage';
import { meHomeOf } from './screens/me/MeNav';
import type { MyPlanningSearch } from './screens/planning/MyPlanningPage';
import type { ReleaseHome } from './screens/releases/ReleasePage';
import { parseSalesSearch } from './screens/sales/view';
import { parseReportsSearch, parseTeamSearch } from './screens/team/model';
import { AGENCY_SUIVI, readsFans, SuiviNav } from './screens/tracking/SuiviNav';
import { parseTrackingSearch } from './screens/tracking/view';
import { AppShell } from './shell/AppShell';
import { scopesCreators } from './shell/CreatorScope';
import { ErrorPage } from './shell/ErrorPage';
import { NotFoundPage } from './shell/NotFoundPage';
import { ScreenPending } from './shell/ScreenPending';
import { ACCOUNT_SECURITY, canOpen, HELP_PATH, railOf, sectionOf, securityPathOf } from './shell/nav';
import { TO_VALIDATE, parseStockSearch } from './stock/search';

// Each screen is downloaded when it is first shown, not with the app's first load. The router waits for the file
// before it changes page, and starts fetching it as soon as a link is hovered or touched (`defaultPreload`). A route
// that picks between several screens says which with `screen`.
const HerKnownPage = lazyScreen(() => import('./ask-her/her/HerKnownPage'), 'HerKnownPage');
const HerQuestionsPage = lazyScreen(() => import('./ask-her/her/HerQuestionsPage'), 'HerQuestionsPage');
const CreatorsPage = lazyScreen(() => import('./creators/CreatorsPage'), 'CreatorsPage');
const HelpPage = lazyScreen(() => import('./help/HelpPage'), 'HelpPage');
const HerContents = lazyScreen(() => import('./her-phone/contents/HerContents'), 'HerContents');
const HerGains = lazyScreen(() => import('./her-phone/gains/HerGains'), 'HerGains');
const HerDayPage = lazyScreen(() => import('./her-phone/week/HerDayPage'), 'HerDayPage');
const HerWeek = lazyScreen(() => import('./her-phone/week/HerWeek'), 'HerWeek');
const LyahOverviewPage = lazyScreen(() => import('./lyah/overview/LyahOverviewPage'), 'LyahOverviewPage');
const ExtensionLinkPage = lazyScreen(() => import('./pwa/ExtensionLinkPage'), 'ExtensionLinkPage');
const ExtensionPage = lazyScreen(() => import('./pwa/ExtensionPage'), 'ExtensionPage');
const InstallPage = lazyScreen(() => import('./pwa/InstallPage'), 'InstallPage');
const NotificationsPage = lazyScreen(() => import('./pwa/NotificationsPage'), 'NotificationsPage');
const RevealHelpPage = lazyScreen(() => import('./pwa/RevealHelpPage'), 'RevealHelpPage');
const AgendaPage = lazyScreen(() => import('./screens/agenda/AgendaPage'), 'AgendaPage');
const ContentPage = lazyScreen(() => import('./screens/content/ContentPage'), 'ContentPage');
const ScriptPage = lazyScreen(() => import('./screens/content/ScriptPage'), 'ScriptPage');
const DashboardPage = lazyScreen(() => import('./screens/dashboard/DashboardPage'), 'DashboardPage');
const AgencyPage = lazyScreen(() => import('./screens/dashboard/agency/AgencyPage'), 'AgencyPage');
const ManagerPage = lazyScreen(() => import('./screens/dashboard/manager/ManagerPage'), 'ManagerPage');
const AnswerPage = lazyScreen(() => import('./screens/fans/AnswerPage'), 'AnswerPage');
const HerProfilePage = lazyScreen(() => import('./screens/me/HerProfilePage'), 'HerProfilePage');
const MyAccountPage = lazyScreen(() => import('./screens/me/MyAccountPage'), 'MyAccountPage');
const MyCalendarLinkPage = lazyScreen(() => import('./screens/me/MyCalendarLinkPage'), 'MyCalendarLinkPage');
const MyFilePage = lazyScreen(() => import('./screens/me/MyFilePage'), 'MyFilePage');
const MyHome = lazyScreen(() => import('./screens/me/MyHome'), 'MyHome');
const MyLinksPage = lazyScreen(() => import('./screens/me/MyLinksPage'), 'MyLinksPage');
const MyOwnInvoicesPage = lazyScreen(() => import('./screens/me/MyOwnInvoicesPage'), 'MyOwnInvoicesPage');
const MyReviewPage = lazyScreen(() => import('./screens/me/MyReviewPage'), 'MyReviewPage');
const MyTrophiesPage = lazyScreen(() => import('./screens/me/MyTrophiesPage'), 'MyTrophiesPage');
const HerOrdersEntry = lazyScreen(() => import('./screens/orders/HerOrdersEntry'), 'HerOrdersEntry');
const HerOrdersPage = lazyScreen(() => import('./screens/orders/HerOrdersPage'), 'HerOrdersPage');
const CommissionsPage = lazyScreen(() => import('./screens/pay/CommissionsPage'), 'CommissionsPage');
const EntriesPage = lazyScreen(() => import('./screens/pay/EntriesPage'), 'EntriesPage');
const ExportsPage = lazyScreen(() => import('./screens/pay/ExportsPage'), 'ExportsPage');
const GoalsPage = lazyScreen(() => import('./screens/pay/GoalsPage'), 'GoalsPage');
const InvoicesPage = lazyScreen(() => import('./screens/pay/InvoicesPage'), 'InvoicesPage');
const MyInvoicesPage = lazyScreen(() => import('./screens/pay/MyInvoicesPage'), 'MyInvoicesPage');
const PeriodPage = lazyScreen(() => import('./screens/pay/PeriodPage'), 'PeriodPage');
const PeriodsPage = lazyScreen(() => import('./screens/pay/PeriodsPage'), 'PeriodsPage');
const MyPlanningPage = lazyScreen(() => import('./screens/planning/MyPlanningPage'), 'MyPlanningPage');
const PublicationsPage = lazyScreen(
  () => import('./screens/publications/PublicationsPage'),
  'PublicationsPage',
);
const PublicationsTodayPage = lazyScreen(() => import('./screens/publications/TodayPage'), 'TodayPage');
const PublicationsWeekPage = lazyScreen(() => import('./screens/publications/WeekPage'), 'WeekPage');
const ReleasePage = lazyScreen(() => import('./screens/releases/ReleasePage'), 'ReleasePage');
const SchedulePage = lazyScreen(() => import('./screens/releases/SchedulePage'), 'SchedulePage');
const EarningsPage = lazyScreen(() => import('./screens/sales/EarningsPage'), 'EarningsPage');
const HerFansPage = lazyScreen(() => import('./screens/sales/HerFansPage'), 'HerFansPage');
const AiModelsPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'AiModelsPage');
const AgentsPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'AgentsPage');
const AiUsagePage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'AiUsagePage');
const AlertsPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'AlertsPage');
const BackupsPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'BackupsPage');
const BillingPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'BillingPage');
const PayRulesPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'PayRulesPage');
const SalesFeedPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'SalesFeedPage');
const SecurityPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'SecurityPage');
const SettingsHome = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'SettingsHome');
const SettingsLayout = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'SettingsLayout');
const SettingsNotFound = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'SettingsNotFound');
const TelegramPage = lazyScreen(() => import('./screens/settings/SettingsLayout'), 'TelegramPage');
const SourcesPage = lazyScreen(() => import('./screens/sources/SourcesPage'), 'SourcesPage');
const AnnouncementsPage = lazyScreen(() => import('./screens/team/AnnouncementsPage'), 'AnnouncementsPage');
const MemberFilePage = lazyScreen(() => import('./screens/team/MemberFilePage'), 'MemberFilePage');
const MembersPage = lazyScreen(() => import('./screens/team/MembersPage'), 'MembersPage');
const PlanningPage = lazyScreen(() => import('./screens/team/PlanningPage'), 'PlanningPage');
const ReportsPage = lazyScreen(() => import('./screens/team/ReportsPage'), 'ReportsPage');
const RevealPage = lazyScreen(() => import('./screens/team/RevealPage'), 'RevealPage');
const CreatorTodayPage = lazyScreen(() => import('./screens/today/CreatorTodayPage'), 'CreatorTodayPage');
const TodayPage = lazyScreen(() => import('./screens/today/TodayPage'), 'TodayPage');
const HerArrivalPage = lazyScreen(() => import('./screens/today/arrival/HerArrivalPage'), 'HerArrivalPage');
const ChatterTrackingPage = lazyScreen(
  () => import('./screens/tracking/ChatterTrackingPage'),
  'ChatterTrackingPage',
);
const TrackingPage = lazyScreen(() => import('./screens/tracking/TrackingPage'), 'TrackingPage');
const AlertHistoryPage = lazyScreen(
  () => import('./screens/tracking/history/AlertHistoryPage'),
  'AlertHistoryPage',
);
const ChannelPostPage = lazyScreen(() => import('./screens/train/ChannelPostPage'), 'ChannelPostPage');
const CorrectionsPage = lazyScreen(() => import('./screens/train/CorrectionsPage'), 'CorrectionsPage');
const PlaygroundPage = lazyScreen(() => import('./screens/train/PlaygroundPage'), 'PlaygroundPage');
const TrainLayout = lazyScreen(() => import('./screens/train/TrainLayout'), 'TrainLayout');
const StructuresPage = lazyScreen(() => import('./scripts/StructuresPage'), 'StructuresPage');
const AccountSecurityPage = lazyScreen(() => import('./security/AccountSecurityPage'), 'AccountSecurityPage');
const InstagramReturnPage = lazyScreen(
  () => import('./settings/instagram/InstagramReturnPage'),
  'InstagramReturnPage',
);
const Vitrine = lazyScreen(() => import('./shell/Vitrine'), 'Vitrine');
const MyStockPage = lazyScreen(() => import('./stock/MyStockPage'), 'MyStockPage');
const WeeklyReviewPage = lazyScreen(() => import('./weekly-review/WeeklyReviewPage'), 'WeeklyReviewPage');

/** What every screen can read: who is signed in, and how to sign out. Given by `App` once the session is known. */
export interface RouterContext {
  readonly user: Me;
  readonly onSignOut: () => void;
}

/** What the shell says when the route guard sends someone to the first tab of their rail (NAV-21). */
export const NOT_YOURS = 'Cette page n’est pas dans ton espace.';

const rootRoute = createRootRouteWithContext<RouterContext>()({
  // A section outside the account's rail sends it to its first tab (ADR 0024); the server's 403 stays the barrier.
  beforeLoad: ({ context, location }) => {
    const rail = railOf(context.user);
    const section = sectionOf(location.pathname);
    if (section !== null && !canOpen(rail, section)) {
      // The app's own address (the manifest's `start_url`, opened at each launch) is coming home, not someone else's
      // link: no word for it.
      if (location.pathname === '/') {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
        throw redirect({ to: rail.home, replace: true });
      }
      // Said once on arrival (NAV-21): a link pasted from someone else's space is not a broken app. The word rides
      // with the redirect, in the history's state: each arrival has its own, even on the address already shown.
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: rail.home, replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: function Root() {
    const { user, onSignOut } = rootRoute.useRouteContext();
    return <AppShell user={user} onSignOut={onSignOut} />;
  },
});

/**
 * The creator the menu's selector is set on, for the accounts that have it (`scopesCreators`), `null` on « Toutes ».
 * While the creators are read, the stored choice is trusted, so that her screen does not open on the agency's first;
 * once read, a creator no longer listed counts as « Toutes ».
 */

function useScopedCreator(enabled: boolean): string | null {
  const { chosen } = useCreatorScope();
  const read = useCreators();
  if (!enabled) return null;
  return read.isSuccess ? (scopedOf(read.data, chosen)?.id ?? null) : chosen;
}

/** `?creatrice=` of a screen that shows one creator: anything but a creator's id reads as none. */
const parseNamedCreator = (search: Record<string, unknown>): { readonly creatrice?: CreatorId } => {
  const creator = CreatorIdSchema.safeParse(search['creatrice']);
  return creator.success ? { creatrice: creator.data } : {};
};

/** Diffusion › Sources: her, and the source opened, so that « back » closes it. */
const parseSources = (
  search: Record<string, unknown>,
): { readonly creatrice?: CreatorId; readonly source?: TrackingLinkPlacement } => {
  const source = TrackingLinkPlacementSchema.safeParse(search['source']);
  return { ...parseNamedCreator(search), ...(source.success && { source: source.data }) };
};

/**
 * The creator a one-creator screen shows: the one its address names, without moving the selector (A1, 27/11), else the
 * selector's. An address that names a creator the list does not hold (archived, or not the reader's) is said through
 * `onGone`, never another creator's page in silence (PRO1-16).
 */
function useNamedCreator(named: CreatorId | undefined, enabled: boolean, onGone: () => void): string | null {
  const listed = useCreators();
  const scoped = useScopedCreator(enabled);
  const gone =
    named !== undefined &&
    listed.isSuccess &&
    !listed.isFetching &&
    !listed.data.some((creator) => creator.id === named);
  const leave = useEffectEvent(onGone);
  useEffect(() => {
    if (gone) leave();
  }, [gone]);
  return named !== undefined && !gone ? named : scoped;
}

const dashboard = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: parseDashboardSearch,
  // A creator has one page, her sheet (ADR 0200): for the accounts that open it, an address that names her on the
  // Dashboard leads there. The Dashboard is the whole agency, whatever the selector is set on.
  beforeLoad: ({ context, search }) => {
    if (search.creatrice === undefined || !scopesCreators(context.user)) return;
    const creator = CreatorIdSchema.safeParse(search.creatrice);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({
      to: '/creatrices',
      search: creatorsSearch('overview', creator.success ? creator.data : null),
      replace: true,
    });
  },
  component: screen(
    function Dashboard() {
      const { user } = rootRoute.useRouteContext();
      const search = dashboard.useSearch();
      const navigate = dashboard.useNavigate();
      // A link that names her opens her Dashboard, and she is followed from then on (recette 05/11, PRO-28).
      const agency = scopesCreators(user);
      useEffect(() => {
        if (search.creatrice === undefined || agency) return;
        followCreator(search.creatrice);
      }, [search, agency]);
      const rail = railOf(user);
      // An active manager opens on who answers and who waits, the owner on the agency's month (« Ok maquette », 21/12).
      if (agency && user.role !== 'owner') {
        return (
          <ManagerPage
            userId={user.id}
            reviewsReports={canOpen(rail, '/equipe')}
            opensTracking={canOpen(rail, '/suivi')}
          />
        );
      }
      // The agency's figures are the owner's and an active manager's (ADR 0078 § 1): his Dashboard opens on them.
      if (agency) {
        const selection = agencySelectionOf(search);
        return (
          <AgencyPage
            selection={selection}
            onSelection={(next) => void navigate({ search: agencySearch(next), replace: true })}
            onCreator={(id, day) => {
              const creator = CreatorIdSchema.safeParse(id);
              if (!creator.success) return;
              const sheet = creatorsSearch('overview', creator.data);
              void navigate({
                to: '/creatrices',
                search: day === undefined ? sheet : { ...sheet, jour: day },
              });
            }}
            forOwner
            reviewsReports={canOpen(rail, '/equipe')}
            opensTracking={canOpen(rail, '/suivi')}
            canAddCreator
          />
        );
      }
      return (
        <DashboardPage
          period={periodOf(search)}
          onPeriod={(next) =>
            void navigate({ search: dashboardSearch(next, search.creatrice), replace: true })
          }
          onCreator={(id) => void navigate({ search: dashboardSearch(periodOf(search), id), replace: true })}
          forOwner={false}
          reviewsReports={canOpen(rail, '/equipe')}
          opensTracking={canOpen(rail, '/suivi')}
          canAddCreator={user.role === 'owner'}
          asked={search.creatrice}
          onLeave={() => void navigate({ search: dashboardSearch(periodOf(search)), replace: true })}
        />
      );
    },
    [ManagerPage, AgencyPage, DashboardPage],
  ),
});
const creators = createRoute({
  getParentRoute: () => rootRoute,
  path: '/creatrices',
  validateSearch: parseCreatorsSearch,
  // Her hours (P3-14), her access (CR-02) and the agency's percentage (CR-04) are the owner's alone, her agenda (CR-05)
  // the owner's and an active manager's, who opens nothing else: anyone lands on their first sheet, never on a page
  // the server would refuse.
  beforeLoad: ({ context, search, location }) => {
    // An address of the tabs before the seven (ADR 0149 § 5) leads to where its screen lives now, the creator kept:
    // her links to Diffusion › Sources, the others to their tab, their view or their card of Compte.
    const raw: Record<string, unknown> = location.search;
    if (raw['onglet'] === 'liens') {
      const creatrice = search.creatrice;
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({
        to: '/publications/liens',
        search: creatrice === undefined ? {} : { creatrice },
        replace: true,
      });
    }
    const legacy = legacyCreatorsSearch(raw);
    if (legacy !== null) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({
        to: '/creatrices',
        search: legacy.search,
        replace: true,
        ...(legacy.hash === undefined ? {} : { hash: legacy.hash }),
      });
    }
    const sheets = sheetsFor(context.user);
    const first = sheets[0];
    // No tab named opens Aperçu; a member without it (a chatter reads her persona alone) lands on his first sheet.
    // Only on her sheet: the list has no tab, and an address of the list never carries one (NAV-10).
    const landsElsewhere = search.onglet === undefined && first !== 'overview';
    if (
      first !== undefined &&
      search.creatrice !== undefined &&
      (landsElsewhere || !sheets.includes(sheetOf(search)))
    ) {
      // A word brought by an earlier guard (Structures sends here) goes on with this second step. A sheet asked by name
      // and refused says why, as any page that is not one's (PIL-26); no sheet asked lands on the first one, silently.
      const notice = location.state.notice ?? (search.onglet === undefined ? undefined : NOT_YOURS);
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({
        to: '/creatrices',
        search: creatorsSearch(first, search.creatrice ?? null),
        replace: true,
        ...(notice === undefined ? {} : { state: { notice } }),
      });
    }
  },
  component: screen(
    function Creators() {
      const search = creators.useSearch();
      const creatrice = search.creatrice;
      const navigate = creators.useNavigate();
      const tab = sheetOf(search);
      // Here the address is the choice (ADR 0134 § 3): her sheet sets the selector on her, the list on « Toutes ». The
      // menu's link carries the creator chosen, so that Créatrices opens on her.
      return (
        <CreatorsPage
          tab={tab}
          creatorId={creatrice ?? null}
          day={search.jour ?? null}
          onCreator={(id) => void navigate({ search: creatorsSearch(tab, id) })}
          folderId={search.dossier ?? null}
          onFolder={(id) => void navigate({ search: creatorsSearch(tab, creatrice ?? null, id) })}
        />
      );
    },
    [CreatorsPage],
  ),
});
/**
 * Créatrices › Structures (SC-01 lot c): the agency's script structures, the owner's alone as the server writes them;
 * anyone else lands on Créatrices.
 */
const scriptStructures = createRoute({
  getParentRoute: () => rootRoute,
  path: '/creatrices/structures',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/creatrices', replace: true, state: { notice: NOT_YOURS } });
    }
    // With a creator chosen, the structures are a view of her sheet's Scripts (ADR 0149 § 5); on « Toutes » there is no
    // sheet to open them in, and this page stays theirs.
    const creator = CreatorIdSchema.safeParse(scopedCreatorId());
    if (creator.success) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({
        to: '/creatrices',
        search: creatorsSearch('structures', creator.data),
        replace: true,
      });
    }
  },
  component: StructuresPage,
});
/**
 * Diffusion › Sources (ex Liens, ex Trafic; ADR 0134 § 5, ADR 0149 § 2, ADR 0206): what brings fans to a creator and what
 * they bring. The owner's, as Diffusion is; the root's guard sends anyone else to their first screen.
 */
const traffic = createRoute({
  getParentRoute: () => publications,
  path: '/liens',
  validateSearch: parseSources,
  component: screen(
    function Traffic() {
      const { user } = rootRoute.useRouteContext();
      const { creatrice, source } = traffic.useSearch();
      const navigate = traffic.useNavigate();
      const shown = useNamedCreator(creatrice, scopesCreators(user), () => {
        void navigate({ search: {}, replace: true, state: { notice: CREATOR_GONE } });
      });
      return (
        <SourcesPage
          scoped={shown}
          canEdit={user.role === 'owner'}
          picksInMenu={scopesCreators(user)}
          source={source ?? null}
          onSource={(next) => {
            void navigate({
              search: {
                ...(creatrice !== undefined && { creatrice }),
                ...(next !== null && { source: next }),
              },
            });
          }}
        />
      );
    },
    [SourcesPage],
  ),
});
/** Trafic's old address (and every link to it) opens Diffusion › Sources, the creator it names kept. */
const trafficMoved = createRoute({
  getParentRoute: () => rootRoute,
  path: '/trafic',
  beforeLoad: ({ search }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/publications/liens', search, replace: true });
  },
});
// Suivi › Fans became the first tab of each creator (écran des fans, maquette validée le 27/11): its address leads
// there, the creator the selector is set on kept (ADR 0134 § 10: shared links keep working). Anyone who does not read
// her fans is sent back to his own Suivi.
const fansList = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suivi/fans',
  beforeLoad: ({ context }) => {
    if (!readsFans(context.user)) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/suivi', replace: true, state: { notice: NOT_YOURS } });
    }
    const chosen = CreatorIdSchema.safeParse(scopedCreatorId());
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({
      to: '/creatrices',
      search: creatorsSearch('fans', chosen.success ? chosen.data : null),
      replace: true,
    });
  },
});
// The address Fans had as a section of its own: shared links and bookmarks keep working (ADR 0134 § 10).
const fansOld = createRoute({
  getParentRoute: () => rootRoute,
  path: '/fans',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/suivi/fans', replace: true });
  },
});

/** The line open beside « À répondre », read from its address (recette 04/12, L07-11). */
function openedFan(fan: string | undefined, creatrice: string | undefined): AnswerOpen | null {
  const creator = CreatorIdSchema.safeParse(creatrice);
  return fan === undefined || !creator.success ? null : { creatorId: creator.data, conversationId: fan };
}

/** Whether Suivi is « À répondre » for this account: the owner's and an active manager's menus (écran des fans). */
function agencyTracking(user: Me): boolean {
  const kind = railOf(user).kind;
  return kind === 'owner' || kind === 'manager';
}

const tracking = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suivi',
  validateSearch: parseTrackingSearch,
  // For the agency, Suivi opens on « À répondre » (écran des fans, 27/11) and the conversations have their own address:
  // a link to one of them keeps working (ADR 0134 § 10).
  beforeLoad: ({ context, search }) => {
    if (agencyTracking(context.user) && search.conversation !== undefined) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/suivi/conversations', search, replace: true });
    }
  },
  component: screen(
    function Tracking() {
      const { conversation, creatrice, alerte, fan, chez, filtre } = tracking.useSearch();
      const navigate = tracking.useNavigate();
      const { user } = rootRoute.useRouteContext();
      const rail = railOf(user);
      // A link that names her conversation's creator leaves the selector as it is (A1, 27/11): when the selector is on
      // another creator, the list shows them all for this visit, so that her line is on screen.
      const chooses = scopesCreators(user);
      const chosen = useScopedCreator(chooses);
      const scoped = creatrice !== undefined && chosen !== null && chosen !== creatrice ? null : chosen;
      const props = {
        selected: conversation ?? null,
        selectedCreator: creatrice ?? null,
        alertAt: alerte ?? null,
        onSelect: (id: string | null) =>
          void navigate({
            search: {
              ...(id === null ? {} : { conversation: id }),
              ...(filtre === 'jamais' ? { filtre } : {}),
            },
          }),
        canDecide: user.role !== 'creator',
        // Only the owner adds a creator (Créatrices): no one else is asked to (DASH-13).
        canAddCreator: user.role === 'owner',
        liftsStop: user.role === 'owner',
      };
      if (agencyTracking(user)) {
        const only = CreatorIdSchema.safeParse(chez);
        // Kept with the line open: its reload and « Précédent » find the same list again.
        const narrowed = {
          ...(chez === undefined ? {} : { chez }),
          ...(filtre === undefined ? {} : { filtre }),
        };
        return (
          <AnswerPage
            nav={<SuiviNav agency />}
            canAddCreator={user.role === 'owner'}
            liftsStop={user.role === 'owner'}
            opened={openedFan(fan, creatrice)}
            onOpen={(open) =>
              void navigate({
                search:
                  open === null
                    ? narrowed
                    : { fan: open.conversationId, creatrice: open.creatorId, ...narrowed },
              })
            }
            view={{ creatorId: only.success ? only.data : null, touched: filtre === 'phrase' }}
            onView={(view) =>
              void navigate({
                search: {
                  ...(view.creatorId === null ? {} : { chez: view.creatorId }),
                  ...(view.touched ? { filtre: 'phrase' } : {}),
                },
              })
            }
          />
        );
      }
      // A chatter reads Suivi within his shift (EQ-13): outside it, the page says so; away, it says that (CHAT-09).
      return rail.kind === 'chatter' ? (
        <ChatterTrackingPage
          {...props}
          userId={user.id}
          away={myAwayOf(user)}
          silent={filtre === 'jamais' ? { creatorId: null } : null}
          onSilent={(silent) => void navigate({ search: silent === null ? {} : { filtre: 'jamais' } })}
        />
      ) : (
        <TrackingPage {...props} only={scoped} nav={<SuiviNav />} />
      );
    },
    [AnswerPage, ChatterTrackingPage, TrackingPage],
  ),
});
/** The conversations of Suivi, for the agency, now that « À répondre » opens the section. */
const trackingConversations = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suivi/conversations',
  validateSearch: parseTrackingSearch,
  beforeLoad: ({ context, search }) => {
    if (!agencyTracking(context.user)) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/suivi', search, replace: true });
    }
  },
  component: screen(
    function TrackingConversations() {
      const { conversation, creatrice, alerte, chez, filtre } = trackingConversations.useSearch();
      const navigate = trackingConversations.useNavigate();
      const chosen = useScopedCreator(true);
      const named = creatrice ?? (filtre === 'jamais' ? chez : undefined);
      const scoped = named !== undefined && chosen !== null && chosen !== named ? null : chosen;
      const { user } = rootRoute.useRouteContext();
      const narrowed = filtre === 'jamais' ? { filtre, ...(chez === undefined ? {} : { chez }) } : undefined;
      return (
        <TrackingPage
          selected={conversation ?? null}
          selectedCreator={creatrice ?? null}
          alertAt={alerte ?? null}
          onSelect={(id: string | null) =>
            void navigate({ search: { ...(id === null ? {} : { conversation: id }), ...narrowed } })
          }
          silent={narrowed === undefined ? null : { creatorId: chez ?? null }}
          onSilent={(silent) =>
            void navigate({
              search:
                silent === null
                  ? {}
                  : { filtre: 'jamais', ...(silent.creatorId === null ? {} : { chez: silent.creatorId }) },
            })
          }
          canDecide
          canAddCreator={user.role === 'owner'}
          liftsStop={user.role === 'owner'}
          only={scoped}
          nav={<SuiviNav agency />}
          section={AGENCY_SUIVI}
          agency
        />
      );
    },
    [TrackingPage],
  ),
});
/**
 * Suivi › Historique des alertes (P4-01): whoever reads the whole creator, as the server serves it (owner, operator).
 * A creator never opens Suivi (the root sends her home); a chatter is sent to his own Suivi.
 */
const trackingAlerts = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suivi/alertes',
  validateSearch: parseTrackingSearch,
  beforeLoad: ({ context }) => {
    if (railOf(context.user).kind === 'chatter') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/suivi', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function TrackingAlerts() {
      const { conversation } = trackingAlerts.useSearch();
      const navigate = trackingAlerts.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <AlertHistoryPage
          selected={conversation ?? null}
          onSelect={(id) => void navigate({ search: id === null ? {} : { conversation: id } })}
          canDecide={user.role !== 'creator'}
          isOwner={user.role === 'owner'}
          nav={<SuiviNav agency={agencyTracking(user)} />}
          section={AGENCY_SUIVI}
        />
      );
    },
    [AlertHistoryPage],
  ),
});

/** « Tes premiers messages », hers, opened from Aujourd'hui (Charles, 24/12): any other account goes home. */
const herArrival = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aujourdhui/premiers-messages',
  beforeLoad: ({ context }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    if (context.user.role !== 'creator') throw redirect({ to: '/aujourdhui', replace: true });
  },
  component: HerArrivalPage,
});
const today = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aujourdhui',
  // A creator's day is who chats for her (ADR 0042 § 8); a chatter's, his own shift.
  component: screen(
    function Today() {
      const { user } = rootRoute.useRouteContext();
      return user.role === 'creator' ? (
        <>
          <CreatorTodayPage name={user.name} viewed={user.viewAs !== null} />
          <CreatorRewardRevealGate user={user} />
        </>
      ) : (
        <TodayPage user={user} />
      );
    },
    [CreatorTodayPage, TodayPage],
  ),
});
const hersOnly = ({ context }: { context: { user: Me } }): void => {
  if (context.user.role === 'creator') return;
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
  throw redirect({ to: '/aujourdhui', replace: true, state: { notice: NOT_YOURS } });
};
/** What her team asks her, one question at a time (ADR 0210). */
const herQuestions = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aujourdhui/questions',
  beforeLoad: hersOnly,
  component: HerQuestionsPage,
});
const herKnown = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aujourdhui/ce-que-ton-equipe-sait',
  beforeLoad: hersOnly,
  component: HerKnownPage,
});
/**
 * Agenda, the creator's alone (CR-05, ADR 0042 § 8): her day (`?jour=`), her week (`?vue=semaine`) or her month
 * (`?vue=mois`); on her phone, her
 * week in one view, and a day hour by hour (`?vue=jour`). Any other account is sent home by the root, as this section is not on its rail.
 */
const agenda = createRoute({
  getParentRoute: () => rootRoute,
  path: '/semaine',
  validateSearch: parseAgendaSearch,
  component: screen(
    function Agenda() {
      const { user } = rootRoute.useRouteContext();
      const search = agenda.useSearch();
      const phone = usePhone();
      const navigate = agenda.useNavigate();
      return (
        <>
          <CreatorRewardRevealGate user={user} />
          {!phone ? (
            <AgendaPage
              day={search.jour ?? null}
              view={viewOf(search)}
              orders={<HerOrdersEntry />}
              onDay={(day) =>
                void navigate({
                  search: ({ vue }) => ({
                    ...(day === null ? {} : { jour: day }),
                    ...(vue === undefined ? {} : { vue }),
                  }),
                  replace: true,
                })
              }
              onView={(view) =>
                void navigate({
                  search: ({ jour }) => ({
                    ...(jour === undefined ? {} : { jour }),
                    ...vueOf(view),
                  }),
                })
              }
            />
          ) : search.vue === 'jour' ? (
            <HerDayPage day={search.jour ?? null} />
          ) : (
            <HerWeek day={search.jour ?? null} />
          )}
        </>
      );
    },
    [AgendaPage, HerOrdersEntry, HerDayPage, HerWeek],
  ),
});
/**
 * Agenda › Commandes de fans, the creator's alone (maquette « Commandes de fans », Charles 06/12/2026): her fans' orders,
 * one opened by `?commande=`. Under Agenda's rail, so any other account is sent home by the root.
 */
const herOrders = createRoute({
  getParentRoute: () => rootRoute,
  path: '/agenda/commandes',
  validateSearch: (search: Record<string, unknown>): { readonly commande?: CustomOrderId } => {
    const parsed = CustomOrderIdSchema.safeParse(search['commande']);
    return parsed.success ? { commande: parsed.data } : {};
  },
  component: screen(
    function HerOrders() {
      const { commande } = herOrders.useSearch();
      const navigate = herOrders.useNavigate();
      const phone = usePhone();
      const { history } = useRouter();
      // Her phone's one arrow leads from an order to the list: back when she came from it, in its place when a card or a
      // notification led her here, so that the next one leaves the page.
      const fromList = useRef(false);
      useEffect(() => {
        if (commande === undefined) fromList.current = false;
      }, [commande]);
      return (
        <HerOrdersPage
          selected={commande ?? null}
          onSelect={(id) => {
            if (id !== null) {
              fromList.current = commande === undefined;
              void navigate({ search: { commande: id } });
            } else if (phone && fromList.current) history.back();
            else void navigate({ search: {}, replace: phone });
          }}
          onDeposit={(id) => {
            // On her phone the sheet opens over the order: she never leaves her page to drop something.
            if (phone) openDrop({ kind: 'order', order: id });
            else void navigate({ to: '/contenu', search: { commande: id } });
          }}
        />
      );
    },
    [HerOrdersPage],
  ),
});
/**
 * Chiffres, the creator's alone (ADR 0042 § 8): what her sales leave her, and in Fans her fans, a conversation opened
 * from one of them (`?conversation=`, which an old link still asks of Chiffres itself). Any other account is sent home
 * by the root, as this section is not on its rail.
 */
const sales = createRoute({
  getParentRoute: () => rootRoute,
  path: '/chiffres',
  validateSearch: parseSalesSearch,
  beforeLoad: ({ search }) => {
    if (search.conversation === undefined) return;
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/chiffres/fans', search, replace: true });
  },
  component: screen(
    function Gains() {
      return usePhone() ? <HerGains /> : <EarningsPage />;
    },
    [HerGains, EarningsPage],
  ),
});
const herFans = createRoute({
  getParentRoute: () => rootRoute,
  path: '/chiffres/fans',
  validateSearch: parseSalesSearch,
  component: screen(
    function HerFans() {
      const { conversation } = herFans.useSearch();
      const navigate = herFans.useNavigate();
      return (
        <HerFansPage
          selected={conversation ?? null}
          onSelect={(id) => void navigate({ search: id === null ? {} : { conversation: id } })}
        />
      );
    },
    [HerFansPage],
  ),
});
/** Agenda and Ventes became Semaine and Chiffres (navigation validée le 06/12): their old links keep working. */
const agendaMoved = createRoute({
  getParentRoute: () => rootRoute,
  path: '/agenda',
  beforeLoad: ({ search }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/semaine', search, replace: true });
  },
});
const salesMoved = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ventes',
  beforeLoad: ({ search }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/chiffres', search, replace: true });
  },
});
/**
 * Contenu, the creator's alone (CR-06 d, ADR 0055 § 8): what she is asked for, what she drops, where it is. Any other
 * account is sent home by the root, as this section is not on its rail.
 */
const content = createRoute({
  getParentRoute: () => rootRoute,
  path: '/contenu',
  // `?demande=`: Aujourd'hui's « Déposer » opens the sheet on that request (recette visuelle 16/11, CRE-01); `?depot=`,
  // the coffre's and her day's, on a tile of hers (recette MOD-06).
  validateSearch: (
    search: Record<string, unknown>,
  ): { readonly demande?: string; readonly depot?: DropCategory; readonly commande?: CustomOrderId } => {
    const { demande, depot } = search;
    const order = CustomOrderIdSchema.safeParse(search['commande']);
    const tile = DROP_TILES.find((category) => category === depot);
    return {
      ...(typeof demande === 'string' && /^[0-9a-f-]{36}$/iu.test(demande) ? { demande } : {}),
      ...(tile === undefined ? {} : { depot: tile }),
      ...(order.success ? { commande: order.data } : {}),
    };
  },
  component: screen(
    function Content() {
      const { user } = rootRoute.useRouteContext();
      const navigate = content.useNavigate();
      const { demande, depot, commande } = content.useSearch();
      const phone = usePhone();
      const forget = useCallback(
        () =>
          // From a fan's order on a computer, back to it: it says at once what became of it.
          void (commande === undefined || phone
            ? navigate({ to: '/contenu', replace: true })
            : navigate({ to: '/agenda/commandes', search: { commande }, replace: true })),
        [navigate, commande, phone],
      );
      return (
        <>
          {phone ? (
            <HerContents
              asked={demande ?? null}
              tile={depot ?? null}
              orderId={commande ?? null}
              onAsked={forget}
            />
          ) : (
            <ContentPage
              onOpenScript={(dropId) => void navigate({ to: '/contenu/script/$dropId', params: { dropId } })}
              asked={demande ?? null}
              tile={depot ?? null}
              orderId={commande ?? null}
              onAsked={forget}
            />
          )}
          <CreatorRewardRevealGate user={user} />
        </>
      );
    },
    [HerContents, ContentPage],
  ),
});
/** Mon coffre (ADR 0162 § 5): what she dropped, by use, with what the AI understood of each medium. */
const contentStock = createRoute({
  getParentRoute: () => rootRoute,
  path: '/contenu/coffre',
  validateSearch: parseStockSearch,
  component: screen(
    function ContentStock() {
      const { categorie } = contentStock.useSearch();
      const navigate = contentStock.useNavigate();
      const phone = usePhone();
      if (phone && categorie === undefined) return <HerContents first="stock" />;
      return (
        <MyStockPage
          opened={
            categorie === undefined
              ? null
              : categorie === TO_VALIDATE
                ? { kind: 'to_validate' }
                : { kind: 'category', category: categorie }
          }
          onOpen={(next) =>
            void navigate({
              search:
                next === null ? {} : { categorie: next.kind === 'to_validate' ? TO_VALIDATE : next.category },
            })
          }
          onDrop={(depot) => void navigate({ to: '/contenu', search: { depot } })}
        />
      );
    },
    [HerContents, MyStockPage],
  ),
});
/** Her script, card by card (SC-02 lot b2): a drop of hers, by its id; any other address goes back to Contenu. */
const contentScript = createRoute({
  getParentRoute: () => rootRoute,
  path: '/contenu/script/$dropId',
  beforeLoad: ({ params }) => {
    if (!ContentDropIdSchema.safeParse(params.dropId).success) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/contenu', replace: true });
    }
  },
  component: screen(
    function ContentScript() {
      const { dropId } = contentScript.useParams();
      const navigate = contentScript.useNavigate();
      return (
        <ScriptPage
          dropId={ContentDropIdSchema.parse(dropId)}
          onBack={() => void navigate({ to: '/contenu' })}
        />
      );
    },
    [ScriptPage],
  ),
});
const myPlanning = createRoute({
  getParentRoute: () => rootRoute,
  path: '/planning',
  validateSearch: (search: Record<string, unknown>): MyPlanningSearch => myPlanningSearch(search),
  component: screen(
    function MyPlanning() {
      const { user } = rootRoute.useRouteContext();
      const search = myPlanning.useSearch();
      const navigate = myPlanning.useNavigate();
      return (
        <MyPlanningPage
          userId={user.id}
          away={myAwayOf(user)}
          search={search}
          onSearch={(next) => void navigate({ search: next, replace: true })}
        />
      );
    },
    [MyPlanningPage],
  ),
});

/**
 * Agence › Publications (maquette validée le 03/12, ADR 0181): every network on one screen, the owner's; the root's guard
 * sends anyone else to their first screen. Its address opens À faire.
 */
const publications = createRoute({
  getParentRoute: () => rootRoute,
  path: '/publications',
  component: screen(
    function Publications() {
      return (
        <PublicationsPage>
          <Outlet />
        </PublicationsPage>
      );
    },
    [PublicationsPage],
  ),
});
const publicationsIndex = createRoute({
  getParentRoute: () => publications,
  path: '/',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/publications/a-faire', replace: true });
  },
});
/** « Essayer un post » (ex Entraîner › Post du canal): an action of Diffusion with its own page, not a tab (06/12). */
const publicationsTry = createRoute({
  getParentRoute: () => rootRoute,
  path: '/publications/essayer',
  validateSearch: parseNamedCreator,
  component: screen(
    function PublicationsTry() {
      const { user } = rootRoute.useRouteContext();
      const { creatrice } = publicationsTry.useSearch();
      const navigate = publicationsTry.useNavigate();
      const shown = useNamedCreator(creatrice, scopesCreators(user), () => {
        void navigate({ search: {}, replace: true, state: { notice: CREATOR_GONE } });
      });
      return <ChannelPostPage scoped={shown} />;
    },
    [ChannelPostPage],
  ),
});
const publicationsToday = createRoute({
  getParentRoute: () => publications,
  path: '/a-faire',
  component: PublicationsTodayPage,
});
const publicationsWeek = createRoute({
  getParentRoute: () => publications,
  path: '/semaine',
  validateSearch: (search: Record<string, unknown>): { readonly semaine?: string } => {
    const raw = search['semaine'];
    return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(raw) ? { semaine: raw } : {};
  },
  component: screen(
    function PublicationsWeek() {
      const { semaine } = publicationsWeek.useSearch();
      const navigate = publicationsWeek.useNavigate();
      return (
        <PublicationsWeekPage
          week={semaine ?? null}
          onWeek={(monday) => void navigate({ search: monday === null ? {} : { semaine: monday } })}
        />
      );
    },
    [PublicationsWeekPage],
  ),
});
/**
 * A release (ADR 0205): the owner and an active manager alone, off the rail since a manager has no Diffusion. An
 * address that names none leads back to where it is entered from.
 */
const releaseHomeOf = (user: Me): ReleaseHome => (user.role === 'owner' ? '/publications/a-faire' : '/');
const release = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sorties/$releaseId',
  beforeLoad: ({ context, params }) => {
    const allowed = scopesCreators(context.user);
    if (allowed && ReleaseIdSchema.safeParse(params.releaseId).success) return;
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({
      to: allowed ? releaseHomeOf(context.user) : railOf(context.user).home,
      replace: true,
      ...(allowed ? {} : { state: { notice: NOT_YOURS } }),
    });
  },
});
const releaseIndex = createRoute({
  getParentRoute: () => release,
  path: '/',
  component: screen(
    function OneReleasePage() {
      const { user } = rootRoute.useRouteContext();
      const { releaseId } = release.useParams();
      return <ReleasePage releaseId={ReleaseIdSchema.parse(releaseId)} home={releaseHomeOf(user)} />;
    },
    [ReleasePage],
  ),
});
const releaseSchedule = createRoute({
  getParentRoute: () => release,
  path: '/programmer',
  validateSearch: (search: Record<string, unknown>): { readonly etape?: ReleasePartKind } => {
    const step = ReleasePartKindSchema.safeParse(search['etape']);
    return step.success ? { etape: step.data } : {};
  },
  component: screen(
    function ReleaseSchedule() {
      const { user } = rootRoute.useRouteContext();
      const { releaseId } = release.useParams();
      const { etape } = releaseSchedule.useSearch();
      const navigate = releaseSchedule.useNavigate();
      return (
        <SchedulePage
          releaseId={ReleaseIdSchema.parse(releaseId)}
          home={releaseHomeOf(user)}
          step={etape ?? null}
          onStep={(step) => void navigate({ search: step === null ? {} : { etape: step }, replace: true })}
        />
      );
    },
    [SchedulePage],
  ),
});
const team = createRoute({ getParentRoute: () => rootRoute, path: '/equipe' });
const teamIndex = createRoute({
  getParentRoute: () => team,
  path: '/',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/equipe/planning', replace: true });
  },
});
const teamPlanning = createRoute({
  getParentRoute: () => team,
  path: '/planning',
  validateSearch: teamPlanningSearch,
  component: screen(
    function TeamPlanning() {
      const { semaine, membre, affichage, mois } = teamPlanning.useSearch();
      const navigate = teamPlanning.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <PlanningPage
          userId={user.id}
          week={semaine ?? null}
          member={membre ?? null}
          onWeek={(monday) =>
            void navigate({ search: (before) => ({ ...before, semaine: monday ?? undefined }) })
          }
          onMember={(id) => void navigate({ search: (before) => ({ ...before, membre: id ?? undefined }) })}
          view={{ affichage, mois }}
          onView={(patch) => void navigate({ search: (before) => ({ ...before, ...patch }) })}
        />
      );
    },
    [PlanningPage],
  ),
});
const teamReports = createRoute({
  getParentRoute: () => team,
  path: '/rapports',
  validateSearch: parseReportsSearch,
  component: screen(
    function TeamReports() {
      const { quinzaine, membre } = teamReports.useSearch();
      const navigate = teamReports.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <ReportsPage
          owner={user.role === 'owner'}
          period={quinzaine ?? null}
          member={membre ?? null}
          onPeriod={(period) =>
            void navigate({ search: (before) => ({ ...before, quinzaine: period ?? undefined }) })
          }
        />
      );
    },
    [ReportsPage],
  ),
});
const teamMembers = createRoute({
  getParentRoute: () => team,
  path: '/membres',
  validateSearch: parseTeamSearch,
  component: screen(
    function Members() {
      const { membre } = teamMembers.useSearch();
      const navigate = teamMembers.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <MembersPage
          selected={membre ?? null}
          canManage={user.role === 'owner'}
          seesSetup={user.role === 'owner' || user.teamScope === 'agency'}
          viewerId={user.id}
          onSelect={(id) => void navigate({ search: { membre: id ?? undefined } })}
        />
      );
    },
    [MembersPage],
  ),
});

// Reveal's team reviewed (ADR 0076), the owner's and an active manager's: anyone else is sent back to the members.
/** Équipe › Annonces (EQ-12): the owner's and the managers', who see Équipe; the server refuses anyone else. */
const teamAnnouncements = createRoute({
  getParentRoute: () => team,
  path: '/annonces',
  component: screen(
    function TeamAnnouncements() {
      const { user } = rootRoute.useRouteContext();
      return <AnnouncementsPage owner={user.role === 'owner'} />;
    },
    [AnnouncementsPage],
  ),
});

const teamReveal = createRoute({
  getParentRoute: () => team,
  path: '/reveal',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner' && context.user.teamScope !== 'agency') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/equipe/membres', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function TeamReveal() {
      const { user } = rootRoute.useRouteContext();
      const navigate = teamReveal.useNavigate();
      return (
        <RevealPage
          platform="reveal"
          bounded={user.role !== 'owner'}
          ownCreatorIds={user.creatorIds}
          onOpenMember={(id) => void navigate({ to: '/equipe/membres', search: { membre: id } })}
        />
      );
    },
    [RevealPage],
  ),
});

// A member's file (EQ-06 lot 8b), the owner's alone: anyone else is sent back to the members.
const teamMemberFile = createRoute({
  getParentRoute: () => team,
  path: '/membres/$memberId/dossier',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // Said as at the rail's door (NAV-21): a pasted link to a file is not a broken page (recette EQP-03).
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/equipe/membres', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function MemberFile() {
      const { memberId } = teamMemberFile.useParams();
      const { user } = rootRoute.useRouteContext();
      return <MemberFilePage user={user} memberId={memberId} />;
    },
    [MemberFilePage],
  ),
});

const pay = createRoute({ getParentRoute: () => rootRoute, path: '/paie' });
const payIndex = createRoute({
  getParentRoute: () => pay,
  path: '/',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/paie/quinzaine', replace: true });
  },
});
const payPeriod = createRoute({
  getParentRoute: () => pay,
  path: '/quinzaine',
  validateSearch: parsePaySearch,
  component: screen(
    function PayPeriod() {
      const { quinzaine, membre } = payPeriod.useSearch();
      const navigate = payPeriod.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <PeriodPage
          user={user}
          chosen={quinzaine ?? null}
          member={membre ?? null}
          onPeriod={(period) => void navigate({ search: period === null ? {} : { quinzaine: period } })}
        />
      );
    },
    [PeriodPage],
  ),
});
const payEntries = createRoute({
  getParentRoute: () => pay,
  path: '/primes-malus',
  validateSearch: parsePaySearch,
  component: screen(
    function PayEntries() {
      const { quinzaine } = payEntries.useSearch();
      const navigate = payEntries.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <EntriesPage
          user={user}
          chosen={quinzaine ?? null}
          onPeriod={(period) => void navigate({ search: period === null ? {} : { quinzaine: period } })}
        />
      );
    },
    [EntriesPage],
  ),
});
const payGoals = createRoute({
  getParentRoute: () => pay,
  path: '/objectifs',
  validateSearch: parsePaySearch,
  component: screen(
    function PayGoals() {
      const { quinzaine } = payGoals.useSearch();
      const navigate = payGoals.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <GoalsPage
          user={user}
          chosen={quinzaine ?? null}
          onPeriod={(period) => void navigate({ search: period === null ? {} : { quinzaine: period } })}
        />
      );
    },
    [GoalsPage],
  ),
});
const payPeriods = createRoute({
  getParentRoute: () => pay,
  path: '/releves',
  // The quinzaine the other tabs showed, kept for the way back to them (GES-02).
  validateSearch: parsePaySearch,
  component: screen(
    function PayPeriods() {
      const { quinzaine } = payPeriods.useSearch();
      const navigate = payPeriods.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <PeriodsPage
          user={user}
          period={quinzaine ?? null}
          onOpen={(period) => void navigate({ to: '/paie/quinzaine', search: { quinzaine: period } })}
        />
      );
    },
    [PeriodsPage],
  ),
});

const payInvoices = createRoute({
  getParentRoute: () => pay,
  path: '/factures',
  validateSearch: parsePaySearch,
  component: screen(
    function PayInvoices() {
      const { quinzaine, membre } = payInvoices.useSearch();
      const navigate = payInvoices.useNavigate();
      const { user } = rootRoute.useRouteContext();
      return (
        <InvoicesPage
          user={user}
          chosen={quinzaine ?? null}
          member={membre ?? null}
          onFilter={(filter) => void navigate({ search: filter })}
        />
      );
    },
    [InvoicesPage],
  ),
});

const payExports = createRoute({
  getParentRoute: () => pay,
  path: '/exports',
  // The owner's alone (EQ-06 lot 8c), as the server serves the exports: a manager is sent to Paie, without a tab.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // Said as at the rail's door (NAV-21): the exports are not a broken page (recette EQP-03).
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/paie/quinzaine', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  validateSearch: parsePaySearch,
  component: screen(
    function PayExports() {
      const { quinzaine } = payExports.useSearch();
      const { user } = rootRoute.useRouteContext();
      return <ExportsPage user={user} period={quinzaine ?? null} />;
    },
    [ExportsPage],
  ),
});

// Commissions (EQ-06 lot 8): « Relevés », the page of the period, and « Factures », one's own documents.
const commissions = createRoute({ getParentRoute: () => rootRoute, path: '/commissions' });
const commissionsIndex = createRoute({
  getParentRoute: () => commissions,
  path: '/',
  component: screen(
    function Commissions() {
      const { user } = rootRoute.useRouteContext();
      return <CommissionsPage user={user} />;
    },
    [CommissionsPage],
  ),
});
const commissionsInvoices = createRoute({
  getParentRoute: () => commissions,
  path: '/factures',
  component: MyInvoicesPage,
});

// Moi (ADR 0024, EQ-06 lot 8b): the file of a chatter and of a manager, and the manager's own invoices, which a
// chatter reads in Commissions.
const me = createRoute({ getParentRoute: () => rootRoute, path: '/moi' });
const meIndex = createRoute({
  getParentRoute: () => me,
  path: '/',
  // Moi opens on its first tab (names of 06/12), or on Dossier while it holds back his invoices (audit du 21/12).
  component: screen(
    function Moi() {
      const { user } = rootRoute.useRouteContext();
      return <MyHome user={user} />;
    },
    [MyHome],
  ),
});
/**
 * A creator's Moi holds her profile, her persona and her security (ADR 0042 § 8, CRE-03): a team member's screens (his
 * file, his invoices, his calendar of shifts) send her to her profile, as her persona sends anyone else to his.
 */
/** Said once to who opens the old address of Moi › Calendrier: where the link went. */
const CALENDAR_MOVED = 'Ton lien de calendrier est ici maintenant : « Dans mon téléphone ».';
const creatorAway = ({ context }: { context: RouterContext }): void => {
  if (context.user.role === 'creator') {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/moi/profil', replace: true, state: { notice: NOT_YOURS } });
  }
};
/** Moi › Mon bilan and Dossier: nothing to show an account the owner has not filed in Équipe yet (RF-50, 12/12). */
const teamRecordAway = ({ context }: { context: RouterContext }): void => {
  creatorAway({ context });
  if (awaitsTeamRecord(context.user)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/moi/compte', replace: true, state: { notice: NOT_YOURS } });
  }
};
// Her persona is read in her Profil since the names of 06/12 (one thing: who she is): the old address leads there.
const mePersona = createRoute({
  getParentRoute: () => me,
  path: '/persona',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/moi/profil', replace: true });
  },
});
// Moi › Mes liens (INS-03, ADR 0121 § 1): hers alone; anyone else is sent to his profile.
const meLinks = createRoute({
  getParentRoute: () => me,
  path: '/liens',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'creator') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: meHomeOf(context.user), replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: MyLinksPage,
});
const meProfile = createRoute({
  getParentRoute: () => me,
  path: '/profil',
  // A team member's profile heads his Dossier since the names of 06/12: the old address leads there.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'creator') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/moi/dossier', replace: true });
    }
  },
  component: screen(
    function HerProfile(): JSX.Element {
      const { user } = rootRoute.useRouteContext();
      return <HerProfilePage user={user} />;
    },
    [HerProfilePage],
  ),
});
// Moi › Trophées (ADR 0108): the chatter's trophy case, or the creator's; anyone else is sent to his first tab of Moi.
const meTrophies = createRoute({
  getParentRoute: () => me,
  path: '/trophees',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'creator' && !playsTheGame(context.user)) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: meHomeOf(context.user), replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function MyTrophies() {
      const { user } = rootRoute.useRouteContext();
      return <MyTrophiesPage user={user} />;
    },
    [MyTrophiesPage],
  ),
});
// Moi › Mon bilan (ADR 0170 § 45): a team member's review of a period; a creator is sent to her profile.
const meReview = createRoute({
  getParentRoute: () => me,
  path: '/bilan',
  beforeLoad: teamRecordAway,
  component: screen(
    function MyReview() {
      const { user } = rootRoute.useRouteContext();
      return <MyReviewPage user={user} />;
    },
    [MyReviewPage],
  ),
});
const meFile = createRoute({
  getParentRoute: () => me,
  path: '/dossier',
  beforeLoad: teamRecordAway,
  component: screen(
    function MyFile() {
      const { user } = rootRoute.useRouteContext();
      return <MyFilePage user={user} />;
    },
    [MyFilePage],
  ),
});
const meInvoices = createRoute({
  getParentRoute: () => me,
  path: '/factures',
  // A manager's: a chatter, or a manager on leave with the chatter's rail, reads his in Commissions.
  beforeLoad: ({ context }) => {
    creatorAway({ context });
    if (context.user.teamScope !== 'agency') {
      // His own page at another address, not someone else's: no notice (recette MED-10).
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/commissions/factures', replace: true });
    }
  },
  component: screen(
    function MyOwnInvoices() {
      const { user } = rootRoute.useRouteContext();
      return <MyOwnInvoicesPage user={user} />;
    },
    [MyOwnInvoicesPage],
  ),
});

const meCalendar = createRoute({
  getParentRoute: () => me,
  path: '/calendrier',
  // A chatter's link now lives on Planning, « Dans mon téléphone » (ADR 0134, lot 1): the old address opens it there.
  beforeLoad: (options) => {
    creatorAway(options);
    if (canOpen(railOf(options.context.user), '/planning')) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/planning', replace: true, state: { notice: CALENDAR_MOVED } });
    }
  },
  component: screen(
    function MyCalendarLink() {
      const { user } = rootRoute.useRouteContext();
      return <MyCalendarLinkPage user={user} />;
    },
    [MyCalendarLinkPage],
  ),
});

/**
 * Moi › Compte (names of 06/12): one tab for everyone's password, devices, notifications and appearance, ex Sécurité
 * and Préférences, whose addresses lead here.
 */
const meAccount = createRoute({
  getParentRoute: () => me,
  path: '/compte',
  component: screen(
    function MyAccount() {
      const { user, onSignOut } = rootRoute.useRouteContext();
      return <MyAccountPage user={user} onSignOut={onSignOut} />;
    },
    [MyAccountPage],
  ),
});
const meSecurity = createRoute({
  getParentRoute: () => me,
  path: '/securite',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/moi/compte', replace: true });
  },
});

// Moi › Aide left the tabs (names of 06/12): the guide is at /aide, from the account's menu and Moi › Compte.
const meHelp = createRoute({
  getParentRoute: () => me,
  path: '/aide',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: HELP_PATH, replace: true });
  },
});
/** Aide (names of 06/12): everyone's guide, by the rail's kind, outside the rail. */
const help = createRoute({
  getParentRoute: () => rootRoute,
  path: HELP_PATH,
  component: screen(
    function Help() {
      const { user } = rootRoute.useRouteContext();
      return <HelpPage user={user} />;
    },
    [HelpPage],
  ),
});

const mePreferences = createRoute({
  getParentRoute: () => me,
  path: '/preferences',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/moi/compte', replace: true });
  },
});

// Outside the rail (SEC-04): an operator's own sessions and backup codes, from the account's menu. Whoever has them in
// a section reads them there, and this address leads to it with its query (recette visuelle 16/11, CHA-16, CRE-07,
// GES-11): one page, not two.
const accountSecurity = createRoute({
  getParentRoute: () => rootRoute,
  path: ACCOUNT_SECURITY,
  beforeLoad: ({ context }) => {
    const own = securityPathOf(context.user);
    if (own !== ACCOUNT_SECURITY) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: own, search: true, hash: true, replace: true });
    }
  },
  component: AccountSecurityPage,
});

/**
 * Lyah (navigation validée le 06/12): what the agent does and costs, ex Entraîner and Réglages › Consommation IA. À
 * relire and Coût are the owner's; a manager trains her in the Playground alone (ADR 0092 § 8). The owner opens it on
 * Aperçu (« ok maquette moniteur », 06/12), a manager on the Playground.
 */
const train = createRoute({ getParentRoute: () => rootRoute, path: '/lyah', component: TrainLayout });
const trainIndex = createRoute({
  getParentRoute: () => train,
  path: '/',
  beforeLoad: ({ context }) => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({
      to: context.user.role === 'owner' ? '/lyah/apercu' : '/lyah/playground',
      replace: true,
    });
  },
});
/** Lyah › Aperçu: the owner's alone, as the server serves it. */
const lyahOverview = createRoute({
  getParentRoute: () => train,
  path: '/apercu',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/lyah/playground', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: LyahOverviewPage,
});
const playground = createRoute({
  getParentRoute: () => train,
  path: '/playground',
  component: PlaygroundPage,
});
// Corrections (trou béant 12) are the owner's, like her channel's posts (ADR 0092 § 8): a manager finds the Playground.
const corrections = createRoute({
  getParentRoute: () => train,
  path: '/a-relire',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/lyah/playground', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  validateSearch: parseNamedCreator,
  component: screen(
    function Corrections() {
      const { user } = rootRoute.useRouteContext();
      const { creatrice } = corrections.useSearch();
      const navigate = corrections.useNavigate();
      const shown = useNamedCreator(creatrice, scopesCreators(user), () => {
        void navigate({ search: {}, replace: true, state: { notice: CREATOR_GONE } });
      });
      return <CorrectionsPage scoped={shown} />;
    },
    [CorrectionsPage],
  ),
});
/** Lyah › Coût (ex Réglages › Consommation IA, ADR 0091): the owner's alone, as the server serves the spend. */
const aiUsage = createRoute({
  getParentRoute: () => train,
  path: '/cout',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/lyah/playground', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: AiUsagePage,
});
/**
 * Entraîner's old addresses (navigation validée le 06/12): each screen where it went, the others to Lyah. Tests had no
 * screen (PRO-25) and leads to the Playground.
 */
const TRAIN_MOVED: Readonly<Record<string, '/lyah/playground' | '/lyah/a-relire' | '/publications/essayer'>> =
  {
    playground: '/lyah/playground',
    corrections: '/lyah/a-relire',
    canal: '/publications/essayer',
    tests: '/lyah/playground',
  };
const trainMoved = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrainer',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/lyah', replace: true });
  },
});
const trainMovedScreen = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrainer/$screen',
  beforeLoad: ({ params }) => {
    // Own keys only: « constructor » or « toString » in the address must not reach Object.prototype (Sécurité, 10/12).
    const to = Object.hasOwn(TRAIN_MOVED, params.screen) ? TRAIN_MOVED[params.screen] : undefined;
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: to ?? '/lyah', replace: true });
  },
});

const settings = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reglages',
  component: SettingsLayout,
  // An unknown address under Réglages is said in its section's place, under one title (recette 04/12, L07-13).
  notFoundComponent: SettingsNotFound,
});
const settingsIndex = createRoute({
  getParentRoute: () => settings,
  path: '/',
  // Réglages is the owner's alone (the root sends anyone else home). On a phone it is the list of its sections; on a
  // computer, where the list stands beside a section, it opens on the first (GES-04).
  component: SettingsHome,
});
const aiModels = createRoute({
  getParentRoute: () => settings,
  path: '/modeles-ia',
  // The owner's alone, as the server serves the keys: anyone else is sent to Réglages.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: AiModelsPage,
});
/** Réglages › Consommation IA moved to Lyah › Coût (navigation validée le 06/12): its old address leads there. */
const aiUsageMoved = createRoute({
  getParentRoute: () => settings,
  path: '/consommation-ia',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/lyah/cout', replace: true });
  },
});
/** Réglages › Agents connectés: the owner's alone, like the routes it calls (ADR 0026 § 3). */
const agents = createRoute({
  getParentRoute: () => settings,
  path: '/agents-connectes',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: AgentsPage,
});
const salesFeeds = createRoute({
  getParentRoute: () => settings,
  path: '/ventes',
  // The owner's alone, as the server serves the key and the links (ADR 0050 § 4): anyone else is sent to Réglages.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: SalesFeedPage,
});
const telegram = createRoute({
  getParentRoute: () => settings,
  path: '/telegram',
  // The owner's alone too (fiche P3-07).
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: TelegramPage,
});
const alerts = createRoute({
  getParentRoute: () => settings,
  path: '/alertes',
  // The owner's alone (P4-01): anyone else is sent to Réglages, not to a page the server would refuse.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: AlertsPage,
});
// Appareils has no screen yet (it comes with the extension's), hence no tab: its address leads to Réglages (PRO-25).
const devices = createRoute({
  getParentRoute: () => settings,
  path: '/appareils',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/reglages', replace: true });
  },
});
const backups = createRoute({
  getParentRoute: () => settings,
  path: '/sauvegardes',
  // The owner's alone (ADR 0028): anyone else is sent to Réglages, not to a page the server would refuse.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: BackupsPage,
});
// Réglages › Aide left Réglages (names of 06/12): the owner's guide is at /aide too.
const settingsHelp = createRoute({
  getParentRoute: () => settings,
  path: '/aide',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: HELP_PATH, replace: true });
  },
});
const payRules = createRoute({
  getParentRoute: () => settings,
  path: '/regles-de-paie',
  // The owner's alone, like the backups: anyone else is sent to Réglages.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: PayRulesPage,
});
const billing = createRoute({
  getParentRoute: () => settings,
  path: '/facturation',
  // The owner's alone (EQ-06), like the pay rules: anyone else is sent to Réglages.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: BillingPage,
});
const settingsSecurity = createRoute({
  getParentRoute: () => settings,
  path: '/securite',
  // The owner's own and the agency's accounts (SEC-04); a chatter or a manager finds his own in Moi › Sécurité.
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/reglages', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function Security() {
      const { user } = rootRoute.useRouteContext();
      return <SecurityPage userId={user.id} />;
    },
    [SecurityPage],
  ),
});
// The agent's mode changes at the top of the Dashboard: the old address leads to Réglages, not to an orphan line (PRO-25).
const agentMode = createRoute({
  getParentRoute: () => settings,
  path: '/mode',
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
    throw redirect({ to: '/reglages', replace: true });
  },
});

/** /aide/installer (CR-01): open to every role, outside the rail (no section, so the guard lets it through). */
const installHelp = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aide/installer',
  component: InstallPage,
});
/**
 * /aide/extension (ADR 0067): the extension's guide, outside the rail like the phone's; the menu offers it to the team,
 * and its address too: a creator is sent home like any page that is not hers (recette 05/11, CREA-13).
 */
const extensionHelp = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aide/extension',
  beforeLoad: ({ context }) => {
    if (context.user.role === 'creator') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: railOf(context.user).home, replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function ExtensionHelp() {
      const { user } = rootRoute.useRouteContext();
      // The trend watch is the owner's alone (ADR 0024, amendement du 16/11): the team is shown the copilot instead.
      return <ExtensionPage watches={user.role === 'owner'} security={securityPathOf(user)} />;
    },
    [ExtensionPage],
  ),
});
/**
 * /extension/lier (ADR 0067, amendement du 19/11): the page whose address the extension recognises to link itself to
 * this CRM. Open to whoever has the guide; a creator is sent home like from the guide.
 */
const extensionLink = createRoute({
  getParentRoute: () => rootRoute,
  path: '/extension/lier',
  beforeLoad: ({ context }) => {
    if (context.user.role === 'creator') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: railOf(context.user).home, replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: ExtensionLinkPage,
});
/** /aide/reveal (P2-01): reconnect Reveal with the extension's « Sync », the owner's alone like the button itself. */
const revealHelp = createRoute({
  getParentRoute: () => rootRoute,
  path: '/aide/reveal',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: railOf(context.user).home, replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: RevealHelpPage,
});
/** /notifications (CR-01): every role, from the account's menu; this device and the account's quiet hours. */
const notifications = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notifications',
  component: screen(
    function Notifications() {
      const { user } = rootRoute.useRouteContext();
      // The creator has no shift (ADR 0049 § 4): her words never speak of one (CREA-12).
      return <NotificationsPage creator={user.role === 'creator'} owner={user.role === 'owner'} />;
    },
    [NotificationsPage],
  ),
});

/**
 * « Ta semaine » (ADR 0194, « ok maquette la-semaine », Charles 11/12): the owner's alone, as the server serves it;
 * `?semaine=` names the Monday read, the latest frozen without it.
 */
const weeklyReview = createRoute({
  getParentRoute: () => rootRoute,
  path: '/la-semaine',
  validateSearch: (search: Record<string, unknown>): { semaine?: string } => {
    const week = search['semaine'];
    return typeof week === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(week) ? { semaine: week } : {};
  },
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: '/', replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function WeeklyReview() {
      const search = weeklyReview.useSearch();
      const navigate = weeklyReview.useNavigate();
      return (
        <WeeklyReviewPage
          week={search.semaine}
          onWeek={(week) => void navigate({ search: { semaine: week }, replace: true })}
        />
      );
    },
    [WeeklyReviewPage],
  ),
});

// The design system's showcase (Nuit pro, ADR 0179): in development only, the page says « introuvable » elsewhere.
const vitrine = createRoute({
  getParentRoute: () => rootRoute,
  path: '/vitrine',
  component: Vitrine,
});

/** The fixed address Instagram sends back to (ADR 0120): the owner's or the creator's, whoever started. */
const instagramReturn = createRoute({
  getParentRoute: () => rootRoute,
  path: '/retour-instagram',
  beforeLoad: ({ context }) => {
    if (context.user.role !== 'owner' && context.user.role !== 'creator') {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router redirects by throwing.
      throw redirect({ to: railOf(context.user).home, replace: true, state: { notice: NOT_YOURS } });
    }
  },
  component: screen(
    function InstagramReturn() {
      const { user } = rootRoute.useRouteContext();
      return <InstagramReturnPage user={user} />;
    },
    [InstagramReturnPage],
  ),
});

const routeTree = rootRoute.addChildren([
  instagramReturn,
  herOrders,
  vitrine,
  weeklyReview,
  installHelp,
  extensionHelp,
  extensionLink,
  revealHelp,
  notifications,
  dashboard,
  creators,
  scriptStructures,
  train.addChildren([trainIndex, lyahOverview, playground, corrections, aiUsage]),
  trainMoved,
  trainMovedScreen,
  tracking,
  trackingConversations,
  trackingAlerts,
  trafficMoved,
  fansList,
  fansOld,
  today,
  herQuestions,
  herKnown,
  herArrival,
  agenda,
  agendaMoved,
  sales,
  herFans,
  salesMoved,
  content,
  contentStock,
  contentScript,
  myPlanning,
  publications.addChildren([publicationsIndex, publicationsToday, publicationsWeek, traffic]),
  publicationsTry,
  release.addChildren([releaseIndex, releaseSchedule]),
  team.addChildren([
    teamIndex,
    teamPlanning,
    teamReports,
    teamMembers,
    teamMemberFile,
    teamAnnouncements,
    teamReveal,
  ]),
  pay.addChildren([payIndex, payPeriod, payPeriods, payEntries, payGoals, payInvoices, payExports]),
  commissions.addChildren([commissionsIndex, commissionsInvoices]),
  me.addChildren([
    meIndex,
    mePersona,
    meProfile,
    meTrophies,
    meReview,
    meFile,
    meInvoices,
    meCalendar,
    meLinks,
    meAccount,
    meSecurity,
    meHelp,
    mePreferences,
  ]),
  accountSecurity,
  help,
  settings.addChildren([
    settingsIndex,
    aiModels,
    salesFeeds,
    aiUsageMoved,
    agents,
    alerts,
    telegram,
    payRules,
    billing,
    backups,
    settingsSecurity,
    settingsHelp,
    devices,
    agentMode,
  ]),
]);

const buildRouter = (context: RouterContext, history?: RouterHistory) =>
  createRouter({
    routeTree,
    context,
    defaultPreload: 'intent',
    // An unknown address keeps the rail and says so in French, in place of the router's « Not Found ».
    defaultNotFoundComponent: NotFoundPage,
    // A screen that throws says so in French, the rail kept, never the router's « Something went wrong! » (CHT-06).
    defaultErrorComponent: ErrorPage,
    // A screen whose file or data is slow to come shows its shape after a moment. On her phone the page shown stays
    // until the next one is there, so that it slides once.
    defaultPendingComponent: ScreenPending,
    defaultPendingMs: context.user.role === 'creator' && isPhoneWidth() ? Infinity : 200,
    defaultPendingMinMs: 0,
    // A creator's phone slides from one page to the next; every other screen changes at once (maquette du 24/12).
    ...(pageChangesPlay() ? { defaultViewTransition: { types: pageChange } } : {}),
    ...(history === undefined ? {} : { history }),
  });

export type AppRouter = ReturnType<typeof buildRouter>;

/** `history` is for tests, which start on an address of their choosing. */
export function createAppRouter(context: RouterContext, history?: RouterHistory): AppRouter {
  return buildRouter(context, history);
}

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
  interface HistoryState {
    /** A word for the screen a redirect lands on (NAV-21). */
    notice?: string;
  }
}
