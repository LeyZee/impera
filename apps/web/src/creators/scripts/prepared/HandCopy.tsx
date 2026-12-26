import type { CreatorId, PreparedScriptView } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { stepsLine } from './creation';
import { placeLine, type EditorMedia } from './media';
import { conditionLabel, copyVerdict, copyVerdictOf, priceLabel, priceText } from './model';
import { MediaTile } from './parts';

import { Icon } from '@/shell/Icon';

/**
 * « Le recopier à la main » (ADR 0112 § 21), kept in case the key cannot create it (ADR 0161 § 13): step by step, what
 * to type into Reveal and a button to copy each text. The next import recognises it; what still differs is said here.
 */
export function HandCopy({
  creatorId,
  view,
  media,
}: {
  creatorId: CreatorId;
  view: PreparedScriptView;
  media: ReadonlyMap<string, EditorMedia>;
}): JSX.Element {
  const [copied, setCopied] = useState<ReadonlySet<string>>(new Set());
  const rows = view.content.steps.flatMap((step, index) =>
    step.branches.map((branch, order) => ({ step, index, branch, order })),
  );
  const total = rows.length * 2 + 1;

  const copy = (key: string, text: string): void => {
    void navigator.clipboard.writeText(text).then(
      () => {
        setCopied((before) => new Set([...before, key]));
      },
      () => undefined,
    );
  };
  const button = (key: string, text: string): JSX.Element => (
    <button
      type="button"
      className={`nv-btn nv-btn--soft nv-btn--sm${copied.has(key) ? ' se-copied' : ''}`}
      onClick={() => {
        copy(key, text);
      }}
    >
      {copied.has(key) ? <Icon name="done" /> : null}
      {copied.has(key) ? 'Copié' : 'Copier'}
    </button>
  );

  return (
    <div className="se-copy">
      <div className="se-copy__intro">
        <div className="se-copy__top">
          <span className="se-note nv-num">
            {String(copied.size)} / {String(total)} copiés
          </span>
        </div>
        <div className="se-progress" aria-hidden="true">
          <i style={{ width: `${String((100 * copied.size) / total)}%` }} />
        </div>
        <p className="se-note">
          Dans Reveal, crée un seul script au même nom : {stepsLine(view.content)}, dans cet ordre, avec leurs
          médias et leurs prix. Les branches d’une étape vont au même rang.
        </p>
        <div className="se-copy__row">
          <span className="se-copy__k">Nom</span>
          <span className="se-copy__v">{view.content.name}</span>
          {button('name', view.content.name)}
        </div>
        {/* What the last import said of it, in one sentence: amber only when it was not recognised, since then
            there is something to fix; not read yet is plain, nothing to do but wait (avis Design, #1199). */}
        {copyVerdictOf(view)?.kind === 'not_recognised' ? (
          <ul className="se-warns" aria-label="Ce que dit le dernier import">
            <li className="se-warn">{copyVerdict(view)}</li>
          </ul>
        ) : (
          <p className="se-note">{copyVerdict(view)}</p>
        )}
      </div>
      {rows.map(({ step, index, branch, order }) => {
        const multi = step.branches.length > 1;
        const key = branch.key;
        return (
          <section key={key} className="se-copy__step">
            <div className="se-copy__head">
              <span className="se-step__num nv-num" aria-hidden="true">
                {index + 1}
              </span>
              <h4 className="nv-h3">
                Étape {index + 1}
                {multi ? ` · branche ${String(order + 1)}` : ''}
              </h4>
              {multi ? (
                <span className="se-pill se-pill--plain">
                  {conditionLabel(branch.condition, view.content).kind}
                </span>
              ) : null}
            </div>
            <div className="se-copy__row">
              <span className="se-copy__k">Texte d’offre</span>
              <span className="se-copy__v">{branch.offerText}</span>
              {button(`${key}:offer`, branch.offerText)}
            </div>
            <div className="se-copy__row">
              <span className="se-copy__k">Médias, dans l’ordre</span>
              <span className="se-copy__v">
                <span className="se-media">
                  {branch.media.map((one) => (
                    <MediaTile
                      key={one.ref}
                      creatorId={creatorId}
                      item={media.get(one.ref) ?? null}
                      mediaRef={one.ref}
                      flagged={false}
                    />
                  ))}
                </span>
                <ol className="se-copy__places">
                  {branch.media.map((one) => (
                    <li key={one.ref}>{placeLine(media.get(one.ref)) ?? 'Plus dans son coffre Reveal'}</li>
                  ))}
                </ol>
              </span>
              <span />
            </div>
            <div className="se-copy__row">
              <span className="se-copy__k">Prix</span>
              <span className="se-copy__v">
                <b className="nv-num">{priceLabel(branch.priceMinor)}</b>
              </span>
              {button(`${key}:price`, priceText(branch.priceMinor) || '0')}
            </div>
          </section>
        );
      })}
    </div>
  );
}
