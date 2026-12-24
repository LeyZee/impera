import type { ContentStock, DropCategory, HerDay, StockCategory } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { StockCategoryView, type StockOpened } from './StockCategoryView';
import { useStock, type StockDoor } from './api';
import { HER_CATEGORIES, STOCK_NAMES, fillOf, herFocusOf, ringSub, unitsOf } from './model';

import { useNow } from '@/scheduling/useNow';
import { useCreatorDay } from '@/screens/agenda/day-api';
import { CategoryIcon } from '@/screens/content/CategoryIcon';
import { ContentNav } from '@/screens/content/ContentNav';
import { useContent } from '@/screens/content/api';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';
import { Ring } from '@/shell/figures/figures';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure } from '@/shell/states';

import './stock.css';

const DOOR: StockDoor = { kind: 'self' };
/**
 * Mon coffre, the creator's (ADR 0163 § 5), made for her phone: the one thing to drop in large (her video of the day,
 * else the week's advance), then a ring for each kind she has or is asked for (7 days fill it), two bonuses at most in
 * a sentence under them. Never red nor amber: a short stock is said, not blamed. A ring opens her media of that category, each with what the AI understood, « C'est bien ça » and « Corriger ».
 */
export function MyStockPage({
  onDrop,
  opened,
  onOpen,
}: {
  onDrop: (category: DropCategory) => void;
  /** The view open, from the address (`?categorie=`): a reload or « retour » keeps it (recette L04-17). */
  opened: StockOpened | null;
  onOpen: (opened: StockOpened | null) => void;
}): JSX.Element {
  const stock = useStock(DOOR);
  // Her day as Aujourd'hui reads it, and the scripts the agency asks: the coffre says the same (recette MOD-01, MOD-02).
  const day = useCreatorDay().data ?? null;
  const requests = useContent().data?.requests;
  const scriptsAsked =
    requests?.filter((one) => one.category === 'script' && one.state === 'open' && one.dropId === null)
      .length ?? 0;
  const now = useNow();

  let body: JSX.Element;
  if (stock.data === undefined)
    body = stock.isError ? (
      <Failure title="Ton coffre ne se charge pas." onRetry={() => void stock.refetch()} />
    ) : (
      <div className="ps-skeleton ps-skeleton--tall" aria-busy="true" />
    );
  else if (opened !== null)
    body = (
      <StockCategoryView
        door={DOOR}
        stock={stock.data}
        opened={opened}
        audience="her"
        now={now}
        onBack={() => {
          onOpen(null);
        }}
      />
    );
  else
    body = <Mine stock={stock.data} day={day} scriptsAsked={scriptsAsked} onDrop={onDrop} onOpen={onOpen} />;

  return (
    <Page>
      {opened === null ? <PageHeader title="Contenu" tabs={<ContentNav />} /> : null}
      {body}
    </Page>
  );
}

function Mine({
  stock,
  day,
  scriptsAsked,
  onDrop,
  onOpen,
}: {
  stock: ContentStock;
  day: HerDay | null;
  scriptsAsked: number;
  onDrop: (category: DropCategory) => void;
  onOpen: (opened: StockOpened) => void;
}): JSX.Element {
  const focus = herFocusOf(stock, day, scriptsAsked);
  // A ring at zero says nothing unless the agency asks for that kind: only what she has, or what is expected of her.
  const hers = stock.categories.filter(
    (one) => HER_CATEGORIES.has(one.category) && (one.stockUnits > 0 || (one.target ?? 0) > 0),
  );
  const wanted = focus.category;
  if (hers.length === 0 && wanted === null)
    return (
      <Empty
        plate
        icon={<Icon name="session" size={20} />}
        title="Ton coffre est vide pour l’instant."
        action={
          <Link to="/contenu" className="nv-btn nv-btn--soft">
            Déposer un contenu
          </Link>
        }
      />
    );
  return (
    <div className="st-mine__body nv-swap">
      <Answer
        label={focus.when === null ? 'Ton coffre' : EYEBROWS[focus.when]}
        value={focus.title}
        action={
          wanted === null ? undefined : (
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              onClick={() => {
                onDrop(wanted);
              }}
            >
              Déposer
            </button>
          )
        }
      >
        {focus.lead}
      </Answer>
      <section className="nv-plate nv-plate--pad st-ahead" aria-labelledby="st-rings">
        <h2 id="st-rings" className="nv-h2">
          Ce que tu as d’avance
        </h2>
        <ul className="st-uses">
          {hers.map((one) => (
            <li key={one.category}>
              <button
                type="button"
                className="st-use"
                onClick={() => {
                  onOpen({ kind: 'category', category: one.category });
                }}
              >
                <Ring
                  className="st-use__draw"
                  share={fillOf(one) / 100}
                  label={herRingSub(one, scriptsAsked)}
                  colour={fillOf(one) >= 100 ? 'var(--nv-success)' : 'var(--nv-ink)'}
                >
                  {ringValue(one)}
                </Ring>
                <span className="st-use__name">
                  <CategoryIcon category={one.category} size="bare" />
                  {STOCK_NAMES[one.category]}
                </span>
                <span className="st-use__sub nv-num">{herRingSub(one, scriptsAsked)}</span>
              </button>
            </li>
          ))}
        </ul>
        {focus.bonus.length === 0 ? null : (
          <p className="st-muted">
            En bonus, si tu as le temps : {focus.bonus.map((one) => bonusLine(one)).join(', ')}.
          </p>
        )}
        <p className="st-muted">Tout ce que tu déposes est rangé ici.</p>
      </section>
    </div>
  );
}

const EYEBROWS = { today: 'Aujourd’hui', week: 'Pour ta semaine', stock: 'Pour ton coffre' } as const;

/** Under her ring: her scripts, none asked and none ready, wait on the agency, never on her (recette MOD-02). */
function herRingSub(category: StockCategory, scriptsAsked: number): string {
  if (category.category === 'script' && scriptsAsked === 0 && category.stockUnits === 0)
    return 'L’agence t’enverra tes scripts';
  return ringSub(category);
}

/** A ring's middle: its days of advance (« 14+ » past two weeks), or how many are ready. */
function ringValue(category: StockCategory): string {
  if (category.mode !== 'days') return String(category.stockUnits);
  const days = Math.floor(category.daysAhead ?? 0);
  return days >= 14 ? '14+' : `${String(days)} j`;
}

/** A bonus in the sentence under her rings: « 2 stories d’avance pour la semaine », « encore 1 cadeau ». */
function bonusLine(category: StockCategory): string {
  const units = unitsOf(category.category, category.lacking);
  return category.mode === 'days' ? `${units} d’avance pour la semaine` : `encore ${units}`;
}
