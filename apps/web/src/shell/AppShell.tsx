import type { Me } from '@impera/contracts';
import { playOnce } from '@impera/design-system';
import { Link, Outlet, useLinkProps, useRouter, useRouterState } from '@tanstack/react-router';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { AgentPill, LyahRailState } from './AgentPill';
import { AppearanceChoice } from './AppearanceChoice';
import { Avatar, type AvatarKind } from './Avatar';
import { CreatorScope, scopesCreators } from './CreatorScope';
import { MediaBlurToggle } from './MediaBlurToggle';
import { NavIcon } from './NavIcon';
import { NotificationBell, UnseenCount } from './NotificationBell';
import { RailCount, useTeamCount } from './RailCount';
import { RevealCutMark } from './RevealCutMark';
import { keepTabInside } from './focus';
import { SectionTitleProvider } from './layout';
import { seesHerMedia } from './media-blur';
import {
  documentTitle,
  FAMILY_LABELS,
  HELP_PATH,
  offRailSectionOf,
  railLabel,
  railOf,
  sectionOf,
  securityPathOf,
  type NavItem,
  type Rail,
} from './nav';

import { useCreatorScope } from '@/agent/scope';
import { creatorsSearch, sheetsFor, useRememberedSheet, type CreatorSheet } from '@/creators/search';
import { GotoLauncher, hasGoto } from '@/goto/GotoPalette';
import { GuidesBesideProvider } from '@/help/beside';
import { HerDrop } from '@/her-phone/HerDrop';
import { HerSheets } from '@/her-phone/HerSheets';
import { HerWord } from '@/her-phone/HerWord';
import { HerAppContext, useHerApp } from '@/her-phone/app-context';
import { herParentOf } from '@/her-phone/pages';
import { markHerApp, usePhone } from '@/her-phone/phone';
import { InstallNudge } from '@/pwa/InstallNudge';
import { useFollowDeviceZone } from '@/pwa/device-zone';
import { useOnline } from '@/pwa/online';
import { HoldProvider } from '@/reports/Hold';
import { ReopenProvider } from '@/reports/reopen';
import { RewardOwedNotice } from '@/rewards/RewardOwedNotice';
import { LyahMascotToggle } from '@/shell/mascot/LyahMascotToggle';
import { showsTheMascotSwitch } from '@/shell/mascot/where';
import { useCountScreens } from '@/usage/useCountScreens';
import { ViewAsBanner } from '@/view-as/ViewAsBanner';
import { READ_ONLY_EVENT } from '@/view-as/read-only';

/**
 * What the account is, under its name: a manager on leave has the chatter's rail, and stays a manager. An agency
 * account without a team record is none of the four roles (Charles, 04/12/2026): it says what it lacks.
 */
function roleLabel(user: Me): string {
  if (user.role === 'owner') return 'Propriétaire';
  if (user.role === 'creator') return 'Créatrice';
  if (user.team === null) return 'Sans fiche d’équipe';
  return user.team.role === 'manager' ? 'Manager' : 'Chatteur';
}

/** The avatar of the signed-in account: the owner and a manager wear the manager's laurels, a chatter his quill. */
function avatarKindOf(user: Me): AvatarKind {
  if (user.role === 'creator') return 'creator';
  if (user.role === 'owner') return 'manager';
  return user.team?.role === 'manager' ? 'manager' : 'chatter';
}

const trimSlash = (path: string): string => (path.length > 1 ? path.replace(/\/+$/u, '') : path);

/** Who is signed in, as the account's menu and the phone's sheet name them. */
export interface Account {
  readonly name: string;
  readonly role: string;
  /** The face of the account in its menu: a creator's medallion, or the team's square with its trade. */
  readonly avatar: AvatarKind;
  /** Its sessions and backup codes (SEC-04): the same entry of the account's menu for every role. */
  readonly security: string;
  /** The extension's guide (ADR 0067), for the team: a creator has no use for it. */
  readonly extension: boolean;
  /** « Flou des médias » (SC-04 lot c4), for those who see her media: the owner and an active manager. */
  readonly media: boolean;
  /**
   * « Visage de Lyah » in the account's menu, for the rails that show the agent's pill and have no Moi to hold it (the
   * owner, the operator). Not in « Plus »: the phone's bar has no pill.
   */
  readonly agent: boolean;
}

