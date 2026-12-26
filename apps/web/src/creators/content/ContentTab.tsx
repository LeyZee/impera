import type { CreatorId, CreatorSummary, PreparedScriptId, PreparedScriptView } from '@impera/contracts';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, type JSX } from 'react';

import { CustomOrdersSection } from '../custom-orders/CustomOrdersSection';
import { CustomPricesSection } from '../custom-prices/CustomPricesSection';
import { useCustomPrices } from '../custom-prices/api';
import { DropsSection } from '../drops/DropsSection';
import { Segment } from '../persona/fields';
import { ScriptsSection } from '../scripts/ScriptsSection';
import { useCreatorContent } from '../scripts/api';
import { sentScripts } from '../scripts/model';
import { PreparedScriptsView } from '../scripts/prepared/PreparedScriptsView';
import { TowardsRevealView } from '../scripts/prepared/TowardsRevealView';
import { usePreparedScripts } from '../scripts/prepared/api';
import { ScriptResults } from '../scripts/results/ScriptResults';
import { useScriptResults } from '../scripts/results/api';
import { resultsState } from '../scripts/results/model';
import { creatorsSearch, scriptSearch, type CreatorSheet } from '../search';
import { VaultPage } from '../vault/VaultPage';
import { useVault, useVaultChoices } from '../vault/api';
import { choiceIndex, importedFolders, railFolders } from '../vault/choice';
import { syncedLine } from '../vault/model';
import { WishesView } from '../wishes/WishesView';
import { useFanWishes } from '../wishes/api';

import { BackTo, Door, Part } from './Part';
import { pricesState, towardsRevealState, vaultText, wishesState } from './states';

import { useNow } from '@/scheduling/useNow';
import { StructuresView } from '@/scripts/StructuresPage';
import { useStructures } from '@/scripts/api';
import { StockSection } from '@/stock/StockOverview';

/** The four views of Contenu, on one level: what she dropped, what she has ahead, her scripts, her orders. */
const VIEWS = [
  ['content', 'Déposés'],
  ['stock', 'Coffre'],
  ['scripts', 'Scripts'],
  ['custom', 'Commandes'],
] as const satisfies readonly (readonly [CreatorSheet, string])[];

/** The pages reached from a view, by a door: each leads back to it. */
const INSIDE: Partial<Readonly<Record<CreatorSheet, readonly [CreatorSheet, string]>>> = {
  vault: ['stock', 'Coffre'],
  copy: ['scripts', 'Scripts'],
  results: ['scripts', 'Scripts'],
  structures: ['scripts', 'Scripts'],
};

/**
 * Contenu, a tab of her sheet (« ok maquette », 23/12): four views on one level, never a filter under them. What was a
 * filter is a door in its view (her Reveal vault, her scripts « Vers Reveal », the agency's structures) or a part folded at
 * its foot (her prices, what her fans ask for), each saying its answer without opening it. The addresses are unchanged.
 */
