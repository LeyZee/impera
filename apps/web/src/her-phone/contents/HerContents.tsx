import type {
  ContentDrop,
  ContentDropId,
  ContentStock,
  CustomOrderId,
  DropCategory,
  RedoneDrop,
  StockMedium,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type JSX } from 'react';

import { KindMark } from '../KindMark';
import { PHONE_NAMES } from '../names';
import { HerBackHead, Row, Rows } from '../parts';
import { openDrop } from '../store';

import { dayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { CategoryIcon } from '@/screens/content/CategoryIcon';
import { DropCard } from '@/screens/content/ContentPage';
import { useContent, useScriptDrop } from '@/screens/content/api';
import { rereadDrops } from '@/screens/content/land';
import {
  contentsOf,
  dropName,
  droppedOn,
  isInterrupted,
  onTheirWay,
  outLine,
  published,
  stateTone,
  stateWord,
  toReplaceOf,
  toRedo,
  toShoot,
} from '@/screens/content/model';
import { progressOf, scriptCards } from '@/screens/content/script-model';
import { useLiveSends } from '@/screens/content/sends';
import { HerReleases, useReleasedDrops } from '@/screens/releases/HerReleases';
import { HerReview } from '@/screens/releases/ReviewSection';
import { useHerReleaseReview } from '@/screens/releases/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { NeonRing } from '@/shell/figures/neon/Neon';
import { Page } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import { StockViewer } from '@/stock/StockViewer';
import { stockThumbnailUrl, useStock, type StockDoor } from '@/stock/api';
import { durationLabel, fillOf, herRings, ringEnd, ringSub, ringValue } from '@/stock/model';

const DOOR: StockDoor = { kind: 'self' };
const TABS = [
  ['way', 'En route'],
  ['out', 'Publié'],
  ['stock', 'Coffre'],
] as const;
export type ContentsTab = (typeof TABS)[number][0];

/** How many media the coffre's grid shows before « Voir la suite ». */
const PAGE = 60;

/**
 * Mes contenus, on her phone (maquette du 24/12): what she has ahead on top, then what is on its way, what went out and
 * her coffre. What is asked of her is not repeated here: it is in Aujourd'hui and under « + ».
 */
export function HerContents({
  asked = null,
  tile = null,
  orderId = null,
  onAsked,
  first = 'way',
}: {
  /** A request to open, from a link (`?demande=`). */
  asked?: string | null;
  /** A kind of content to drop, from a link (`?depot=`). */
  tile?: DropCategory | null;
  /** A fan's paid order to answer, from a link (`?commande=`). */
  orderId?: CustomOrderId | null;
  /** The sheet is open on it: the address forgets it, so that « retour » does not open it again. */
  onAsked?: () => void;
  first?: ContentsTab;
}): JSX.Element {
  const [tab, setTab] = useState<ContentsTab>(first);
  const content = useContent();
  const stock = useStock(DOOR);
  const requests = content.data?.requests;
  useEffect(() => {
    if (orderId !== null) openDrop({ kind: 'order', order: orderId });
    else if (tile !== null) openDrop({ kind: 'drop', category: tile, request: null });
    else if (asked === null || requests === undefined) return;
    else {
      const request = requests.find((one) => one.id === asked);
      openDrop(request === undefined ? { kind: 'list' } : { kind: 'brief', request: request.id });
    }
    onAsked?.();
  }, [asked, tile, orderId, requests, onAsked]);
  const index = TABS.findIndex(([key]) => key === tab);
  return (
    <Page className="hp-page">
      <HerBackHead title="Mes contenus" to="/moi" />
      {stock.data === undefined ? null : <Ahead stock={stock.data} />}
      <div
        className="nv-seg nv-glass nv-glass--thin hp-tabs"
        role="group"
        aria-label="Mes contenus"
        style={{ '--nv-seg-count': TABS.length, '--nv-seg-index': index }}
      >
        <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="nv-seg__opt"
            aria-pressed={key === tab}
            onClick={() => {
              setTab(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'stock' ? (
        stock.data === undefined ? (
          <Waiting failed={stock.isError} onRetry={() => void stock.refetch()} />
        ) : (
          <Coffre media={stock.data.media} />
        )
      ) : content.data === undefined ? (
        <Waiting failed={content.isError} onRetry={() => void content.refetch()} />
      ) : tab === 'way' ? (
        <OnTheWay
          drops={content.data.drops}
          redone={toRedo(content.data.redone, content.data.drops)}
          begun={toShoot(content.data.requests, content.data.drops).flatMap((one) =>
            one.kind === 'script' ? [one.drop] : [],
          )}
        />
      ) : (
        <>
          <HerReview />
          <Out drops={published(content.data.drops)} />
        </>
      )}
    </Page>
  );
}

function Waiting({ failed, onRetry }: { failed: boolean; onRetry: () => void }): JSX.Element {
  return failed ? (
    <Failure onRetry={onRetry} />
  ) : (
    <Skeleton>
      <SkeletonCard lines={3} />
    </Skeleton>
  );
}

/** What she has ahead: a ring a kind, each opening its media. */
function Ahead({ stock }: { stock: ContentStock }): JSX.Element | null {
  const rings = herRings(stock);
  if (rings.length === 0) return null;
  return (
    <ul className="hp-rings" aria-label="Ce que tu as d’avance">
      {rings.map((one) => (
        <li key={one.category}>
          <Link to="/contenu/coffre" search={{ categorie: one.category }}>
            <NeonRing className="hp-rings__draw" share={fillOf(one) / 100} label={ringSub(one)} glow="full">
              {ringValue(one)}
            </NeonRing>
            <span className="hp-rings__name">
              <CategoryIcon category={one.category} size="bare" />
              {PHONE_NAMES[one.category]}
            </span>
            <span className="hp-rings__sub nv-num">{ringEnd(one)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const asksHer = (drop: ContentDrop, sends: ReturnType<typeof useLiveSends>): boolean =>
  stateTone(drop) === 'warn' ||
  toReplaceOf(drop).length > 0 ||
  drop.files.some((file) => file.state === 'awaiting' || isInterrupted(file, sends.get(file.id)));

function OnTheWay({
  drops,
  redone,
  begun,
}: {
  drops: readonly ContentDrop[];
  redone: readonly RedoneDrop[];
  begun: readonly ContentDrop[];
}): JSX.Element {
  const client = useQueryClient();
  const released = useReleasedDrops();
  const sends = useLiveSends();
  const now = useNow();
  const zone = readerZone();
  const today = dayOf(now, zone);
  const [open, setOpen] = useState<ContentDropId | null>(null);
  const moving = onTheirWay(drops).filter((drop) => !released.has(drop.id));
  // One that waits on her or is still going up says everything; the others are a line, opened for their detail.
  const waiting = moving.filter((drop) => asksHer(drop, sends));
  const calm = moving.filter((drop) => !waiting.includes(drop));
  const opened = calm.find((drop) => drop.id === open);
  const card = (drop: ContentDrop): JSX.Element => (
    <DropCard
      key={drop.id}
      drop={drop}
      sends={sends}
      landed={false}
      when={droppedOn(drop.createdAt, today, zone)}
      onSettled={() => {
        rereadDrops(client);
      }}
    />
  );
  if (redone.length + begun.length + moving.length + released.size === 0)
    return (
      <Empty plate title="Rien en route pour l’instant.">
        Ce que tu envoies avec le bouton + se suit ici.
      </Empty>
    );
  return (
    <>
      {redone.length + begun.length === 0 ? null : (
        <Rows label="À finir">
          {redone.map((one) => (
            <Row
              key={one.dropId}
              mark={<KindMark category={one.category} />}
              title={PHONE_NAMES[one.category]}
              detail={`À refaire : ${one.redo.sentence}`}
              warn
              beside={
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  onClick={() => {
                    openDrop({ kind: 'drop', category: one.category, request: null });
                  }}
                >
                  Refaire
                </button>
              }
            />
          ))}
          {begun.map((drop) => (
            <Begun key={drop.id} drop={drop} />
          ))}
        </Rows>
      )}
      <HerReleases />
      {waiting.length === 0 ? null : <ul className="hp-list">{waiting.map(card)}</ul>}
      {calm.length === 0 ? null : (
        <Rows label="En route">
          {calm.map((drop) => (
            <Row
              key={drop.id}
              mark={<KindMark category={drop.category} />}
              title={dropName(drop, PHONE_NAMES)}
              detail={`${droppedOn(drop.createdAt, today, zone)} · ${contentsOf(drop.files)}`}
              end={stateWord(drop)}
              onOpen={() => {
                setOpen(drop.id);
              }}
            />
          ))}
        </Rows>
      )}
      {opened === undefined ? null : (
        <Dialog
          title={dropName(opened, PHONE_NAMES)}
          onClose={() => {
            setOpen(null);
          }}
        >
          <ul className="hp-list">{card(opened)}</ul>
        </Dialog>
      )}
    </>
  );
}

/** A script she began: how far she is, and back into it. */
function Begun({ drop }: { drop: ContentDrop }): JSX.Element {
  const script = useScriptDrop(drop.id).data;
  const sends = useLiveSends();
  const cards = useMemo(() => (script === undefined ? [] : scriptCards(script.segments)), [script]);
  const progress = script === undefined ? null : progressOf(cards, script.drop.files, sends);
  return (
    <Row
      mark={<KindMark category="script" />}
      title={script?.name ?? PHONE_NAMES.script}
      detail={
        progress === null
          ? 'Commencé'
          : `${String(progress.filled)} ${progress.filled > 1 ? 'médias' : 'média'} sur ${String(progress.required)}`
      }
      link={{ to: '/contenu/script/$dropId', params: { dropId: drop.id } }}
    />
  );
}

function Out({ drops }: { drops: readonly ContentDrop[] }): JSX.Element | null {
  const zone = readerZone();
  const today = dayOf(useNow(), zone);
  const review = useHerReleaseReview();
  if (drops.length === 0) {
    // Her release's review stands above: something did go out.
    const said = review.isPending || (review.data ?? null) !== null;
    return said ? null : <Empty plate title="Rien de publié pour l’instant." />;
  }
  return (
    <Rows label="Publié">
      {drops.map((drop) => (
        <Row
          key={drop.id}
          mark={<KindMark category={drop.category} />}
          title={dropName(drop, PHONE_NAMES)}
          detail={outLine(drop, today, zone)}
        />
      ))}
    </Rows>
  );
}

/** Everything she has not sent out yet, the last dropped first, three a row. */
function Coffre({ media }: { media: readonly StockMedium[] }): JSX.Element {
  const [shown, setShown] = useState(PAGE);
  const [viewing, setViewing] = useState<number | null>(null);
  const kept = useMemo(
    () =>
      media
        .filter((one) => one.standing !== 'out')
        .toSorted((a, b) => Date.parse(b.droppedAt) - Date.parse(a.droppedAt)),
    [media],
  );
  if (kept.length === 0)
    return (
      <Empty plate title="Ton coffre est vide pour l’instant.">
        Ce que tu envoies avec le bouton + arrive ici.
      </Empty>
    );
  return (
    <>
      <ul className="hp-grid">
        {kept.slice(0, shown).map((medium, index) => (
          <Shot
            key={medium.fileId}
            medium={medium}
            onOpen={() => {
              setViewing(index);
            }}
          />
        ))}
      </ul>
      {kept.length <= shown ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          onClick={() => {
            setShown(shown + PAGE);
          }}
        >
          Voir la suite
        </button>
      )}
      {viewing === null ? null : (
        <StockViewer
          door={DOOR}
          media={kept}
          index={viewing}
          audience="her"
          onIndex={setViewing}
          onClose={() => {
            setViewing(null);
          }}
        />
      )}
    </>
  );
}

const KINDS = { image: 'Photo', video: 'Vidéo', audio: 'Vocal' } as const;

/** One of her media, its picture alone: where it stands and what is written of it wait in the viewer. */
function Shot({ medium, onOpen }: { medium: StockMedium; onOpen: () => void }): JSX.Element {
  const [broken, setBroken] = useState(false);
  const length = durationLabel(medium.durationMs);
  return (
    <li>
      <button
        type="button"
        className="hp-shot"
        aria-label={`${KINDS[medium.kind]}, ${PHONE_NAMES[medium.category]} : ouvrir en grand`}
        onClick={onOpen}
      >
        {broken || medium.kind === 'audio' ? (
          <Icon name={medium.kind === 'audio' ? 'voice' : medium.kind === 'video' ? 'video' : 'photo'} />
        ) : (
          <img
            src={stockThumbnailUrl(DOOR, medium.dropId, medium.fileId)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => {
              setBroken(true);
            }}
          />
        )}
        {length === null ? null : <span className="nv-num">{length}</span>}
      </button>
    </li>
  );
}
