import type { CreatorId, FanWish, FanWishCoverage } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { creatorsSearch } from '../search';

import { useFanWishes } from './api';
import { countedText, coverageText, verdictOf, wishFigures, type WishTone } from './model';
import './wishes.css';

import { Failure, SkeletonCard } from '@/shell/states';

/**
 * Créatrices › Scripts › Envies (ADR 0179, maquette validée le 04/12/2026): what her paying fans say they want to see
 * her wear or do, put together by the code, and what no script of hers can still offer them. Read by the owner and the
 * active managers of her list. Its setting lives in Compte, the owner's alone (`FanWishesSettingSection`): here, one
 * line says what is counted and sends there. No fan is ever named here.
 */
export function WishesView({
  creatorId,
  creatorName,
  isOwner,
}: {
  creatorId: CreatorId;
  creatorName: string;
  isOwner: boolean;
}): JSX.Element {
  const read = useFanWishes(creatorId);
  if (read.isError)
    return (
      <Failure
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  if (read.data === undefined) return <SkeletonCard />;
  const board = read.data;
  const verdict = verdictOf(board, creatorName);
  const ideas = board.ideas.flatMap((key) => board.wishes.find((wish) => wish.key === key) ?? []);
  const most = Math.max(1, ...board.wishes.map((wish) => wish.fans));
  return (
    <div className="fw">
      <div className="fw-verdict">
        <span className={`nv-orb ${TONE_CLASS[verdict.tone]} fw-verdict__orb`} aria-hidden="true" />
        <div>
          <p className="fw-verdict__text">{verdict.text}</p>
          <p className="fw-verdict__sub">{verdict.sub}</p>
        </div>
      </div>
      {board.setting.enabled ? (
        <div className="fw-grid">
          <section className="nv-plate fw-panel" aria-label="À tourner">
            <header className="fw-head">
              <h2 className="nv-h2">À tourner</h2>
              <p>le plus demandé en haut</p>
            </header>
            {ideas.length === 0 ? (
              <p className="fw-empty">
                Rien à tourner : chaque envie a un script qu’ils n’ont pas encore reçu.
              </p>
            ) : (
              ideas.map((wish) => <Idea key={wish.key} wish={wish} />)
            )}
            {board.refused.map((one) => (
              <p key={one.label} className="fw-refused">
                <Coverage tone="nv-status--idle" text="Écarté" />
                <span>
                  <b>{one.label}</b> · {one.fans} fan{one.fans > 1 ? 's' : ''}. Touche ses limites : jamais
                  proposé.
                </span>
              </p>
            ))}
          </section>
          <section className="nv-plate fw-panel" aria-label="Ce qu’ils demandent">
            <header className="fw-head">
              <h2 className="nv-h2">Ce qu’ils demandent</h2>
              <p>un fan compte une fois par envie</p>
            </header>
            {board.wishes.length === 0 ? (
              <p className="fw-empty">Aucune envie sur la fiche de ses payeurs pour l’instant.</p>
            ) : (
              <ul className="fw-rank">
                {board.wishes.map((wish) => (
                  <li key={wish.key} className="fw-rk" aria-label={`${wish.label} : ${wishFigures(wish)}`}>
                    <span className="fw-rk__t">{wish.label}</span>
                    <span className="fw-rk__bar" aria-hidden="true">
                      <i style={{ width: `${String((wish.fans / most) * 100)}%` }} />
                    </span>
                    <span className="fw-rk__n">{wish.fans}</span>
                    <Coverage tone={COVERAGE_CLASS[wish.coverage]} text={coverageText(wish)} />
                  </li>
                ))}
              </ul>
            )}
            <p className="fw-rule">
              Lyah ne promet jamais rien au fan. Un script qui arrive passe d’abord chez ceux qui l’ont
              demandé.
            </p>
          </section>
        </div>
      ) : null}
      <div className="fw-counted">
        <span>{countedText(board.setting)}</span>
        {isOwner ? (
          <Link
            to="/creatrices"
            search={creatorsSearch('profile', creatorId)}
            hash="envies"
            className="nv-btn nv-btn--soft nv-btn--sm"
          >
            Réglages
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** The orb of the screen's sentence: green for a script to shoot, amber for a setting missing, quiet otherwise. */
const TONE_CLASS: Readonly<Record<WishTone, string>> = {
  ok: 'nv-tone--ok',
  warn: 'nv-tone--warn',
  quiet: '',
};

/** What her scripts do for an envie: amber when none has it, neutral when they already received it, green covered. */
const COVERAGE_CLASS: Readonly<Record<FanWishCoverage, string>> = {
  missing: 'nv-status--awaiting-approval',
  seen: 'nv-status--pending',
  covered: 'nv-status--sent',
};

function Coverage({ tone, text }: { tone: string; text: string }): JSX.Element {
  return (
    <span className={`nv-status ${tone} fw-cov`}>
      <span className="nv-status__dot" />
      {text}
    </span>
  );
}

function Idea({ wish }: { wish: FanWish }): JSX.Element {
  return (
    <article className="fw-idea">
      <h3 className="nv-h3">{wish.label}</h3>
      <p className="fw-idea__n">{wishFigures(wish)}</p>
      <p className="fw-idea__c">
        <Coverage tone={COVERAGE_CLASS[wish.coverage]} text={coverageText(wish)} />
        {wish.kind === 'outfit' ? 'Une tenue' : 'Un fantasme'}
      </p>
    </article>
  );
}
