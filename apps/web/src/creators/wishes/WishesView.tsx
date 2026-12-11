import type { CreatorId, FanWish, FanWishCoverage } from '@impera/contracts';
import type { JSX } from 'react';

import { FanWishesSettingSection } from './FanWishesSettingSection';
import { useFanWishes } from './api';
import {
  countedText,
  coverageText,
  settingComplete,
  someUnserved,
  verdictOf,
  wishFigures,
  type WishTone,
} from './model';
import './wishes.css';

import { Failure, SkeletonCard } from '@/shell/states';

/**
 * Créatrices › Scripts › Envies (ADR 0184, maquette validée le 04/12/2026): what her paying fans say they want to see
 * her wear or do, put together by the code, and what no script of hers can still offer them. Read by the owner and the
 * active managers of her list. Its setting, the owner's alone (`FanWishesSettingSection`), folds under it since the
 * audit des onglets (10/12); one line says what is counted. No fan is ever named here.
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
    <div className="ew">
      <div className="ew-verdict">
        <span className={`nv-orb ${TONE_CLASS[verdict.tone]} ew-verdict__orb`} aria-hidden="true" />
        <div>
          <p className="ew-verdict__text">{verdict.text}</p>
          <p className="ew-verdict__sub">{verdict.sub}</p>
        </div>
      </div>
      {board.setting.enabled && settingComplete(board.setting) ? (
        <div className="ew-grid">
          <section className="nv-plate ew-panel" aria-label="À tourner">
            <header className="ew-head">
              <h2 className="nv-h2">À tourner</h2>
              <p>le plus demandé en haut</p>
            </header>
            {ideas.length === 0 ? (
              <p className="ew-empty">
                {someUnserved(board)
                  ? `Rien à tourner : aucune envie n’atteint encore ${String(board.setting.minFans)} fans sans script.`
                  : 'Rien à tourner : chaque envie a un script qu’ils n’ont pas encore reçu.'}
              </p>
            ) : (
              ideas.map((wish) => <Idea key={wish.key} wish={wish} />)
            )}
            {board.refused.map((one) => (
              <p key={one.label} className="ew-refused">
                <Coverage tone="nv-status--idle" text="Écarté" />
                <span>
                  <b>{one.label}</b> · {one.fans} fan{one.fans > 1 ? 's' : ''}. Touche ses limites : jamais
                  proposé.
                </span>
              </p>
            ))}
          </section>
          <section className="nv-plate ew-panel" aria-label="Ce qu’ils demandent">
            <header className="ew-head">
              <h2 className="nv-h2">Ce qu’ils demandent</h2>
              <p>un fan compte une fois par envie</p>
            </header>
            {board.wishes.length === 0 ? (
              <p className="ew-empty">Aucune envie sur la fiche de ses payeurs pour l’instant.</p>
            ) : (
              <ul className="ew-rank">
                {board.wishes.map((wish) => (
                  <li key={wish.key} className="ew-rk" aria-label={`${wish.label} : ${wishFigures(wish)}`}>
                    <span className="ew-rk__t">{wish.label}</span>
                    <span className="ew-rk__bar" aria-hidden="true">
                      <i style={{ width: `${String((wish.fans / most) * 100)}%` }} />
                    </span>
                    <span className="ew-rk__n">{wish.fans}</span>
                    <Coverage tone={COVERAGE_CLASS[wish.coverage]} text={coverageText(wish)} />
                  </li>
                ))}
              </ul>
            )}
            <p className="ew-rule">
              Lyah ne promet jamais rien au fan. Un script qui arrive passe d’abord chez ceux qui l’ont
              demandé.
            </p>
          </section>
        </div>
      ) : null}
      <div className="ew-counted">
        <span>{countedText(board.setting)}</span>
      </div>
      {/* Its setting beside it since the audit des onglets (10/12), folded, the owner's alone. */}
      {isOwner ? (
        <details className="nv-disclosure ew-settings" id="envies">
          <summary>
            <span className="nv-disclosure__title">Réglages des envies</span>
            <span className="nv-disclosure__sum">
              Ce qui est compté, depuis quand, et quand une envie est à tourner
            </span>
          </summary>
          <div className="nv-disclosure__body">
            <FanWishesSettingSection creatorId={creatorId} />
          </div>
        </details>
      ) : null}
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
    <span className={`nv-status ${tone} ew-cov`}>
      <span className="nv-status__dot" />
      {text}
    </span>
  );
}

function Idea({ wish }: { wish: FanWish }): JSX.Element {
  return (
    <article className="ew-idea">
      <h3 className="nv-h3">{wish.label}</h3>
      <p className="ew-idea__n">{wishFigures(wish)}</p>
      <p className="ew-idea__c">
        <Coverage tone={COVERAGE_CLASS[wish.coverage]} text={coverageText(wish)} />
        {wish.kind === 'outfit' ? 'Une tenue' : 'Un fantasme'}
      </p>
    </article>
  );
}
