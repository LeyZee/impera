import type { CreatorId, FanWish, FanWishTier, FanWishesSetting } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { Field } from '../persona/fields';

import { fanWishesKey, saveFanWishesSetting, useFanWishes } from './api';
import { coverageText, settingOfTexts, verdictOf, wishFigures, WISH_TIER_LABELS, WISH_TIERS } from './model';
import './wishes.css';

import { Failure, SkeletonCard } from '@/shell/states';

/**
 * Créatrices › Scripts › Envies (ADR 0179, maquette validée le 04/12/2026): what her paying fans say they want to see
 * her wear or do, put together by the code, and what no script of hers can still offer them. Read by the owner and the
 * active managers of her list; the setting, the owner's alone. No fan is ever named here.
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
      <div className={`fw-verdict fw-verdict--${verdict.tone}`}>
        <span className="fw-verdict__orb" aria-hidden="true" />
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
                <span className="fw-cov fw-cov--off">Écarté</span>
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
                  <li key={wish.key} className="fw-rk">
                    <span className="fw-rk__t">{wish.label}</span>
                    <span className="fw-rk__bar" aria-hidden="true">
                      <i style={{ width: `${String((wish.fans / most) * 100)}%` }} />
                    </span>
                    <span className="fw-rk__n">{wish.fans}</span>
                    <span className={`fw-cov fw-cov--${wish.coverage}`}>{coverageText(wish)}</span>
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
      {isOwner ? (
        <SettingCard key={JSON.stringify(board.setting)} creatorId={creatorId} initial={board.setting} />
      ) : null}
    </div>
  );
}

function Idea({ wish }: { wish: FanWish }): JSX.Element {
  return (
    <article className="fw-idea">
      <h3 className="nv-h3">{wish.label}</h3>
      <p className="fw-idea__n">{wishFigures(wish)}</p>
      <p className="fw-idea__c">
        <span className={`fw-cov fw-cov--${wish.coverage}`}>{coverageText(wish)}</span>
        {wish.kind === 'outfit' ? 'Une tenue' : 'Un fantasme'}
      </p>
    </article>
  );
}

/** The owner's setting: on or off, the window, the lowest tier, the number of fans. Every number his. */
function SettingCard({
  creatorId,
  initial,
}: {
  creatorId: CreatorId;
  initial: FanWishesSetting;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [tier, setTier] = useState<FanWishTier | null>(initial.fromTier);
  const [texts, setTexts] = useState({
    windowDays: initial.windowDays === null ? '' : String(initial.windowDays),
    minFans: initial.minFans === null ? '' : String(initial.minFans),
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const setting = settingOfTexts(enabled, texts, tier);
  const dirty = setting === null || JSON.stringify(setting) !== JSON.stringify(initial);

  async function save(): Promise<void> {
    if (setting === null) return;
    setSaving(true);
    const ok = await saveFanWishesSetting(creatorId, setting);
    setSaving(false);
    setNotice(ok ? 'Réglage enregistré.' : 'Pas enregistré : réessaie dans un instant.');
    if (ok) await client.invalidateQueries({ queryKey: fanWishesKey(creatorId) });
  }

  return (
    <section className="nv-plate fw-setting" aria-labelledby={`${id}-title`}>
      <div className="fw-setting__top">
        <div>
          <h2 id={`${id}-title`} className="nv-h2">
            Envies des fans
          </h2>
          <p>Éteint, rien n’est compté. Chaque nombre est le tien : tant qu’un manque, rien n’est proposé.</p>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="nv-switch"
          checked={enabled}
          disabled={saving}
          aria-label={`Envies des fans : ${enabled ? 'allumées' : 'éteintes'}`}
          onChange={(event) => {
            setEnabled(event.target.checked);
            setNotice(null);
          }}
        />
      </div>
      <form
        className="fw-fields"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label="Envies notées depuis (jours)" id={`${id}-window`}>
          <input
            id={`${id}-window`}
            className="nv-glass nv-field__control ps-input"
            inputMode="numeric"
            autoComplete="off"
            value={texts.windowDays}
            disabled={saving}
            onChange={(event) => {
              setTexts({ ...texts, windowDays: event.target.value });
              setNotice(null);
            }}
          />
        </Field>
        <Field label="Fans sans script pour qu’une envie soit à tourner" id={`${id}-fans`}>
          <input
            id={`${id}-fans`}
            className="nv-glass nv-field__control ps-input"
            inputMode="numeric"
            autoComplete="off"
            value={texts.minFans}
            disabled={saving}
            onChange={(event) => {
              setTexts({ ...texts, minFans: event.target.value });
              setNotice(null);
            }}
          />
        </Field>
        <div className="fw-tiers">
          <span className="fw-tiers__label" id={`${id}-tier`}>
            Compter à partir de
          </span>
          <div className="fw-tiers__row" role="radiogroup" aria-labelledby={`${id}-tier`}>
            {WISH_TIERS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={tier === value}
                className="nv-chip fw-tier"
                disabled={saving}
                onClick={() => {
                  setTier(value);
                  setNotice(null);
                }}
              >
                {WISH_TIER_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
        {setting === null ? (
          <p className="fw-problem" role="alert">
            Un nombre entier, à partir de 1, ou vide.
          </p>
        ) : null}
        <div className="fw-actions">
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={!dirty || saving || setting === null}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {notice === null ? null : (
            <span className="fw-notice" role="status">
              {notice}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