export function AppShell({ user, onSignOut }: { user: Me; onSignOut: () => void }): JSX.Element {
  const rail = useMemo(() => railOf(user), [user]);
  const creatorSheets = useMemo(() => sheetsFor(user), [user]);
  const creatorSheet = useRememberedSheet(creatorSheets) ?? creatorSheets[0] ?? 'persona';
  // A member's record takes the zone of the phone at each opening (recette CHT-01): his screens speak his hour.
  useFollowDeviceZone(user);
  useCountScreens(user);
  const account = useMemo(
    () => ({
      name: user.name,
      role: roleLabel(user),
      avatar: avatarKindOf(user),
      security: securityPathOf(user),
      extension: user.role !== 'creator',
      media: seesHerMedia(user),
      agent: showsTheMascotSwitch(rail, 'menu'),
    }),
    [user, rail],
  );
  // The address on screen: while the next one loads, the screen, its tab and its title are still the last one's.
  const pathname = useRouterState({ select: (state) => (state.resolvedLocation ?? state.location).pathname });
  // A screen the router does not know, even inside a section (/equipe/nexiste-pas), lights no tab (NAV-01): the router
  // then matches the section alone, its deepest route short of the address.
  const notFound = useRouterState({
    select: (state) => {
      if (state.matches.some((match) => match.status === 'notFound')) return true;
      // While the next address loads, the matches answer either it or the last one resolved: neither is unknown.
      const deepest = trimSlash(state.matches.at(-1)?.pathname ?? '');
      return [state.location, state.resolvedLocation].every(
        (location) => location === undefined || trimSlash(location.pathname) !== deepest,
      );
    },
  });
  const current = notFound ? null : sectionOf(pathname);
  // The menu follows the touch at once, while the next screen is on its way: its own tab is lit by the address asked,
  // never two at a time. On her phone it is the only sign that her gesture was taken. Notifications and the guides
  // light Moi, which leads to them (CHA-26, CRE-28); on a computer the notifications have their bell (L07-15).
  const asked = useRouterState({ select: (state) => state.location.pathname });
  const tab = notFound
    ? null
    : (sectionOf(asked) ??
      (trimSlash(asked) === '/notifications' ? '/notifications' : offRailSectionOf(asked, rail)));
  const main = useRef<HTMLElement>(null);
  const shown = useRef(current);
  // A creator's phone has its own sheets, corners and page changes (maquette du 24/12): the windows on the body too.
  const hers = rail.kind === 'creator';
  const herPhone = usePhone() && hers;
  useLayoutEffect(() => {
    markHerApp(hers);
    return () => {
      markHerApp(false);
    };
  }, [hers]);

  // The tab's title names the screen and its section, so that several open tabs read apart (NAV-12). Laid before the
  // screen's own effects: a screen that knows more (a creator's sheet, NAV-06) says it after, and is not overwritten.
  useLayoutEffect(() => {
    document.title = documentTitle(
      pathname,
      current,
      current === null ? undefined : railLabel(rail, current),
    );
  }, [pathname, current, rail]);

  // Another section chosen: the keyboard starts on its title, not back at the top of the rail (NAV-20).
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    const stage = main.current;
    if (stage === null) return;
    const title = stage.querySelector<HTMLElement>('h1') ?? stage;
    if (title !== stage) title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [current]);

  // What the route guard said on the way here (NAV-21), carried by the arrival's own history entry. Read once: the
  // entry is then rewritten without it, so that « Précédent » or a reload does not say it again. Shown a few seconds.
  const router = useRouter();
  const notice = useRouterState({ select: (state) => state.resolvedLocation?.state.notice ?? null });
  const [said, setSaid] = useState<{ readonly text: string; readonly at: number } | null>(null);
  useEffect(() => {
    const arrived = router.state.resolvedLocation;
    if (notice === null || arrived === undefined) return;
    setSaid({ text: notice, at: Date.now() });
    router.history.replace(arrived.href, { ...arrived.state, notice: undefined });
  }, [notice, router]);
  // In a view (EQ-19), a gesture that would change something is not sent: said once here, whatever the screen.
  const seenName = user.viewAs === null ? null : user.name;
  useEffect(() => {
    if (seenName === null) return undefined;
    const say = (): void => {
      // Only for a gesture of the reader: what a screen sends on its own while opening stays silent.
      if (!navigator.userActivation.isActive) return;
      setSaid({
        text: `Lecture seule : rien ne change pendant que tu regardes l’écran de ${seenName}.`,
        at: Date.now(),
      });
    };
    window.addEventListener(READ_ONLY_EVENT, say);
    return () => {
      window.removeEventListener(READ_ONLY_EVENT, say);
    };
  }, [seenName]);
  useEffect(() => {
    if (said === null) return undefined;
    const timer = setTimeout(() => {
      setSaid(null);
    }, 6_000);
    return () => {
      clearTimeout(timer);
    };
  }, [said]);

  // No network (CREA-04): a pill above the tab bar, out of the page's way, on every screen but her agenda, which says
  // it in its own words with the ticks that wait (CREA-24). Hers takes her to it: it is what stays readable.
  const online = useOnline();
  // « Aller à… » (L07-19): the owner's and an active manager's, never inside a view.
  const goto = hasGoto(user, rail.kind);
  const pages = useMemo(
    () => [...rail.items, ...(rail.settings === null ? [] : [rail.settings])],
    [rail.items, rail.settings],
  );
  const offline = !online && !pathname.startsWith('/semaine');

  // The hold outlives the screens: a report sent on leaving Aujourd'hui says its refusal in Suivi, and « Rouvrir »
  // takes the reader back to it (EQ-03).
  return (
    <HerAppContext value={herPhone}>
      <HoldProvider>
        <ReopenProvider>
          <div className="nv-app">
            <a className="nv-skip" href="#contenu">
              Aller au contenu
            </a>
            <div className="nv-ambient" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <RailNav
              rail={rail}
              // On her phone Contenu is « + », and her contents are in Moi: their page lights it, as her notifications.
              current={
                herPhone && (tab === '/contenu' || tab === '/notifications' || herParentOf(asked) === '/moi')
                  ? '/moi'
                  : tab
              }
              onSignOut={onSignOut}
              account={account}
              head={
                scopesCreators(user) || goto ? (
                  <>
                    {scopesCreators(user) ? <CreatorScope place="rail" /> : null}
                    {goto ? <GotoLauncher user={user} pages={pages} place="rail" /> : null}
                  </>
                ) : undefined
              }
              creatorSheet={creatorSheet}
            >
              <UserMenu account={account} onSignOut={onSignOut} />
            </RailNav>
            <GuidesBesideProvider user={user} pathname={pathname}>
              <SectionTitleProvider value={current === null ? null : railLabel(rail, current)}>
                <Stage
                  key={current ?? 'none'}
                  pathname={pathname}
                  stage={main}
                  scoped={scopesCreators(user)}
                  home={rail.home}
                  user={user}
                  goto={goto ? pages : null}
                />
              </SectionTitleProvider>
            </GuidesBesideProvider>
            {/* Both regions are always there, empty when silent: a screen reader announces what comes into a region it
              already knows. */}
            <div className="nv-offline-region" role="status">
              {offline ? (
                <p className="nv-offline nv-glass nv-glass--thick">
                  <span className="nv-dot nv-tone--warn" aria-hidden="true" />
                  {user.role === 'creator' ? (
                    <>
                      <span>Hors ligne : ta semaine reste consultable.</span>
                      <Link to="/semaine" className="nv-btn nv-btn--soft nv-btn--sm">
                        Ouvrir ma semaine
                      </Link>
                    </>
                  ) : (
                    <span>Hors ligne : Impera revient dès que le réseau revient.</span>
                  )}
                </p>
              ) : null}
            </div>
            {hers ? <HerSheets /> : null}
            {hers ? <HerWord /> : null}
            <RewardOwedNotice user={user} pathname={pathname} />
            <p className="nv-notice-region" role="status">
              {said === null ? null : (
                <span className="nv-notice nv-glass nv-glass--thick" key={said.at}>
                  {said.text}
                </span>
              )}
            </p>
          </div>
        </ReopenProvider>
      </HoldProvider>
    </HerAppContext>
  );
}

