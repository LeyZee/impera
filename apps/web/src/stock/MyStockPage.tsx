import type { ContentStock, DropCategory, HerDay, StockCategory } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { HerRing } from './HerRing';
import { StockCategoryView, type StockOpened } from './StockCategoryView';
import { useStock, type StockDoor } from './api';
import { herFocusOf, herRings, unitsOf } from './model';

import { useHerApp } from '@/her-phone/app-context';
import { HerBackHead } from '@/her-phone/parts';
import { useNow } from '@/scheduling/useNow';
import { useCreatorDay } from '@/screens/agenda/day-api';
import { ContentNav } from '@/screens/content/ContentNav';
import { useContent } from '@/screens/content/api';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';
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
  const app = useHerApp();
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
      {opened === null ? (
        <PageHeader title="Contenu" tabs={<ContentNav />} />
      ) : app ? (
        <HerBackHead title="Mes contenus" to="/contenu" />
      ) : null}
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
  const hers = herRings(stock);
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
                <HerRing category={one} scriptsAsked={scriptsAsked} />
              </button>
            </li>
          ))}
        </ul>
        {focus.bonus.length === 0 ? null : (
          <p className="st-muted">
            En bonus, si tu as le temps : {focus.bonus.map((one) => bonusLine(one)).join(', ')}.
          </p>
        )}
      </section>
    </div>
  );
}

const EYEBROWS = { today: 'Aujourd’hui', week: 'Pour ta semaine', stock: 'Pour ton coffre' } as const;

/** A bonus in the sentence under her rings: « 2 stories d’avance pour la semaine », « encore 1 cadeau ». */
function bonusLine(category: StockCategory): string {
  const units = unitsOf(category.category, category.lacking);
  return category.mode === 'days' ? `${units} d’avance pour la semaine` : `encore ${units}`;
}
