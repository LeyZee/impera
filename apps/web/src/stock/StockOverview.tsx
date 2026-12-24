import type { ContentStock, CreatorId, StockCategory } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { StockCategoryView, type StockOpened } from './StockCategoryView';
import { useStock, type StockDoor } from './api';
import {
  PLATFORM_NAMES,
  STOCK_COLOURS,
  STOCK_ICONS,
  STOCK_NAMES,
  aheadOf,
  droppedByDay,
  figuresOf,
  fillOf,
  headlineOf,
  mediaCountOf,
  paceSet,
  platformsOf,
  ringTone,
  type StockFigures,
} from './model';

import { creatorsSearch } from '@/creators/search';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';
import { Donut, Ring, Spark, useLit } from '@/shell/figures/figures';
import { Failure } from '@/shell/states';

import './stock.css';

/**
 * Her coffre as the agency reads it (ADR 0163, « ok maquette » du 23/12): Créatrices › Contenu › Coffre, for the owner
 * and an active manager. One card answers: what she has ahead, a ring per use, green once enough. Then her Reveal vault
 * (`children`), and what is inside. A ring opens its media; each use's rule is said there.
 */
export function StockSection({
  creatorId,
  creatorName,
  isOwner,
  children,
}: {
  creatorId: CreatorId;
  creatorName: string;
  isOwner: boolean;
  children?: ReactNode;
}): JSX.Element {
  const door: StockDoor = { kind: 'team', creatorId };
  const stock = useStock(door);
  const now = useNow();
  const [opened, setOpened] = useState<StockOpened | null>(null);

  if (stock.data === undefined) {
    if (stock.isError)
      return (
        <Failure
          title={`Le coffre de ${creatorName} ne se charge pas.`}
          onRetry={() => void stock.refetch()}
        />
      );
    return <div className="st-page ps-skeleton ps-skeleton--tall" aria-busy="true" />;
  }
  if (opened !== null)
    return (
      <div className="st-page">
        <StockCategoryView
          door={door}
          stock={stock.data}
          opened={opened}
          audience="team"
          now={now}
          onBack={() => {
            setOpened(null);
          }}
        />
      </div>
    );
  return (
    <Overview
      stock={stock.data}
      creator={{ id: creatorId, name: creatorName }}
      isOwner={isOwner}
      now={now}
      onOpen={setOpened}
    >
      {children}
    </Overview>
  );
}

