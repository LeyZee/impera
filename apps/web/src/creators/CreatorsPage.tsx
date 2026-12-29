import type { CreatorId, PreparedScriptView } from '@impera/contracts';
import { Link, useBlocker, useNavigate, useRouteContext, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { AccountTab } from './AccountTab';
import { ArchivedCreators } from './ArchivedCreators';
import { LeaveConfirm } from './LeaveConfirm';
import { NewCreatorForm } from './NewCreatorForm';
import { useCreators } from './api';
import { ArrivalPage } from './arrival/ArrivalPage';
import { ContentTab } from './content/ContentTab';
import { LyahNow } from './lyah/LyahNow';
import { LyahTab } from './lyah/LyahTab';
import { OnlinePage } from './online/OnlinePage';
import { ONLINE_TITLE } from './online/model';
import { ApercuSheet } from './overview/ApercuSheet';
import { CreatorsList } from './overview/CreatorsList';
import { PersonaSection } from './persona/PersonaSection';
import {
  CREATOR_GONE,
  CREATOR_TABS,
  creatorsSearch,
  rememberCreatorTab,
  sheetSearch,
  sheetsFor,
  tabOf,
  type CreatorSheet,
  type CreatorTabName,
} from './search';
import { WeekTab } from './week/WeekTab';
import './sheet.css';

import { isHeld } from '@/agent/state';
import { useAgentState } from '@/agent/useAgentState';
import { TeamAsksCard } from '@/ask-her/agency/TeamAsksCard';
import { FansSheet } from '@/screens/fans/FansSheet';
import { useWaiting } from '@/screens/fans/api';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, SubNav } from '@/shell/layout';
import { creatorSheetTitle } from '@/shell/nav';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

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
  day = null,
  onCreator,
  folderId = null,
  onFolder,
}: {
  tab: CreatorTab;
  /** The creator in the address; none, or one the list does not hold, shows the list. */
  creatorId: CreatorId | null;
  /** The day her Aperçu, or her Semaine, opens on, from the address (`jour`). */
  day?: string | null;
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
  const lyah = useAgentState(current, isOwner);
  /** The sheet a card of the list opens, and the one on screen: the address's, when this member opens it. */
  const shown: CreatorTab = sheets.includes(tab) ? tab : (sheets[0] ?? 'persona');
  const shownTab = tabOf(shown);
  // The tab of her sheet on screen is the one Créatrices opens on next time, on this device (ADR 0149 § 2).
  // A script opened from « Vers Reveal », for « Scripts » to open at once; forgotten on leaving « Scripts ».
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
            <SkeletonCard lines={2} height={136} />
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
          <Empty plate icon={<Icon name="fans" size={20} />} title="Aucune créatrice ne t’est confiée.">
            Demande au propriétaire de t’en confier une.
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
      return (
        <CreatorsList
          creators={creators}
          sheet={shown}
          isOwner={isOwner}
          readsMoney={sheets.includes('overview')}
          waiting={waiting.data}
        />
      );
    if (shown === 'overview' && current !== undefined)
      return <ApercuSheet key={`${current.id} ${day ?? ''}`} creator={current} user={user} day={day} />;
    // One page of her Aperçu, opened from its tile (« ok maquette », 24/12): it takes the sheet's place, never a tab more.
    if (shown === 'arrival' && current !== undefined)
      return <ArrivalPage key={current.id} creatorId={current.id} />;
    if (shown === 'online' && current !== undefined)
      return <OnlinePage key={current.id} creator={current} isOwner={isOwner} />;
    if (shownTab === 'week' && current !== undefined) {
      return (
        <WeekTab
          key={`${current.id} ${day ?? ''}`}
          creator={current}
          shown={shown}
          sheets={sheets}
          isOwner={isOwner}
          day={day}
        />
      );
    }
    if (shown === 'fans' && current !== undefined) {
      // Her fans first (écran des fans, 27/11): who waits, who answers him, and the capsule of the agent.
      return <FansSheet key={current.id} creatorId={current.id} creatorName={current.displayName} />;
    }
    if (shownTab === 'content' && current !== undefined)
      return (
        <ContentTab
          key={current.id}
          creator={current}
          shown={shown}
          sheets={sheets}
          isOwner={isOwner}
          folderId={folderId}
          {...(onFolder === undefined ? {} : { onFolder })}
          scriptId={scriptId}
          opening={opening}
          onOpening={setOpening}
          onDirty={setDirty}
        />
      );
    if (shownTab === 'account' && current !== undefined) {
      return (
        <AccountTab
          key={current.id}
          creator={current}
          isOwner={isOwner}
          alerts={sheets.includes('alerts')}
          rateDirty={unsaved.includes('rate')}
          telegramDirty={unsaved.includes('telegram')}
          onRateDirty={setRateDirty}
          onTelegramDirty={setTelegramDirty}
        />
      );
    }
    return shown === 'hours' && current !== undefined ? (
      // Everything Lyah applies for her, in seven groups (audit des onglets, maquette validée le 10/12).
      <LyahTab
        key={current.id}
        head={<LyahNow creator={current} user={user} state={lyah} />}
        headCalls={lyah?.kind === 'no_scripts'}
        creatorId={current.id}
        creatorName={current.displayName}
        timezone={current.timezone}
        onDirty={setLyahDirty}
        onElsewhere={() => {
          void navigate({ to: '/creatrices', search: creatorsSearch('persona', current.id) });
        }}
      />
    ) : (
      <>
        {selected === null ? null : (
          <TeamAsksCard key={`asks-${selected}`} creatorId={selected} isOwner={isOwner} />
        )}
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
      </>
    );
  };
  // The tabs of her sheet (her fans, then the seven), in the header like every section's sub-tabs (NAV-10); they say where one is. Each
  // opens on the first of its views this member opens.
  const switchShown = sheets.length > 1 && current !== undefined && !showForm && query.isSuccess;
  const tabs = CREATOR_TABS.flatMap((name) => {
    const first = sheets.find((sheet) => tabOf(sheet) === name);
    return first === undefined ? [] : [{ name, first }];
  });
  return (
    <Page>
      {current === undefined ? (
        <PageHeader
          title="Créatrices"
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
      ) : shown === 'arrival' || shown === 'online' ? (
        <PageHeader
          eyebrow={
            <Link
              to="/creatrices"
              search={creatorsSearch('overview', current.id)}
              className="nv-btn nv-btn--plain nv-btn--sm"
            >
              <Icon name="back" />
              {current.displayName}
            </Link>
          }
          title={shown === 'arrival' ? 'L’arrivée d’un fan' : ONLINE_TITLE}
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
          tabs={
            switchShown ? (
              <SubNav
                label="Fiche de la créatrice"
                items={tabs.map(({ name, first }) => ({
                  to: '/creatrices',
                  search: sheetSearch(sheets, first, selected),
                  current: shownTab === name,
                  label: TAB_LABELS[name],
                  // Lyah held back: said on her tab, wherever one is on the sheet.
                  ...(name === 'ai' && isHeld(lyah) ? { warning: lyah.label } : {}),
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
        {body()}
        {/* The archived creators, folded at the foot of the list, the owner's alone (ADR 0071 § 2). */}
        {isOwner && listing && query.isSuccess ? <ArchivedCreators onRestored={onCreator} /> : null}
      </div>
    </Page>
  );
}