/** What names a page in the address beside its path: a creator's tab, its view and the script open. */
const pageParamsOf = (search: Readonly<Record<string, unknown>>): string[] =>
  ['onglet', 'vue', 'script'].map((name) => {
    const value = search[name];
    return typeof value === 'string' ? value : '';
  });

/**
 * The stage of one section, made anew when the section changes. Once a sub-tab of the same section is chosen, the
 * page's header no longer plays its entrance: the title stays where it is and the sub-tabs' glass slides (NAV-08).
 */
function Stage({
  pathname,
  stage,
  scoped,
  home,
  user,
  goto,
}: {
  pathname: string;
  /** The pages « Aller à… » offers, whose button heads the page on the phone; `null` without it. */
  goto: readonly NavItem[] | null;
  /** The role's home screen, the only one the install card heads (choice of 21/11). */
  home: string;
  stage: RefObject<HTMLElement | null>;
  /** The account chooses a creator: on a phone the selector heads the page, the menu having no room for it. */
  scoped: boolean;
  user: Me;
}): JSX.Element {
  const herPhone = useHerApp();
  const [first] = useState(pathname);
  const [within, setWithin] = useState(false);
  if (!within && pathname !== first) setWithin(true);
  // Another page of the section is read from its top, not from where the last one was left (recette 24/12). Filters and
  // periods of the address stay on their page: they never move it.
  const place = useRouterState({
    select: ({ location }) => [location.pathname, ...pageParamsOf(location.search)].join(' '),
  });
  const placed = useRef(place);
  useLayoutEffect(() => {
    if (placed.current === place) return;
    placed.current = place;
    if (stage.current !== null) stage.current.scrollTop = 0;
  }, [place, stage]);
  return (
    <main className="nv-stage" id="contenu" tabIndex={-1} ref={stage} data-within={within ? '' : undefined}>
      {/* In a view (EQ-19) the banner heads every screen and stays in sight while the page scrolls. */}
      <ViewAsBanner user={user} />
      {/* On a phone the install card heads the role's home screen, in its flow: it never covers what the page shows
          (recette 11/11, SOC-14). In the creator's app it closes Aujourd'hui, what waits on her first. A computer keeps it in its corner. Never in a view: this device stays the viewer's. */}
      {user.viewAs === null && !herPhone ? <InstallNudge home={home} /> : null}
      {goto === null ? null : <GotoLauncher user={user} pages={goto} place="page" />}
      {scoped ? <CreatorScope place="page" /> : null}
      <Outlet />
    </main>
  );
}