function Overview({
  stock,
  creator,
  isOwner,
  now,
  onOpen,
  children,
}: {
  stock: ContentStock;
  creator: { readonly id: CreatorId; readonly name: string };
  isOwner: boolean;
  now: Date;
  onOpen: (opened: StockOpened) => void;
  children?: ReactNode;
}): JSX.Element {
  const headline = headlineOf(stock, now, isOwner);
  const figures = figuresOf(stock, now);
  const paced = paceSet(stock);
  const platforms = platformsOf(stock).filter((one) => one.categories.length > 0);
  // While her rhythm asks nothing, a ring at zero says nothing: only what she has is drawn.
  const shown = platforms
    .filter((one) => one.open)
    .flatMap((one) => one.categories)
    .filter((one) => paced || one.stockUnits > 0);
  const closed = platforms.filter((one) => !one.open).map((one) => PLATFORM_NAMES[one.platform]);

  return (
    <div className="st-page nv-swap" aria-label={`Coffre de ${creator.name}`} role="region">
      <section className="nv-plate nv-plate--pad st-ahead" aria-labelledby="st-ahead-title">
        <header className="st-ahead__head">
          <div className="st-ahead__words">
            <h2 id="st-ahead-title" className="nv-h2 st-ahead__title">
              {headline.title}
            </h2>
            <p className="st-muted">{headline.lead}</p>
          </div>
          {!paced && isOwner ? (
            <Link
              to="/creatrices"
              search={creatorsSearch('shoot', creator.id)}
              className="nv-btn nv-btn--soft"
            >
              Régler son rythme
            </Link>
          ) : figures.toValidate === 0 ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              onClick={() => {
                onOpen({ kind: 'to_validate' });
              }}
            >
              {figures.toValidate === 1
                ? 'Relire la description'
                : `Relire les ${String(figures.toValidate)} descriptions`}
            </button>
          )}
        </header>
        {shown.length === 0 ? null : (
          <ul className="st-uses">
            {shown.map((one) => (
              <li key={one.category}>
                <CategoryRing
                  category={one}
                  paced={paced}
                  onOpen={() => {
                    onOpen({ kind: 'category', category: one.category });
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {closed.length === 0 ? null : (
          <p className="st-muted">{closed.join(' et ')} : rien à prévoir tant que ce n’est pas branché.</p>
        )}
      </section>
      {children}
      {stock.media.length === 0 ? null : <Inside stock={stock} figures={figures} now={now} />}
    </div>
  );
}

/** How a category's ring reads: green once enough, ink while it fills, amber when it lacks; quiet when nothing asks. */
const RING_COLOURS: Readonly<Record<'enough' | 'filling' | 'lacking' | 'quiet', string>> = {
  enough: 'var(--nv-success)',
  filling: 'var(--nv-ink)',
  lacking: 'var(--nv-warning)',
  quiet: 'var(--nv-ink-faint)',
};

/** One category: what she has of it against what it takes, its mark and its name; a tap opens its media. */
function CategoryRing({
  category,
  paced,
  onOpen,
}: {
  category: StockCategory;
  /** False while her rhythm asks nothing at all: nothing can be said lacking (recette L02-11). */
  paced: boolean;
  onOpen: () => void;
}): JSX.Element {
  const fill = fillOf(category);
  const sub = aheadOf(category, paced);
  return (
    <button type="button" className="st-use" onClick={onOpen}>
      <Ring
        className="st-use__draw"
        share={fill / 100}
        label={`${String(category.stockUnits)} en stock`}
        colour={RING_COLOURS[ringTone(category, paced)]}
      >
        {category.stockUnits}
      </Ring>
      <span className="st-use__name">
        <Icon name={STOCK_ICONS[category.category]} />
        {STOCK_NAMES[category.category]}
      </span>
      {sub === null ? null : <span className="st-use__sub">{sub}</span>}
    </button>
  );
}

/** What is inside, once something is: a donut by category, and what came in and went out lately. */
function Inside({
  stock,
  figures,
  now,
}: {
  stock: ContentStock;
  figures: StockFigures;
  now: Date;
}): JSX.Element {
  const { lit, setLit, row } = useLit();
  const slices = stock.categories
    .map((one) => ({
      key: one.category,
      label: STOCK_NAMES[one.category],
      colour: STOCK_COLOURS[one.category],
      value: mediaCountOf(stock, one.category).inStock,
    }))
    .filter((one) => one.value > 0);
  const total = figures.inStock;
  const shown = lit === null ? undefined : slices[lit];
  const change = figures.dropped14 - figures.droppedBefore;
  return (
    <section className="nv-plate nv-plate--pad st-inside" aria-labelledby="st-inside-title">
      <h2 id="st-inside-title" className="nv-h3">
        Ce qu’il y a dedans
      </h2>
      {total === 0 ? (
        <p className="st-muted">Plus rien en stock : tout est parti ou programmé.</p>
      ) : (
        <div className="nv-donut-row">
          <Donut label="Médias en stock par catégorie" slices={slices} lit={lit} onLit={setLit}>
            <b className="nv-donut__value nv-num">{shown === undefined ? total : shown.value}</b>
            <span className="nv-donut__sub">
              {shown === undefined ? (total === 1 ? 'média' : 'médias') : shown.label}
            </span>
          </Donut>
          <ul className="nv-breakdown">
            {slices.map((one, index) => (
              <li key={one.key}>
                <button
                  type="button"
                  className={lit === index ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
                  {...row(index)}
                >
                  <span className="nv-key" style={{ '--_c': one.colour }} aria-hidden="true" />
                  <span className="nv-breakdown__label">{one.label}</span>
                  <span className="nv-breakdown__value nv-num">{one.value}</span>
                  <span className="nv-breakdown__share nv-num">
                    {Math.round((one.value / total) * 100)}&nbsp;%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <dl className="st-moves">
        <div>
          <dt>Déposés en 14 jours</dt>
          <dd className="nv-num">
            {figures.dropped14}
            {change === 0 ? null : (
              <span className={`nv-delta ${change > 0 ? 'nv-delta--better' : 'nv-delta--worse'}`}>
                {change > 0 ? '+' : '−'}
                {Math.abs(change)}
              </span>
            )}
          </dd>
          {figures.dropped14 === 0 ? null : (
            <Spark values={droppedByDay(stock, now)} tone={change >= 0 ? 'up' : 'down'} />
          )}
        </div>
        <div>
          <dt>Partis en 7 jours</dt>
          <dd className="nv-num">{figures.out7}</dd>
        </div>
        {figures.failed === 0 ? null : (
          <div>
            <dt>Que Lyah n’a pas su décrire</dt>
            <dd className="nv-num">{figures.failed}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
