import {
  FAN_SOURCE_SPANS,
  type CreatorId,
  type FanChanges,
  type FanSourceSpan,
  type FanSourcesRead,
  type LinkPlacement,
  type TrackingLinkPlacement,
} from '@impera/contracts';
import { useMemo, useState, type JSX, type ReactNode } from 'react';

import { DaysCard } from './DaysCard';
import { Glyph } from './Glyph';
import { SourceView } from './SourceView';
import { VisibilityCard } from './VisibilityCard';
import { useFanSources } from './api';
import {
  DoorDialog,
  FindingDialog,
  HoursDialog,
  MinimumDialog,
  PlaceDialog,
  TableDialog,
  TrustDialog,
} from './dialogs';
import {
  agreementOf,
  findingsOf,
  headsOf,
  hubView,
  isLate,
  laneViews,
  verdictOf,
  type Finding,
  type LaneView,
} from './model';
import {
  agoWords,
  counted,
  frNumber,
  NET_COLOUR,
  plainDay,
  ratioSentence,
  ratioWords,
  wholeEuros,
} from './words';

import { LinksSection } from '@/creators/links/LinksSection';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { useNarrow } from '@/screens/dashboard/agency/useNarrow';
import { deltaText } from '@/screens/dashboard/agency/view';
import { CountUp } from '@/screens/dashboard/parts';
import { FirstThing, type Thing } from '@/shell/FirstThing';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { River, type RiverHead } from '@/shell/figures/river/River';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

import './sources.css';

const SPANS = FAN_SOURCE_SPANS.map((days) => ({ id: String(days), label: `${String(days)}\u00a0jours` }));
const spanOf = (id: string): FanSourceSpan => FAN_SOURCE_SPANS.find((days) => String(days) === id) ?? 30;

type Window =
  | { readonly kind: 'hours' | 'minimum' | 'place' | 'trust' | 'table' }
  | { readonly kind: 'door'; readonly place: LinkPlacement }
  | { readonly kind: 'finding'; readonly finding: Exclude<Finding, { kind: 'unplaced' }> };

/** « +8 % »: green when it rises; a fall is a fact, in ink, never an alarm. */
const delta = (change: FanChanges[keyof FanChanges]): ReactNode =>
  change === null ? null : <em data-up={change > 0 ? '' : undefined}>{deltaText(change)}</em>;

/** Whole at every step of the count: a number of fans never shows decimals on its way (recette 24/12). */
const wholeNumber = (value: number): string => frNumber(Math.round(value));

function headsView(
  read: FanSourcesRead,
  heads: ReturnType<typeof headsOf>,
): readonly [RiverHead, RiverHead, RiverHead, RiverHead] {
  const figure = (value: number | null, format: (value: number) => string): ReactNode =>
    value === null ? '–' : <CountUp value={value} format={format} />;
  const { changes, unlinkedFans } = read;
  return [
    {
      label: 'Visitent ses pages',
      value: figure(heads.visits, wholeNumber),
      note:
        heads.visits === null ? (
          'pas encore lues'
        ) : heads.visitsSince !== null ? (
          `depuis le ${plainDay(heads.visitsSince)}`
        ) : changes.visits === null ? null : (
          <>
            {delta(changes.visits)} sur les {String(read.span.days)} jours d’avant
          </>
        ),
    },
    { label: 'Arrivent sur Reveal', value: figure(heads.arrived, wholeNumber), note: delta(changes.arrived) },
    {
      label: 'Deviennent fans',
      value: figure(heads.fans, wholeNumber),
      note:
        unlinkedFans !== null && unlinkedFans > 0
          ? `dont ${frNumber(unlinkedFans)} sans lien`
          : delta(changes.fans),
    },
    {
      label: 'Net de ses liens',
      value: figure(heads.net, wholeEuros),
      note: heads.net === null && heads.arrived !== null ? 'pas encore tout lu' : delta(changes.net),
    },
  ];
}

/** « 1 sur 9 clique », « 1 visiteur sur 9 clique ». */
function clicking({ clicks, visits }: LaneView, who?: string): string {
  const words = ratioSentence(clicks ?? 0, visits ?? 0, 'clique', 'cliquent') ?? '';
  return who === undefined
    ? words
    : words.replace(/^(\d+) sur /, (_, part: string) => `${counted(Number(part), who)} sur `);
}