/**
 * The brand, a way home. Never `aria-current`: the home tab of the rail already says where the account is, and two
 * links marked « page » would mislead a screen reader (NAV-09). The router's `Link` sets it on every active link, so
 * its props are spread first and the mark taken off after.
 */
function RailBrand({ to, label }: { to: Rail['home']; label: string }): JSX.Element {
  const link = useLinkProps({ to });
  return (
    <a {...link} className="nv-rail__brand" aria-label={label} aria-current={undefined}>
      <img className="nv-rail__mark" src="/impera-mark.svg" alt="" width={30} height={30} />
      <span className="nv-rail__name">Impera</span>
    </a>
  );
}

/** The row the lens lights for a section: the one shown, else the first (the gear of Réglages has no `data-section`). */
function litItem(nav: HTMLElement, section: string): HTMLElement | null {
  const rows = nav.querySelectorAll<HTMLElement>(`[data-section="${section}"]`);
  return [...rows].find((row) => row.offsetParent !== null) ?? rows[0] ?? null;
}

/**
 * The rail of one role: its tabs, the family headings, the agent's mode when the rail has the Dashboard, Réglages at
 * the foot. On the phone it becomes the tab bar, and what does not fit goes under « Plus ».
 */
export function RailNav({
  rail,
  current,
  onSignOut,
  account,
  head,
  creatorSheet = 'persona',
  children,
}: {
  rail: Rail;
  /** The sheet Créatrices opens the chosen creator on: the tab left open last on this device (ADR 0149 § 2). */
  creatorSheet?: CreatorSheet;
  /** Under the mark, before the tabs: the creator selector of the accounts that choose one (ADR 0134 § 3). */
  head?: JSX.Element | undefined;
  /** The section asked for, or null outside every section (an unknown address): no tab is lit. */
  current: string | null;
  /**
   * On the phone the account's menu is hidden: « Plus » says who is signed in, the appearance and the way out, and
   * shows on every rail for it, even one whose tabs all fit on the bar (recette 28/10, M14; NAV-02, NAV-03).
   */
  onSignOut?: () => void;
  account?: Account;
  children?: JSX.Element;
}): JSX.Element {
  const railRef = useRef<HTMLElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const isInMore = [...rail.more].some((to) => to === current);

  // Another tab chosen from the bar while the sheet is open: the sheet goes.
  useEffect(() => {
    setIsMoreOpen(false);
  }, [current]);

  // The lens slides to the active item and squashes on the way; the icon plays its gesture.
  useLayoutEffect(() => {
    const nav = railRef.current;
    const lens = lensRef.current;
    if (lens === null) return;
    const item = current === null || nav === null ? null : litItem(nav, current);
    // No tab to light: the lens goes, and comes back on the next one.
    // A row not shown here (Réglages' phone tab, on a computer where the gear says it) has no height: no lens either.
    lens.style.opacity = item === null || item.offsetHeight === 0 ? '0' : '';
    if (nav === null || item === null) return;
    lens.style.transform = `translateY(${String(item.offsetTop)}px)`;
    lens.style.height = `${String(item.offsetHeight)}px`;
    if (first.current) {
      first.current = false;
      return;
    }
    // On the phone, a tab under « Plus » is hidden: « Plus » plays for it.
    for (const host of isInMore ? [item, moreRef.current] : [item]) {
      const icon = host?.querySelector('svg');
      if (icon !== null && icon !== undefined) playOnce(icon, 'is-playing');
    }
  }, [current, isInMore]);

  // The rail grows and shrinks with the window, and Réglages sits at its foot: the lens follows its item there at once,
  // without its spring, rather than stay where the item was (recette ADR 0073, Réglages after a resize). A report
  // that finds the lens already sent to its item leaves a slide in progress alone. The first one counts like the others:
  // the selector can come in just before it, and the lens stayed on the row above (recette 24/12).
  useEffect(() => {
    const nav = railRef.current;
    const lens = lensRef.current;
    if (nav === null || lens === null || current === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const item = litItem(nav, current);
      if (item === null) return;
      const transform = `translateY(${String(item.offsetTop)}px)`;
      const height = `${String(item.offsetHeight)}px`;
      if (lens.style.transform === transform && lens.style.height === height) return;
      lens.style.setProperty('transition', 'none');
      lens.style.transform = transform;
      lens.style.height = height;
      lens.getBoundingClientRect();
      lens.style.removeProperty('transition');
    });
    observer.observe(nav);
    const headEl = nav.querySelector('.nv-rail__head');
    if (headEl !== null) observer.observe(headEl);
    return () => {
      observer.disconnect();
    };
  }, [current]);

  const { chosen: scoped } = useCreatorScope();
  const phone = usePhone();
  const herPhone = phone && rail.kind === 'creator';
  const playIcon = (event: { readonly currentTarget: Element }): void => {
    const icon = event.currentTarget.querySelector('svg');
    if (icon !== null) playOnce(icon, 'is-playing');
  };

  // A count leads to what it counts (audit du 21/12): with reports to decide, Équipe opens on them, not on its Planning.
  const reportsWait = useTeamCount(rail.items.some(({ to }) => to === '/equipe')) > 0;
  // Lyah's row says her state under her name on a computer (maquette du 10/12): only on a rail that reads her mode.
  const readsLyah = rail.items.some(({ to }) => to === '/');
  const hasLyah = readsLyah && rail.items.some(({ to }) => to === '/lyah');
  // Réglages is the gear of the account's row on a computer; its tab stays for the phone's bar or « Plus ».
  const gear = children === undefined ? null : rail.settings;
  const link = (item: NavItem, phoneOnly = false): JSX.Element => (
    <Link
      key={item.to}
      to={item.to === '/equipe' && reportsWait ? '/equipe/rapports' : item.to}
      // Créatrices opens on the creator the selector is set on: there the address is the choice (ADR 0134 § 3), on the
      // tab of her sheet left open last on this device (ADR 0149 § 2).
      {...(item.to === '/creatrices' && scoped !== null
        ? { search: { ...creatorsSearch(creatorSheet, null), creatrice: scoped } }
        : {})}
      data-section={item.to}
      data-phone={rail.more.has(item.to) ? 'more' : 'bar'}
      className={`nv-rail__item${phoneOnly ? ' nv-rail__item--phone' : ''}${item.to === '/lyah' && hasLyah ? ' nv-rail__item--lyah' : ''}`}
      aria-current={item.to === current ? 'page' : undefined}
      // The router lights any link the address starts with, and its aria-current wins: outside the tab's own section
      // only the exact address counts, so that /equipe/nexiste-pas lights nothing (NAV-01).
      activeOptions={{ exact: item.to !== current }}
      title={item.label}
      // Every click plays the icon's gesture, on the tab already open too (Charles, 21/11).
      onClick={playIcon}
    >
      <NavIcon name={item.icon} />
      {item.to === '/lyah' && hasLyah ? (
        <LyahRailState label={<span className="nv-rail__label">{item.label}</span>} />
      ) : (
        <span className="nv-rail__label">{item.label}</span>
      )}
      {/* On her phone the bell stands on Aujourd'hui: its news are not counted a second time on Moi. */}
      {herPhone && item.to === '/moi' ? null : <RailCount section={item.to} kind={rail.kind} />}
      {item.to === '/' ? <RevealCutMark /> : null}
    </Link>
  );

  const home = [...rail.items, ...(rail.settings === null ? [] : [rail.settings])].find(
    ({ to }) => to === rail.home,
  );
  const more = [...rail.items, ...(rail.settings === null ? [] : [rail.settings])].filter(({ to }) =>
    rail.more.has(to),
  );

  return (
    <nav
      className="nv-rail nv-glass-bar"
      ref={railRef}
      aria-label="Navigation"
      data-tabs={rail.items.length + (rail.settings === null ? 0 : 1)}
    >
      {/* The brand and, beside it, the two tools of every screen: the media's blur and the bell (maquette du 10/12). */}
      <div className="nv-rail__top">
        <RailBrand to={rail.home} label={`Impera, ${home?.label ?? 'accueil'}`} />
        <span className="nv-rail__tools">
          {account?.media === true ? <MediaBlurToggle variant="icon" /> : null}
          {account === undefined ? null : <NotificationBell open={current === '/notifications'} />}
        </span>
      </div>
      {/* Always there, even empty: the lens is placed again when the selector comes in or goes (its creators read). */}
      <div className="nv-rail__head">{head}</div>
      <span className="nv-rail__lens" ref={lensRef} aria-hidden="true" />
      {rail.items.map((item, index) => {
        // The first tab of a family opens it: with a heading, or a gap when the family has that tab alone. A rail with no
        // heading at all (the operator's) is one list: no gap, its tabs 42 px apart as in a family (PIL-15).
        // A tab of no family after a family closes it with the same gap (the manager's Moi after Agence, ADR 0149 § 2).
        const opens =
          index > 0 && item.family !== rail.items[index - 1]?.family && rail.headed.size > 0
            ? { family: item.family }
            : null;
        return (
          <Fragment key={item.to}>
            {opens !== null ? (
              opens.family !== null && rail.headed.has(opens.family) ? (
                <span className="nv-rail__heading">{FAMILY_LABELS[opens.family]}</span>
              ) : (
                <span className="nv-rail__gap" aria-hidden="true" />
              )
            ) : null}
            {/* On her phone Contenu is the « + » of the bar: she drops from any page (maquette du 24/12). */}
            {herPhone && item.to === '/contenu' ? <HerDrop /> : link(item)}
          </Fragment>
        );
      })}
      <span className="nv-rail__sp" />
      {/* Lyah's row already says her state; a rail without it keeps the pill. On the Dashboard the mode's own control is
          on screen: the pill would say it twice (NAV-07). */}
      {readsLyah && !hasLyah && current !== '/' ? <AgentPill /> : null}
      {rail.settings === null ? null : link(rail.settings, gear !== null)}
      {/* No « Plus » when the tabs fit and Moi › Préférences holds the rest (D-03). */}
      {more.length === 0 && (onSignOut === undefined || !rail.phoneMenu) ? null : (
        <button
          ref={moreRef}
          type="button"
          className="nv-rail__item nv-rail__more"
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
          data-current={isInMore}
          onClick={(event) => {
            playIcon(event);
            setIsMoreOpen(!isMoreOpen);
          }}
        >
          <NavIcon name="more" />
          <span className="nv-rail__label">Plus</span>
          {/* What waits under « Plus » (Paie's statements): a dot on its corner, the words for a screen reader. The
              figures themselves are in the sheet (ADR 0134 § 8). */}
          <span className="nv-rail__under">
            {more.map((item) => (
              <RailCount key={item.to} section={item.to} kind={rail.kind} />
            ))}
            {account === undefined ? null : <UnseenCount open={current === '/notifications'} />}
          </span>
        </button>
      )}
      {children === undefined ? null : (
        <div className="nv-rail__foot">
          {children}
          {gear === null ? null : (
            <Link
              to={gear.to}
              className="nv-rail__tool nv-rail__gear"
              aria-current={current === gear.to ? 'page' : undefined}
              activeOptions={{ exact: current !== gear.to }}
              title={gear.label}
              aria-label={gear.label}
              onClick={playIcon}
            >
              <NavIcon name={gear.icon} />
              <RailCount section={gear.to} kind={rail.kind} />
            </Link>
          )}
        </div>
      )}
      {isMoreOpen ? (
        <MoreSheet
          items={more}
          current={current}
          onSignOut={onSignOut}
          account={account}
          reportsWait={reportsWait}
          onClose={() => {
            setIsMoreOpen(false);
            moreRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </nav>
  );
}

/**
 * What the phone's bar has no room for: a glass sheet over the bar (it floats). A modal dialog: Tab stays inside, Escape
 * or a tap outside closes it, and so does choosing a tab; the focus goes back to « Plus ».
 */
export function MoreSheet({
  items,
  current,
  onSignOut,
  account,
  reportsWait,
  onClose,
}: {
  items: readonly NavItem[];
  current: string | null;
  onSignOut?: (() => void) | undefined;
  account?: Account | undefined;
  /** Reports to decide: Équipe opens on them. */
  reportsWait: boolean;
  onClose: () => void;
}): JSX.Element {
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const target =
      sheet.current?.querySelector<HTMLElement>('[aria-current="page"]') ??
      sheet.current?.querySelector<HTMLElement>('a[href], button');
    target?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close.current();
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, []);

  // Moi among the tabs holds the account, its appearance, security and way out: the sheet does not say them a second
  // time under it (L07-16). The notifications stay, with what is new: « Plus » announces them (audit du 21/12).
  const inMoi = items.some((item) => item.to === '/moi');
  const own = inMoi ? undefined : account;
  const out = inMoi ? undefined : onSignOut;
  // On the body: the rail's glass would capture `position: fixed`.
  return createPortal(
    <>
      <div className="nv-more-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={sheet}
        className="nv-more nv-glass nv-glass--thick"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nv-more-title"
        onKeyDown={keepTabInside}
      >
        <h2 className="nv-eyebrow nv-more__title" id="nv-more-title">
          Plus
        </h2>
        {items.map((item, index) => (
          <Link
            key={item.to}
            to={item.to === '/equipe' && reportsWait ? '/equipe/rapports' : item.to}
            className="nv-more__item nv-enter"
            style={{ '--nv-i': index + 1 }}
            aria-current={item.to === current ? 'page' : undefined}
            activeOptions={{ exact: item.to !== current }}
            onClick={onClose}
          >
            <NavIcon name={item.icon} />
            {item.label}
            <RailCount section={item.to} />
          </Link>
        ))}
        {own === undefined ? null : (
          <div className="nv-more__account nv-enter" style={{ '--nv-i': items.length + 1 }}>
            <Avatar kind={own.avatar} name={own.name} size={32} />
            <span className="nv-user__id">
              <span>{own.name}</span>
              <small>{own.role}</small>
            </span>
          </div>
        )}
        {own === undefined ? null : (
          <div className="nv-enter" style={{ '--nv-i': items.length + 2 }}>
            <AppearanceChoice />
          </div>
        )}
        {account?.media === true ? (
          <div className="nv-enter" style={{ '--nv-i': items.length + 3 }}>
            <MediaBlurToggle variant="sheet" />
          </div>
        ) : null}
        {account === undefined ? null : (
          <Link
            to="/notifications"
            className="nv-more__item nv-enter"
            style={{ '--nv-i': items.length + 4 }}
            onClick={onClose}
          >
            <NavIcon name="bell" />
            Notifications
            <UnseenCount open={current === '/notifications'} />
          </Link>
        )}
        {own === undefined ? null : (
          <Link
            to={own.security}
            className="nv-more__item nv-enter"
            style={{ '--nv-i': items.length + 5 }}
            onClick={onClose}
          >
            <NavIcon name="shield" />
            Sécurité
          </Link>
        )}
        {own === undefined ? null : (
          <Link
            to={HELP_PATH}
            className="nv-more__item nv-enter"
            style={{ '--nv-i': items.length + 6 }}
            onClick={onClose}
          >
            <NavIcon name="help" />
            Aide
          </Link>
        )}
        {out === undefined ? null : (
          <button
            type="button"
            className="nv-more__item nv-more__out nv-enter"
            style={{ '--nv-i': items.length + 7 }}
            onClick={out}
          >
            <NavIcon name="sign-out" />
            Se déconnecter
          </button>
        )}
      </div>
    </>,
    document.body,
  );
}

/**
 * The account's menu at the foot of the rail: who is signed in, the appearance of this browser (NAV-03), its security
 * (SEC-04), the way out.
 * A popover, not a menu: it holds a radio group.
 */
function UserMenu({ account, onSignOut }: { account: Account; onSignOut: () => void }): JSX.Element {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: PointerEvent | KeyboardEvent): void => {
      const outside = event.target instanceof Node && ref.current?.contains(event.target) !== true;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        setOpen(false);
        button.current?.focus({ preventScroll: true });
        return;
      }
      if (outside) setOpen(false);
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
    return () => {
      removeEventListener('pointerdown', close);
      removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="nv-user" ref={ref}>
      <button
        ref={button}
        type="button"
        className="nv-user__btn"
        aria-expanded={open}
        aria-controls="nv-user-menu"
        title={account.name}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Avatar kind={account.avatar} name={account.name} size={32} />
        <span className="nv-user__id">
          <span>{account.name}</span>
          <small>{account.role}</small>
        </span>
      </button>
      {open ? (
        <div className="nv-user__menu nv-glass nv-glass--thick" id="nv-user-menu">
          <AppearanceChoice />
          {account.agent ? <LyahMascotToggle className="nv-btn nv-btn--plain nv-btn--sm" /> : null}
          <Link
            to={account.security}
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setOpen(false);
            }}
          >
            <NavIcon name="shield" />
            {account.security === '/moi/compte' ? 'Compte' : 'Sécurité'}
          </Link>
          <Link
            to={HELP_PATH}
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setOpen(false);
            }}
          >
            <NavIcon name="help" />
            Aide
          </Link>
          {account.extension ? (
            <Link
              to="/aide/extension"
              className="nv-btn nv-btn--plain nv-btn--sm"
              onClick={() => {
                setOpen(false);
              }}
            >
              <NavIcon name="puzzle" />
              Extension
            </Link>
          ) : null}
          <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onSignOut}>
            <NavIcon name="sign-out" />
            Se déconnecter
          </button>
        </div>
      ) : null}
    </div>
  );
}