export function ContentTab({
  creator,
  shown,
  sheets,
  isOwner,
  folderId,
  onFolder,
  scriptId,
  opening,
  onOpening,
  onDirty,
}: {
  creator: CreatorSummary;
  /** The sheet of the address: a view, or a page inside one. */
  shown: CreatorSheet;
  /** The sheets this member opens. */
  sheets: readonly CreatorSheet[];
  isOwner: boolean;
  folderId: string | null;
  onFolder?: (id: string | null) => void;
  scriptId: PreparedScriptId | null;
  /** A script opened from « Vers Reveal », for « Scripts » to show at once. */
  opening: PreparedScriptView | null;
  onOpening: (script: PreparedScriptView | null) => void;
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const navigate = useNavigate();
  const { id, displayName: name, timezone } = creator;
  const inside = INSIDE[shown];
  const view = shown === 'wishes' ? 'custom' : shown;
  const views = VIEWS.filter(([sheet]) => sheets.includes(sheet));

  const body = (): JSX.Element => {
    switch (shown) {
      case 'stock':
        return (
          <StockSection creatorId={id} creatorName={name} isOwner={isOwner}>
            {sheets.includes('vault') ? <VaultDoor creatorId={id} /> : null}
          </StockSection>
        );
      case 'vault':
        return (
          <section className="ps-page" aria-label={`Coffre de ${name}`}>
            <VaultPage
              creatorId={id}
              creatorName={name}
              isOwner={isOwner}
              folderId={folderId}
              {...(onFolder === undefined ? {} : { onFolder })}
            />
          </section>
        );
      case 'scripts':
        return (
          <>
            <PreparedScriptsView
              key={opening?.id ?? ''}
              creatorId={id}
              creatorName={name}
              opening={opening}
              scriptId={scriptId}
              onScript={(script) => {
                // Pushed: the browser's step back returns to the list, a reload reopens the script (PRO1-06).
                void navigate({ to: '/creatrices', search: scriptSearch(id, script) });
              }}
              onCopy={() => {
                onOpening(null);
                void navigate({ to: '/creatrices', search: creatorsSearch('copy', id) });
              }}
            />
            {/* The editor is alone on the page: its doors are the list's. */}
            {scriptId !== null || opening !== null ? null : (
              <ScriptDoors creatorId={id} structures={sheets.includes('structures')} />
            )}
          </>
        );
      case 'copy':
        // Her scripts on their way to Reveal, then those she sent; a script opened here shows in « Scripts ».
        return (
          <TowardsRevealView
            creatorId={id}
            creatorName={name}
            isOwner={isOwner}
            sent={<ScriptsSection creatorId={id} creatorName={name} timezone={timezone} />}
            onOpen={(script) => {
              onOpening(script);
              void navigate({ to: '/creatrices', search: scriptSearch(id, script.id) });
            }}
          />
        );
      case 'results':
        return <ScriptResults creatorId={id} creatorName={name} />;
      case 'structures':
        return <StructuresView />;
      case 'custom':
      case 'wishes':
        return (
          <>
            <CustomOrdersSection creatorId={id} creatorName={name} timezone={timezone} canAnswer={isOwner} />
            {isOwner ? <PricesPart creatorId={id} creatorName={name} onDirty={onDirty} /> : null}
            {sheets.includes('wishes') ? (
              <WishesPart creatorId={id} creatorName={name} isOwner={isOwner} open={shown === 'wishes'} />
            ) : null}
          </>
        );
      case 'access':
      case 'agenda':
      case 'alerts':
      case 'content':
      case 'fans':
      case 'hours':
      case 'ideas':
      case 'overview':
      case 'arrival':
      case 'online':
      case 'persona':
      case 'profile':
      case 'rate':
      case 'requests':
      case 'shoot':
      case 'telegram':
        return <DropsSection creatorId={id} creatorName={name} timezone={timezone} />;
    }
  };

  return (
    <div className="cr-stack" key={id}>
      {inside !== undefined ? (
        <BackTo label={inside[1]} search={creatorsSearch(inside[0], id)} />
      ) : views.length > 1 ? (
        <div className="cr-views">
          <Segment<CreatorSheet>
            label="Vue de son contenu"
            value={view}
            options={views.map(([sheet, label]) => ({ value: sheet, label }))}
            onChange={(sheet) => void navigate({ to: '/creatrices', search: creatorsSearch(sheet, id) })}
          />
        </div>
      ) : null}
      {body()}
    </div>
  );
}

/** Her Reveal vault from her coffre: how many folders Impera follows, and when it read them. */
function VaultDoor({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const vault = useVault(creatorId, false);
  const choices = useVaultChoices(creatorId, false);
  const now = useNow();
  const followed = useMemo(() => {
    if (vault.data === undefined || choices.data === undefined) return null;
    return importedFolders(railFolders(vault.data), choiceIndex(choices.data));
  }, [vault.data, choices.data]);
  const read = vault.data === undefined ? '' : syncedLine(vault.data.syncedAt, now).toLowerCase();
  return (
    <Door
      title="Son coffre Reveal"
      state={
        followed === null
          ? null
          : {
              text: followed.length === 0 ? vaultText(followed) : `${vaultText(followed)}, ${read}`,
              warn: followed.length === 0,
            }
      }
      search={creatorsSearch('vault', creatorId)}
    />
  );
}

/** Under her scripts: those on their way to Reveal, and the agency's structures, the owner's. */
function ScriptDoors({ creatorId, structures }: { creatorId: CreatorId; structures: boolean }): JSX.Element {
  const scripts = usePreparedScripts(creatorId);
  const now = useNow();
  const content = useCreatorContent(creatorId);
  const library = useStructures();
  const results = useScriptResults(creatorId, 30);
  const sent =
    content.data === undefined
      ? 0
      : sentScripts(content.data, library.data ?? []).filter(
          (row) => row.exportedAt === null && row.blocker === null,
        ).length;
  const models = library.data?.length;
  return (
    <>
      <Door
        title="Vers Reveal"
        state={scripts.data === undefined ? null : towardsRevealState(scripts.data, sent, now)}
        search={creatorsSearch('copy', creatorId)}
      />
      <Door
        title="Ce que rapportent ses scripts"
        state={results.data === undefined ? null : resultsState(results.data)}
        search={creatorsSearch('results', creatorId)}
      />
      {structures ? (
        <Door
          title="Structures de l’agence"
          state={
            models === undefined
              ? null
              : {
                  text: models === 0 ? 'Aucune' : models === 1 ? '1 modèle' : `${String(models)} modèles`,
                  warn: false,
                }
          }
          search={creatorsSearch('structures', creatorId)}
        />
      ) : null}
    </>
  );
}

function PricesPart({
  creatorId,
  creatorName,
  onDirty,
}: {
  creatorId: CreatorId;
  creatorName: string;
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const prices = useCustomPrices(creatorId);
  return (
    <Part
      title="Ses prix et ses délais"
      state={prices.data === undefined ? null : pricesState(prices.data.grid)}
    >
      <CustomPricesSection creatorId={creatorId} creatorName={creatorName} onDirty={onDirty} />
    </Part>
  );
}

function WishesPart({
  creatorId,
  creatorName,
  isOwner,
  open,
}: {
  creatorId: CreatorId;
  creatorName: string;
  isOwner: boolean;
  open: boolean;
}): JSX.Element {
  const wishes = useFanWishes(creatorId);
  return (
    <Part
      title="Ce que ses fans demandent"
      state={wishes.data === undefined ? null : wishesState(wishes.data)}
      open={open}
    >
      <WishesView creatorId={creatorId} creatorName={creatorName} isOwner={isOwner} />
    </Part>
  );
}