/** What a finding says, and its gesture. */
function wordsOf(finding: Finding): Pick<Thing, 'key' | 'title' | 'detail' | 'gesture'> {
  switch (finding.kind) {
    case 'lost':
      return {
        key: `lost-${finding.redirect.id}`,
        title: `Le lien « ${finding.redirect.name} » ne mène à aucun lien de suivi`,
        detail: `${counted(finding.clicks, 'clic parti', 'clics partis')} sans laisser de trace.`,
        gesture: 'Quoi mettre',
      };
    case 'unplaced':
      return {
        key: `unplaced-${finding.link.platformLinkId}`,
        title: `Où est posé le lien « ${finding.link.name} » ?`,
        detail: `Ses ${counted(finding.link.fans, 'fan')} ne comptent pour aucun réseau.`,
        gesture: 'Le placer',
      };
    case 'weak':
      return {
        key: `weak-${finding.lane.key}`,
        title: `${finding.lane.name} : ${clicking(finding.lane, 'visiteur')}`,
        detail: `Les autres repartent de la page. Pour comparer, ${finding.best.said} : ${ratioWords(finding.best.clicks ?? 0, finding.best.visits ?? 0) ?? ''}.`,
        gesture: 'Que faire',
      };
    case 'unused':
      return {
        key: `unused-${finding.redirect.id}`,
        title: `Personne ne passe par le lien « ${finding.redirect.name} »`,
        detail: 'S’il devait servir, c’est sans doute une autre adresse qui est en place.',
        gesture: 'Voir son adresse',
      };
  }
}

/**
 * Diffusion › Sources (« OK maquette Sources », Charles 24/12, ADR 0206): the answer, then the whole way from a page to
 * the money in one drawing, one thing to settle, day by day, her visibility and boosts, and her links folded at the
 * foot. The owner's alone.
 */
