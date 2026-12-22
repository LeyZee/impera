import type { CreatorId, CreatorSummary, Me, PreparedScriptView } from '@impera/contracts';
import { Link, useBlocker, useNavigate, useRouteContext, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { AccessSection } from './AccessSection';
import { ArchivedCreators } from './ArchivedCreators';
import { LeaveConfirm } from './LeaveConfirm';
import { NewCreatorForm } from './NewCreatorForm';
import { AgendaSection } from './agenda/AgendaSection';
import { AlertsTab } from './alerts/AlertsTab';
import { useCreators } from './api';
import { BurnedFansSection } from './burned-fans/BurnedFansSection';
import { CustomOrdersSection } from './custom-orders/CustomOrdersSection';
import { CustomPricesSection } from './custom-prices/CustomPricesSection';
import { DropsSection } from './drops/DropsSection';
import { IdeasSection } from './ideas/IdeasSection';
import { useIdeas } from './ideas/api';
import { LyahTab } from './lyah/LyahTab';
import { ApercuSheet } from './overview/ApercuSheet';
import { CreatorsList } from './overview/CreatorsList';
import { useCreatorsOverview } from './overview/api';
import { hasActivePersonaOf } from './overview/model';
import { ideasSum, requestsSum, shootSum } from './overview/sheet-model';
import { PersonaSection } from './persona/PersonaSection';
import { Segment } from './persona/fields';
import { ArchiveSection, ProfileSection } from './profile/ProfileSection';
import { AgencyRateSection } from './rate/AgencyRateSection';
import { RequestsSection } from './requests/RequestsSection';
import { ScriptsSection } from './scripts/ScriptsSection';
import { PreparedScriptsView } from './scripts/prepared/PreparedScriptsView';
import { ScriptsToCopyView } from './scripts/prepared/ScriptsToCopyView';
import { usePreparedScripts } from './scripts/prepared/api';
import {
  CREATOR_GONE,
  CREATOR_TABS,
  accountCardId,
  creatorsSearch,
  rememberCreatorTab,
  scriptSearch,
  sheetSearch,
  sheetsFor,
  tabOf,
  type CreatorSheet,
  type CreatorTabName,
} from './search';
import { ShootSection } from './shoot/ShootSection';
import { useRhythm } from './shoot/api';
import { TelegramChannelSection } from './telegram/TelegramChannelSection';
import { ChannelWeekSection } from './telegram/week/ChannelWeekSection';
import { VaultPage } from './vault/VaultPage';
import { WishesView } from './wishes/WishesView';
import './sheet.css';

import { AgentSwitch } from '@/agent/AgentSwitch';
import { canSwitch, withPersona } from '@/agent/state';
import { dayOf } from '@/scheduling/time';
import { FansSheet } from '@/screens/fans/FansSheet';
import { useWaiting } from '@/screens/fans/api';
import { useAiOutage } from '@/screens/tracking/outage';
import { StructuresView } from '@/scripts/StructuresPage';
import { useCreatorSetups } from '@/setup/api';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { CrownArt } from '@/shell/art/EmptyArt';
import { Page, PageHeader, SubNav } from '@/shell/layout';
import { creatorSheetTitle } from '@/shell/nav';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import { StockSection } from '@/stock/StockOverview';

export type CreatorTab = CreatorSheet;

/** What each tab of her sheet is called (navigation du 06/12, « ok maquette fiche » du 12/12). */
const TAB_LABELS: Readonly<Record<CreatorTabName, string>> = {
  overview: 'Aperçu',
  fans: 'Fans',
  ai: 'Lyah',
  content: 'Contenu',
  week: 'Semaine',
  persona: 'Persona',
  account: 'Compte',
};

/**
 * The views of Contenu, in their order: what she dropped, her coffre, her scripts, her orders. Each view holds its
 * filter (`CONTENT_FILTERS`); the sheet on screen says which view is lit. Semaine is one page, no views.
 */
const CONTENT_VIEWS: readonly (readonly [CreatorSheet, string])[] = [
  ['content', 'Déposés'],
  ['vault', 'Coffre'],
  ['scripts', 'Scripts'],
  ['custom', 'Commandes'],
];

/** The view of Contenu a sheet is lit under. */
const CONTENT_VIEW_OF: Partial<Readonly<Record<CreatorSheet, CreatorSheet>>> = {
  content: 'content',
  vault: 'vault',
  stock: 'vault',
  scripts: 'scripts',
  copy: 'scripts',
  structures: 'scripts',
  custom: 'custom',
  wishes: 'custom',
};

/**
 * The filter under a view of Contenu: the two coffres (ADR 0162), the scripts ready to copy and the agency's structures,
 * the fans' envies.
 */
const CONTENT_FILTERS: Partial<
  Readonly<
    Record<
      CreatorSheet,
      { readonly label: string; readonly options: readonly (readonly [CreatorSheet, string])[] }
    >
  >
> = {
  vault: {
    label: 'Quel coffre',
    options: [
      ['vault', 'Reveal'],
      ['stock', 'Impera'],
    ],
  },
  scripts: {
    label: 'Quels scripts',
    options: [
      ['scripts', 'Tous'],
      ['copy', 'À copier dans Reveal'],
      // The agency's structures, asked of every creator: the owner's alone.
      ['structures', 'Structures'],
    ],
  },
  custom: {
    label: 'Commandes ou envies',
    options: [
      ['custom', 'Commandes'],
      ['wishes', 'Envies'],
    ],
  },
};

/**
 * Créatrices: first the list of the creators, one card each with what the agency needs to know of her (« ok
 * liste-créatrices », Charles, 06/11), where the owner adds one; then, once one is picked, her sheet in seven tabs
 * (navigation du 06/12, « ok maquette fiche » du 12/12): Aperçu, how she is in five seconds and where it opens; her fans;
 * Lyah; Contenu (what she dropped, her coffres, her scripts, her orders); Semaine (her week, what the agency asks of
 * her, her ideas of the day, her shooting, on one page); her persona; her account (her profile, her access, the
 * agency's part, her words watched, her Telegram channel). The views inside a tab are one segmented selector, never a
 * second bar of tabs (ADR 0149 § 3). Always the list first, even with one creator. The tab, the view and the creator
 * live in the address (`?onglet=contenu&vue=coffre&creatrice=<id>`): no creator, or one the list does not hold, is the list.
 * Changes not saved are never lost silently: leaving asks first.
 */
export function CreatorsPage({
  tab,
  creatorId,
  onCreator,
  folderId = null,
  onFolder,
}: {
  tab: CreatorTab;
  /** The creator in the address; none, or one the list does not hold, shows the list. */
  creatorId: CreatorId | null;
  onCreator: (id: CreatorId) => void;
  /** Her vault folder opened in Médias, from the address (`dossier`). */
  folderId?: string | null;
  onFolder?: (id: string | null) => void;
}): JSX.Element {
  const { user } = useRouteContext({ from: '__root__' });
  const query = useCreators();
  const creators = query.data ?? [];
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  // The script open in Scripts, from the address (PRO1-06).
  const scriptId = useSearch({ strict: false, select: (search) => search.script ?? null });
  /** The persona, the hours or a card of Compte on screen holds changes not saved: which ones. */
  const [unsaved, setUnsaved] = useState<readonly string[]>([]);
  const dirty = unsaved.length > 0;
  // Stable ones: a section tells its state from an effect that follows the callback it was given.
  const mark = useCallback((what: string, now: boolean): void => {
    setUnsaved((before) =>
      now === before.includes(what) ? before : now ? [...before, what] : before.filter((one) => one !== what),
    );
  }, []);
  const setDirty = useCallback(
    (now: boolean): void => {
      mark('sheet', now);
    },
    [mark],
  );
  const setTelegramDirty = useCallback(
    (now: boolean): void => {
      mark('telegram', now);
    },
    [mark],
  );
  const setLyahDirty = useCallback(
    (now: boolean): void => {
      mark('lyah', now);
    },
    [mark],
  );
  const setRateDirty = useCallback(
    (now: boolean): void => {
      mark('rate', now);
    },
    [mark],
  );
  // Any navigation, a tab, « ← Créatrices », a link of the menu or a step back included, waits for the same confirmation; a
  // reload or a closed tab gets the browser's own.
  const blocker = useBlocker({
    shouldBlockFn: () => true,
    disabled: !dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const isOwner = user.role === 'owner';
  const current = creators.find((creator) => creator.id === creatorId);
  // An address naming a creator the list does not hold (archived, or not the reader's) leads back to the list and says
  // why, never a silent list (PRO1-16); read once the list is settled, so a creator just added is never sent away.
  const gone = creatorId !== null && query.isSuccess && !query.isFetching && current === undefined;
  useEffect(() => {
    if (!gone) return;
    void navigate({
      to: '/creatrices',
      search: creatorsSearch(tab, null),
      replace: true,
      state: { notice: CREATOR_GONE },
    });
  }, [gone, navigate, tab]);
  // Added from the list; with no creator yet, the owner is asked for one first: the persona needs her.
  const showForm = isOwner && current === undefined && (adding || (query.isSuccess && creators.length === 0));
  const selected = current?.id ?? null;
  const listing = current === undefined && !showForm;
  // The router keeps each member to their sheets (`sheetsFor`); here they also need a creator.
  const sheets = sheetsFor(user);
  const waiting = useWaiting(sheets.includes('fans'));
  const unansweredHere =
    waiting.data?.perCreator.find((one) => one.creatorId === current?.id)?.unanswered ?? 0;
  /** The sheet a card of the list opens, and the one on screen: the address's, when this member opens it. */
  const shown: CreatorTab = sheets.includes(tab) ? tab : (sheets[0] ?? 'persona');
  /** Semaine is one page: which of its parts the address opens. */
  const weekPart = shown === 'shoot' || shown === 'ideas' || shown === 'requests' ? shown : null;
  const shownTab = tabOf(shown);
  // The tab of her sheet on screen is the one Créatrices opens on next time, on this device (ADR 0149 § 2).
  // A script opened from « À copier dans Reveal », for « Scripts » to open at once; forgotten on leaving « Scripts ».
  const [opening, setOpening] = useState<PreparedScriptView | null>(null);
  useEffect(() => {
    if (shown !== 'scripts') return undefined;
    return () => {
      setOpening(null);
    };
  }, [shown, selected]);
  const onSheet = current !== undefined;
  useEffect(() => {
    if (onSheet) rememberCreatorTab(shown);
  }, [onSheet, shown]);
  // The browser tab names her and the tab of her sheet, after the shell's « Créatrices · Impera » (NAV-06).
  const title = creatorSheetTitle(
    current === undefined ? null : { tab: TAB_LABELS[shownTab], name: current.displayName },
  );
  useEffect(() => {
    document.title = title;
  }, [title]);

  const leaving = blocker.status === 'blocked';
  const stay = (): void => {
    if (blocker.status === 'blocked') blocker.reset();
  };
  const leave = (): void => {
    if (blocker.status === 'blocked') blocker.proceed();
  };

  const body = (): JSX.Element => {
    if (query.isError) {
      return (
        <section className="ps-page">
          <Failure onRetry={() => void query.refetch()} />
        </section>
      );
    }
    if (query.isPending) {
      // The list waits in the shape of its cards, so nothing jumps when they arrive (recette 11/11, ADM-21).
      if (creatorId === null)
        return (
          <Skeleton label="Chargement des créatrices…">
            <div className="cl-grid">
              <SkeletonCard lines={2} height={136} />
              <SkeletonCard lines={2} height={136} />
            </div>
          </Skeleton>
        );
      return (
        <section className="ps-page" aria-busy="true">
          <div className="nv-plate ps-head ps-skeleton" />
          <div className="nv-plate ps-panel ps-skeleton ps-skeleton--tall" />
        </section>
      );
    }
    if (!isOwner && creators.length === 0) {
      return (
        <section className="ps-page">
          <Empty plate art={<CrownArt />} title="Aucune créatrice ne t’est confiée">
            Le propriétaire choisit les créatrices de chaque compte. Demande-lui de t’en confier une.
          </Empty>
        </section>
      );
    }
    if (showForm) {
      return (
        <section className="ps-page">
          {creators.length === 0 ? (
            // The first visit: one line on where this leads, before the form (CREA-28).
            <p className="ps-muted cr-first">
              Commence par ta première créatrice : son nom, puis sa persona juste après.
            </p>
          ) : null}
          <NewCreatorForm
            onCreated={(creator) => {
              setAdding(false);
              // A new creator has nothing to show on her Aperçu yet: her persona first, as the line above says.
              void navigate({ to: '/creatrices', search: creatorsSearch('persona', creator.id) });
            }}
            onCancel={
              creators.length === 0
                ? null
                : () => {
                    setAdding(false);
                  }
            }
          />
        </section>
      );
    }
    if (listing)
      return <CreatorsList creators={creators} sheet={shown} isOwner={isOwner} switches={canSwitch(user)} />;
    if (shown === 'overview' && current !== undefined)
      return <ApercuSheet key={current.id} creator={current} isOwner={isOwner} />;
    if (shownTab === 'week' && current !== undefined) {
      // One page (navigation du 06/12): her week open, the rest folded; the part the address names opens.
      return (
        <div className="cr-week" key={current.id}>
          {sheets.includes('agenda') ? (
            <AgendaSection
              creatorId={current.id}
              creatorName={current.displayName}
              timezone={current.timezone}
              canValidate={isOwner}
            />
          ) : null}
          {sheets.includes('requests') ? (
            <WeekPart
              title="Ce qu’on lui demande"
              sum={<RequestsSum creator={current} />}
              open={weekPart === 'requests'}
            >
              <RequestsSection
                creatorId={current.id}
                creatorName={current.displayName}
                timezone={current.timezone}
                isOwner={isOwner}
              />
            </WeekPart>
          ) : null}
          {sheets.includes('ideas') ? (
            <WeekPart
              title="Les idées du jour"
              sum={<IdeasSum creator={current} />}
              open={weekPart === 'ideas'}
            >
              <IdeasSection
                creatorId={current.id}
                creatorName={current.displayName}
                timezone={current.timezone}
              />
            </WeekPart>
          ) : null}
          {sheets.includes('shoot') ? (
            <WeekPart title="Tournage" sum={<ShootSum creator={current} />} open={weekPart === 'shoot'}>
              <ShootSection
                creatorId={current.id}
                creatorName={current.displayName}
                timezone={current.timezone}
              />
            </WeekPart>
          ) : null}
        </div>
      );
    }
    if (shown === 'fans' && current !== undefined) {
      // Her fans first (écran des fans, 27/11): who waits, who answers him, and the capsule of the agent.
      return <FansSheet key={current.id} creatorId={current.id} creatorName={current.displayName} />;
    }
    if (shown === 'vault' && current !== undefined) {
      return (
        <section className="ps-page" aria-label={`Coffre de ${current.displayName}`}>
          <VaultPage
            key={current.id}
            creatorId={current.id}
            creatorName={current.displayName}
            isOwner={isOwner}
            folderId={folderId}
            {...(onFolder === undefined ? {} : { onFolder })}
          />
        </section>
      );
    }
    if (shown === 'scripts' && current !== undefined) {
      // Her scripts in preparation and their editor (ADR 0149 § 1); the editor sends to « À copier dans Reveal ».
      return (
        <PreparedScriptsView
          key={`${current.id}:${opening?.id ?? ''}`}
          creatorId={current.id}
          creatorName={current.displayName}
          opening={opening}
          scriptId={scriptId}
          onScript={(id) => {
            // Pushed: the browser's step back returns to the list, a reload reopens the script (PRO1-06).
            void navigate({ to: '/creatrices', search: scriptSearch(current.id, id) });
          }}
          onCopy={() => {
            setOpening(null);
            void navigate({ to: '/creatrices', search: creatorsSearch('copy', current.id) });
          }}
        />
      );
    }
    if (shown === 'copy' && current !== undefined) {
      // What is ready to copy by hand, then the scripts she sent; a script opened here shows in « Scripts ».
      return (
        <ScriptsToCopyView
          key={current.id}
          creatorId={current.id}
          creatorName={current.displayName}
          sent={
            <ScriptsSection
              creatorId={current.id}
              creatorName={current.displayName}
              timezone={current.timezone}
            />
          }
          onOpen={(script) => {
            setOpening(script);
            void navigate({ to: '/creatrices', search: scriptSearch(current.id, script.id) });
          }}
        />
      );
    }
    if (shown === 'wishes' && current !== undefined) {
      // Her paying fans' envies and what no script of hers can still offer them (ADR 0184).
      return (
        <WishesView
          key={current.id}
          creatorId={current.id}
          creatorName={current.displayName}
          isOwner={isOwner}
        />
      );
    }
    if (shown === 'custom' && current !== undefined) {
      // Her orders first, read by an active manager too; her grid, the owner's alone, below (trous béants point 6).
      return (
        <div className="cso-sheet">
          <CustomOrdersSection
            key={`orders-${current.id}`}
            creatorId={current.id}
            creatorName={current.displayName}
            timezone={current.timezone}
            canAnswer={isOwner}
          />
          {isOwner ? (
            <CustomPricesSection
              key={current.id}
              creatorId={current.id}
              creatorName={current.displayName}
              onDirty={setDirty}
            />
          ) : null}
        </div>
      );
    }
    if (shown === 'structures' && current !== undefined) return <StructuresView />;
    if (shown === 'stock' && current !== undefined)
      return <StockSection key={current.id} creatorId={current.id} creatorName={current.displayName} />;
    if (shown === 'content' && current !== undefined) {
      return (
        <DropsSection
          key={current.id}
          creatorId={current.id}
          creatorName={current.displayName}
          timezone={current.timezone}
        />
      );
    }
    if (shownTab === 'account' && current !== undefined) {
      // One page, a card per subject (ADR 0149 § 1): an address of before lands on its card (`#part`). Since the audit
      // des onglets (10/12, maquette validée): her profile (her time zone with it), her access, the agency's part, how a
      // lost fan is counted, her Telegram channel; her archiving alone at the bottom. What sets Lyah went to Lyah, the
      // setting of her fans' envies beside them (Scripts › Envies).
      return (
        <div className="cr-account" key={current.id}>
          <div id={accountCardId('profile')} className="cr-account__card">
            <ProfileSection
              creatorId={current.id}
              creatorName={current.displayName}
              tint={current.tint ?? null}
              timeZone={current.timezone}
            />
          </div>
          <div id={accountCardId('access')} className="cr-account__card">
            <AccessSection creatorId={current.id} creatorName={current.displayName} />
          </div>
          <div id={accountCardId('rate')} className="cr-account__card">
            <AgencyRateSection
              creatorId={current.id}
              creatorName={current.displayName}
              onDirty={setRateDirty}
            />
          </div>
          {isOwner ? (
            <div id="fans-brules" className="cr-account__card">
              <BurnedFansSection creatorId={current.id} />
            </div>
          ) : null}
          {sheets.includes('alerts') ? (
            <div id={accountCardId('alerts')} className="cr-account__card">
              <AlertsTab creatorId={current.id} creatorName={current.displayName} />
            </div>
          ) : null}
          <div id={accountCardId('telegram')} className="cr-account__card">
            <TelegramChannelSection creatorId={current.id} onDirty={setTelegramDirty} />
            <ChannelWeekSection creatorId={current.id} timeZone={current.timezone} />
          </div>
          {isOwner ? (
            <div id="archiver" className="cr-account__card cr-account__card--apart">
              <ArchiveSection creatorId={current.id} creatorName={current.displayName} />
            </div>
          ) : null}
        </div>
      );
    }
    return shown === 'hours' && current !== undefined ? (
      // Everything Lyah applies for her, in seven groups (audit des onglets, maquette validée le 10/12).
      <LyahTab
        key={current.id}
        creatorId={current.id}
        creatorName={current.displayName}
        timezone={current.timezone}
        onDirty={setLyahDirty}
        onElsewhere={() => {
          void navigate({ to: '/creatrices', search: creatorsSearch('persona', current.id) });
        }}
      />
    ) : (
      <PersonaSection
        key={selected ?? 'none'}
        part="sheet"
        onElsewhere={() => {
          // A versioned field of the onglet Lyah to fix: the owner finds it in Lyah; the others read it, nothing to open.
          if (isOwner && current !== undefined)
            void navigate({ to: '/creatrices', search: creatorsSearch('hours', current.id) });
        }}
        creatorId={selected}
        canSave={isOwner}
        isOwner={isOwner}
        readsCorrections={user.teamScope === 'owner' || user.teamScope === 'agency'}
        creatorName={current?.displayName ?? null}
        timezone={current?.timezone ?? null}
        onDirty={setDirty}
      />
    );
  };
  // The tabs of her sheet (her fans, then the seven), in the header like every section's sub-tabs (NAV-10); they say where one is. Each
  // opens on the first of its views this member opens.
  const switchShown = sheets.length > 1 && current !== undefined && !showForm && query.isSuccess;
  const tabs = CREATOR_TABS.flatMap((name) => {
    const first = sheets.find((sheet) => tabOf(sheet) === name);
    return first === undefined ? [] : [{ name, first }];
  });
  // The views of the tab on screen this member opens: one alone needs no selector.
  const views = shownTab === 'content' ? CONTENT_VIEWS.filter(([sheet]) => sheets.includes(sheet)) : [];
  const shownView = CONTENT_VIEW_OF[shown] ?? shown;
  const filter = shownTab === 'content' ? CONTENT_FILTERS[shownView] : undefined;
  const filters = (filter?.options ?? []).filter(([sheet]) => sheets.includes(sheet));

  // On a phone the views scroll sideways: the one on screen is brought into sight (Design, 04/12).
  const viewsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = viewsRef.current;
    const on = bar?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (bar === null || on === null || on === undefined) return;
    const box = bar.getBoundingClientRect();
    const one = on.getBoundingClientRect();
    if (one.right > box.right || one.left < box.left)
      bar.scrollLeft += one.left - box.left - (box.width - one.width) / 2;
  }, [shown, switchShown, views.length]);

  const lead = isOwner
    ? 'Tes créatrices d’un coup d’œil. Ouvre-en une pour sa fiche et tous ses réglages.'
    : sheets.includes('overview')
      ? 'Les créatrices qui te sont confiées. Ouvre-en une pour sa fiche.'
      : // Her whole sheet is the owner's and an active manager's (persona_full_forbidden): no promise of it here (L08-M10).
        'Les créatrices qui te sont confiées.';

  return (
    <Page>
      {current === undefined ? (
        <PageHeader
          title="Créatrices"
          {...(showForm ? {} : { lead })}
          actions={
            isOwner && !showForm && query.isSuccess ? (
              <>
                {/* The script structures are the agency's, asked of every creator: a screen of their own (SC-01 c). */}
                <Link to="/creatrices/structures" className="nv-btn nv-btn--soft nv-btn--sm">
                  Structures de script
                </Link>
                <button
                  type="button"
                  className="nv-btn nv-btn--neon nv-btn--sm"
                  onClick={() => {
                    setAdding(true);
                  }}
                >
                  Ajouter une créatrice
                </button>
              </>
            ) : undefined
          }
        />
      ) : (
        <PageHeader
          eyebrow={
            <Link
              to="/creatrices"
              // The list has no tab (NAV-10): a card opens her sheet on its Aperçu.
              search={{}}
              className="nv-btn nv-btn--plain nv-btn--sm"
            >
              <Icon name="back" />
              Créatrices
            </Link>
          }
          title={
            <span className="cr-sheet-name">
              <Avatar kind="creator" name={current.displayName} size={48} tint={current.tint ?? null} />
              {current.displayName}
            </span>
          }
          // Her AI's switch (ADR 0148 § 1) next to her name, on every tab of her sheet: the same setting as the
          // Dashboard's control (avis Design, 19/11: in the header, not as a card of the tab).
          actions={showForm ? undefined : <CreatorAgentSwitch creator={current} user={user} />}
          tabs={
            switchShown ? (
              <SubNav
                label="Fiche de la créatrice"
                items={tabs.map(({ name, first }) => ({
                  to: '/creatrices',
                  search: sheetSearch(sheets, first, selected),
                  current: shownTab === name,
                  label: TAB_LABELS[name],
                  // Her fans « Sans réponse » on her Fans tab, the count of « À répondre » (écran des fans).
                  ...(name === 'fans' && unansweredHere > 0
                    ? {
                        count: unansweredHere,
                        countLabel: `${String(unansweredHere)} ${unansweredHere > 1 ? 'fans sans réponse' : 'fan sans réponse'}`,
                      }
                    : {}),
                }))}
              />
            ) : undefined
          }
        />
      )}
      {/* One child of the page: the sheet follows the switch, never pushed to the foot of the screen (CREA-03). */}
      <div className="ps-sheet">
        {leaving ? <LeaveConfirm onLeave={leave} onStay={stay} /> : null}
        {/* Her « Mise en route » (pilotage plan W1) is on her Aperçu alone, folded at its foot (« ok maquette fiche »). */}
        {switchShown && views.length > 1 ? (
          <div className="cr-views" ref={viewsRef}>
            <Segment<CreatorSheet>
              label="Vue de son contenu"
              value={shownView}
              options={views.map(([sheet, name]) => ({ value: sheet, label: name }))}
              onChange={(sheet) =>
                void navigate({ to: '/creatrices', search: creatorsSearch(sheet, selected) })
              }
            />
          </div>
        ) : null}
        {switchShown && filter !== undefined && filters.length > 1 ? (
          <div className="cr-views cr-views--filter">
            <FilterSelector
              label={filter.label}
              value={shown}
              options={filters}
              // « À copier dans Reveal » says how many of hers wait to be copied.
              {...(shownView === 'scripts' ? { readyOf: current.id } : {})}
              onChange={(sheet) =>
                void navigate({ to: '/creatrices', search: creatorsSearch(sheet, selected) })
              }
            />
          </div>
        ) : null}
        {body()}
        {/* The archived creators, folded at the foot of the list, the owner's alone (ADR 0071 § 2). */}
        {isOwner && listing && query.isSuccess ? <ArchivedCreators onRestored={onCreator} /> : null}
      </div>
    </Page>
  );
}

/** A part of Semaine, folded but the one the address names (navigation du 06/12). */
function WeekPart({
  title,
  sum,
  open,
  children,
}: {
  title: string;
  sum: JSX.Element;
  open: boolean;
  children: JSX.Element;
}): JSX.Element {
  return (
    <details className="nv-disclosure nv-plate cr-week__part" open={open || undefined}>
      <summary>
        <span className="nv-disclosure__title">{title}</span>
        {sum}
      </summary>
      <div className="nv-disclosure__body cr-week__body">{children}</div>
    </details>
  );
}

/** What waits in a folded part of Semaine, said on its summary: without it, nobody knows whether to open it. */
function PartSum({ text }: { text: string | null }): JSX.Element | null {
  return text === null ? null : <span className="nv-disclosure__sum">{text}</span>;
}

function RequestsSum({ creator }: { creator: CreatorSummary }): JSX.Element | null {
  const overview = useCreatorsOverview();
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  return <PartSum text={requestsSum(card?.requests, dayOf(new Date(), creator.timezone))} />;
}

function IdeasSum({ creator }: { creator: CreatorSummary }): JSX.Element | null {
  const ideas = useIdeas(creator.id, dayOf(new Date(), creator.timezone));
  return <PartSum text={ideasSum(ideas.data)} />;
}

function ShootSum({ creator }: { creator: CreatorSummary }): JSX.Element | null {
  const rhythm = useRhythm(creator.id);
  return <PartSum text={shootSum(rhythm.data)} />;
}

/** The filter under a view of Contenu; with `readyOf`, « À copier dans Reveal » carries the count ready to copy. */
function FilterSelector({
  label,
  value,
  options,
  readyOf,
  onChange,
}: {
  label: string;
  value: CreatorSheet;
  options: readonly (readonly [CreatorSheet, string])[];
  readyOf?: CreatorId;
  onChange: (sheet: CreatorSheet) => void;
}): JSX.Element {
  return readyOf === undefined ? (
    <Segment<CreatorSheet>
      label={label}
      value={value}
      options={options.map(([sheet, name]) => ({ value: sheet, label: name }))}
      onChange={onChange}
    />
  ) : (
    <ScriptsFilter label={label} value={value} options={options} creatorId={readyOf} onChange={onChange} />
  );
}

function ScriptsFilter({
  label,
  value,
  options,
  creatorId,
  onChange,
}: {
  label: string;
  value: CreatorSheet;
  options: readonly (readonly [CreatorSheet, string])[];
  creatorId: CreatorId;
  onChange: (sheet: CreatorSheet) => void;
}): JSX.Element {
  const scripts = usePreparedScripts(creatorId);
  const ready = (scripts.data ?? []).filter((one) => one.state === 'ready_to_copy').length;
  return (
    <Segment<CreatorSheet>
      label={label}
      value={value}
      options={options.map(([sheet, name]) => ({
        value: sheet,
        label: sheet === 'copy' && ready > 0 ? `${name} · ${String(ready)}` : name,
      }))}
      onChange={onChange}
    />
  );
}

/** Her switch on her sheet, from her card of the list (`GET /v1/dashboard/creators`): nothing until it is read. */
function CreatorAgentSwitch({
  creator,
  user,
}: {
  creator: CreatorSummary;
  user: Pick<Me, 'role' | 'teamScope' | 'team'>;
}): JSX.Element | null {
  const overview = useCreatorsOverview();
  // Her card says whether a persona is active for her, to every reader; the owner's « Mise en route » too (PRO1-03).
  const setups = useCreatorSetups(user.role === 'owner');
  // No model answers (recette 27/11, A9): her header says it as her card, the pill and Suivi do.
  const aiOutage = useAiOutage();
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  if (card === undefined) return null;
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  return (
    <AgentSwitch
      creatorId={creator.id}
      creatorName={creator.displayName}
      zone={creator.timezone}
      state={{ ...withPersona(card, hasActivePersonaOf(setup)), aiOutage }}
      read={overview.dataUpdatedAt}
      variant="header"
      readOnly={!canSwitch(user)}
      isOwner={user.role === 'owner'}
    />
  );
}