export function SourcesView({
  creatorId,
  creatorName,
  source,
  onSource,
  now = new Date(),
}: {
  creatorId: CreatorId;
  creatorName: string;
  /** The source opened, kept in the address. */
  source: TrackingLinkPlacement | null;
  onSource: (source: TrackingLinkPlacement | null) => void;
  now?: Date;
}): JSX.Element {
  const [days, setDays] = useState<FanSourceSpan>(30);
  const [open, setOpen] = useState<Window | null>(null);
  const narrow = useNarrow();
  const query = useFanSources(creatorId, days);
  const read = query.data;
  const lanes = useMemo(() => (read === undefined ? [] : laneViews(read)), [read]);
  const links = <LinksSection creatorId={creatorId} creatorName={creatorName} canEdit />;
  const close = (): void => {
    setOpen(null);
  };

  if (read === undefined)
    return query.isError ? (
      <>
        <Failure onRetry={() => void query.refetch()} />
        {links}
      </>
    ) : (
      <Skeleton>
        <SkeletonCard height={560} />
        <SkeletonCard height={320} />
      </Skeleton>
    );

  if (read.links.length === 0 && read.redirects.length === 0) return links;

  const period = (
    <ViewChoice
      label="Période"
      options={SPANS}
      value={String(days)}
      onChange={(id) => {
        setDays(spanOf(id));
      }}
    />
  );
  const windows =
    open === null ? null : open.kind === 'finding' ? (
      <FindingDialog creatorId={creatorId} finding={open.finding} read={read} onClose={close} />
    ) : open.kind === 'door' ? (
      <DoorDialog creatorId={creatorId} read={read} place={open.place} onClose={close} />
    ) : open.kind === 'hours' ? (
      <HoursDialog creatorId={creatorId} read={read} onClose={close} />
    ) : open.kind === 'minimum' ? (
      <MinimumDialog creatorId={creatorId} read={read} onClose={close} />
    ) : open.kind === 'place' ? (
      <PlaceDialog
        creatorId={creatorId}
        links={read.links.filter((link) => link.placement === null)}
        onClose={close}
      />
    ) : open.kind === 'trust' ? (
      <TrustDialog read={read} now={now} onClose={close} />
    ) : (
      <TableDialog lanes={lanes} heads={headsOf(read, lanes)} onClose={close} />
    );

  if (source !== null)
    return (
      <>
        <SourceView
          creatorId={creatorId}
          read={read}
          source={source}
          period={period}
          onHours={() => {
            setOpen({ kind: 'hours' });
          }}
          onDoor={(place) => {
            setOpen({ kind: 'door', place });
          }}
          onBack={() => {
            onSource(null);
          }}
        />
        {windows}
      </>
    );

  const verdict = verdictOf(read);
  const heads = headsOf(read, lanes);
  const hub = hubView(lanes);
  const findings = findingsOf(read, lanes);
  const agreement = agreementOf(read);
  const late = isLate(read.readAt, now);
  const leaks = new Map(
    findings.flatMap((finding) =>
      finding.kind === 'weak' ? [[finding.lane.key, clicking(finding.lane)] as const] : [],
    ),
  );
  const ask = verdict.ask;
  const lost = findings.filter(({ kind }) => kind === 'lost').length;

  return (
    <>
      <section className="nv-plate nv-plate--pad src-hero" aria-labelledby="src-verdict">
        <div className="src-answer">
          <div>
            <p className="src-answer__label">{verdict.label}</p>
            <p className="src-answer__title" id="src-verdict">
              {verdict.title}
            </p>
            {late && read.readAt !== null ? (
              <p className="src-late">
                <Icon name="warning" />
                Reveal ne répond pas, chiffres lus {agoWords(read.readAt, now)}
              </p>
            ) : null}
            <p className="src-answer__text">
              {verdict.strong === null ? null : <b className="nv-num">{verdict.strong}</b>} {verdict.text}{' '}
              {ask !== null && verdict.quiet ? (
                <button
                  type="button"
                  className="src-quiet"
                  onClick={() => {
                    setOpen({ kind: ask });
                  }}
                >
                  {verdict.gesture}
                </button>
              ) : null}
            </p>
            {ask !== null && !verdict.quiet ? (
              <button
                type="button"
                className="nv-btn nv-btn--neon src-answer__act"
                onClick={() => {
                  setOpen({ kind: ask });
                }}
              >
                {verdict.gesture}
              </button>
            ) : null}
          </div>
          {period}
        </div>
        {lanes.length === 0 ? (
          <Empty title="Ses liens ne sont pas encore lus. Le parcours apparaît ici dans l’heure." />
        ) : (
          <River
            key={creatorId}
            narrow={narrow}
            label="Le parcours, de ses pages jusqu’à l’argent. Le même en tableau sous le dessin."
            heads={headsView(read, heads)}
            hub={
              hub === null
                ? null
                : {
                    glyph: <Glyph net="telegram" />,
                    label: 'Telegram',
                    note: hub.note,
                    colour: NET_COLOUR.telegram,
                  }
            }
            lanes={lanes.map((lane) => {
              const { source: its } = lane;
              return {
                ...lane,
                from: lane.from === null ? null : { ...lane.from, glyph: <Glyph net={lane.net} /> },
                leak: leaks.get(lane.key),
                onOpen:
                  its === null
                    ? null
                    : () => {
                        onSource(its);
                      },
              };
            })}
          />
        )}
        <footer className="src-foot">
          <button
            type="button"
            className="src-trust"
            onClick={() => {
              setOpen({ kind: 'trust' });
            }}
          >
            {agreement === null || late ? (
              <span>D’où viennent ces chiffres</span>
            ) : (
              <>
                <i data-ok={agreement.agrees ? '' : undefined}>
                  <Icon name={agreement.agrees ? 'done' : 'warning'} />
                </i>
                <span className="nv-num">
                  Ses pages et Reveal se recoupent à {String(agreement.percent)}&nbsp;%
                  {read.readAt === null ? '' : `, lus ${agoWords(read.readAt, now)}`}
                </span>
              </>
            )}
            <Icon name="next" />
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain"
            onClick={() => {
              setOpen({ kind: 'table' });
            }}
          >
            Voir en tableau
          </button>
        </footer>
      </section>

      {findings.length === 0 ? null : (
        <FirstThing
          title="À régler d’abord"
          empty=""
          quiet={(ask !== null && !verdict.quiet) || findings[0]?.kind === 'unused'}
          things={findings.map((finding): Thing => ({
            ...wordsOf(finding),
            urgent: false,
            wrap: (className, children) => (
              <button
                type="button"
                className={className}
                onClick={() => {
                  setOpen(finding.kind === 'unplaced' ? { kind: 'place' } : { kind: 'finding', finding });
                }}
              >
                {children}
              </button>
            ),
          }))}
        />
      )}

      <DaysCard creatorId={creatorId} read={read} narrow={narrow} />

      <VisibilityCard creatorId={creatorId} read={read} />

      <section className="nv-plate nv-plate--pad src-reels" aria-labelledby="src-reels">
        <h2 className="nv-h3" id="src-reels">
          Ce qui a attiré du monde
        </h2>
        <p className="src-note">
          Instagram n’est pas encore branché. Une fois fait, tu verras ici quel Reel remplit ses pages.
        </p>
      </section>

      <section className="nv-plate nv-plate--pad src-links">
        <Fold
          title="Ses liens"
          sum={`${counted(read.redirects.length, 'lien')}${lost === 0 ? '' : `, ${String(lost)} à corriger`}`}
        >
          {links}
        </Fold>
      </section>
      {windows}
    </>
  );
}
