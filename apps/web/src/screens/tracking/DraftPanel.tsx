import { joinMediaWords, type DraftView } from '@impera/contracts';
import { useEffect, useId, useRef, useState, type JSX } from 'react';

import { approveDraft, placeDraft, rejectDraft, type Decision } from './api';
import { offerOf, retriedLine } from './reader-model';
import { bubblesFromText, bubblesProblem } from './view';

import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';

/**
 * What a person wrote over a draft, by draft: a refresh of the conversation, or a look at another fan, never loses it.
 * `typed` is the retouch still in its field, `null` once kept or given up. Gone with the tab.
 */
const retouches = new Map<string, { readonly text: string; readonly typed: string | null }>();

/** Keep the explanation next to the replacement draft, including any other reasons. */
export function RetryNotice({ reasons }: { reasons: DraftView['retried'] }): JSX.Element | null {
  const age = reasons.includes('explicit_before_age');
  const line = retriedLine(reasons);
  if (line === null) return null;
  if (!age) return <p className="tr-act__why">{line}</p>;
  return (
    <div className="tr-retry">
      <strong>Une réponse a été écartée</strong>
      <p>Le brouillon contenait du contenu explicite alors qu’un doute subsiste sur son âge.</p>
      <details className="nv-disclosure nv-disclosure--flush">
        <summary>Que faire dans Reveal ?</summary>
        <div className="nv-disclosure__body">
          <p>
            Vérifie son âge. En cas de doute, reste neutre, sans contenu intime ni vente. S’il est mineur,
            coupe tout contact.
          </p>
          {reasons.some((reason) => reason !== 'explicit_before_age') ? <p>{line}</p> : null}
        </div>
      </details>
    </div>
  );
}

/** Why a draft is refused, in one touch; the last one takes a word of his own. */
const OTHER_REASON = 'Autre';
const REASONS = ['Pas son ton', 'Hors sujet', 'Trop tôt', OTHER_REASON] as const;

/** Why this person cannot decide now, in one sentence. */
const BLOCKED = {
  // ADR 0178 § 2: no gesture on a draft for a fan whose age waits on a person, not even a copy for Reveal.
  age: 'Son âge est en doute : ce brouillon ne part pas, ni ici ni dans Reveal.',
  human: 'Un humain a la main : rends-la à Lyah pour décider de ce brouillon.',
  reader: 'Tu lis seulement : l’équipe décide.',
  stopped: 'L’arrêt est actif\u00a0: ce brouillon attend qu’il soit levé pour être validé.',
} as const;

/** A draft waiting for a person: send it as is, retouch it then send, or refuse it with a reason. */
export function DraftPanel({
  draft,
  creatorId,
  conversationId,
  blocked,
  stopped,
  decided,
  sendable,
  quiet,
  onNext,
}: {
  draft: DraftView;
  creatorId: string;
  conversationId: string;
  /**
   * Why this person cannot decide now: a human has the hand, she only reads (a creator), or the stop already holds
   * every message (recette CHAT-07), or his age waits on a person (ADR 0178); null when she can.
   */
  blocked: keyof typeof BLOCKED | null;
  /**
   * The emergency stop refused the last decision (said at the top of the reader, CHAT-07): Valider stays, since only
   * the server knows when it is lifted; its own sentence is not said twice.
   */
  stopped: boolean;
  /** What follows a decision: the sentence to show here when it was refused, null when it went through or came late. */
  decided: (decision: Decision) => Promise<string | null>;
  /**
   * Impera may send through her account (L03-23), the script's media right after the text: when it may not, the draft is
   * copied to be pasted in Reveal instead, one bubble after the other.
   */
  sendable: boolean;
  /** « Demander » is open beside it: its button leads there, this one steps back (one lit button at a time). */
  quiet: boolean;
  /** The next fan who waits for this person, once everything is copied. */
  onNext?: (() => void) | undefined;
}): JSX.Element {
  const written = draft.bubbles.join('\n');
  const kept = retouches.get(draft.id);
  const [text, setText] = useState(kept?.text ?? written);
  const [typed, setTyped] = useState<string | null>(kept?.typed ?? null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState('');
  /** How many bubbles are copied for Reveal. */
  const [copied, setCopied] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const whyId = useId();
  const editing = typed !== null;
  const lead = quiet ? 'nv-btn nv-btn--soft' : 'nv-btn nv-btn--neon';

  useEffect(() => {
    if (text === written && typed === null) retouches.delete(draft.id);
    else retouches.set(draft.id, { text, typed });
  }, [draft.id, text, typed, written]);
  useEffect(() => {
    if (editing) field.current?.focus({ preventScroll: true });
  }, [editing]);

  const bubbles = bubblesFromText(text) ?? draft.bubbles;
  const isChanged = bubbles.join('\n') !== written;
  const problem = typed === null ? null : bubblesProblem(typed);
  const offer = offerOf(draft.scriptStep);
  const allCopied = copied >= bubbles.length;

  const run = async (decide: () => Promise<Decision>): Promise<void> => {
    setPending(true);
    setError(null);
    // A refused decision leaves the draft as it was, waiting: the sentence says why, the panel stays.
    const decision = await decide();
    if (decision.ok) retouches.delete(draft.id);
    setError(await decided(decision));
    setPending(false);
  };

  // Sending is off for this account: one bubble at a time, as they leave in Reveal. Once all are copied, the server is
  // told, and keeps the draft pending until the message leaves.
  const copyNext = async (): Promise<void> => {
    const bubble = bubbles[copied];
    if (bubble === undefined) return;
    try {
      await navigator.clipboard.writeText(bubble);
    } catch {
      setError('Copie impossible : sélectionne le texte et copie-le à la main.');
      return;
    }
    setError(null);
    setCopied(copied + 1);
    if (copied + 1 === bubbles.length)
      await run(() => placeDraft(creatorId, conversationId, draft.id, isChanged));
  };

  const refusal = reason === OTHER_REASON && other.trim() !== '' ? other.trim() : (reason ?? undefined);

  return (
    <section className="tr-act" aria-label="Brouillon à valider">
      {offer.title === null ? null : <h3 className="nv-h2 tr-act__title">{offer.title}</h3>}
      <p className="tr-act__by">
        <span>
          Brouillon de <LyahName />
        </span>
        {copied > 0 && !allCopied ? (
          <span className="nv-num">{`${String(copied)} sur ${String(bubbles.length)} ${copied === 1 ? 'copiée' : 'copiées'}`}</span>
        ) : offer.step === null ? null : (
          <span className="tr-act__step">{offer.step}</span>
        )}
      </p>
      {editing ? (
        <label className="nv-field">
          <span className="nv-field__label">Ton texte, une bulle par ligne</span>
          <textarea
            ref={field}
            className="nv-field__control tr-edit"
            rows={Math.min(8, Math.max(3, typed.split('\n').length + 1))}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </label>
      ) : (
        <div className="tr-act__bubbles">
          {bubbles.map((bubble, i) => (
            <p key={i} data-done={i < copied ? 'true' : undefined}>
              {bubble}
            </p>
          ))}
        </div>
      )}
      <RetryNotice reasons={draft.retried} />
      {problem === null ? null : (
        <p className="tr-warn tr-line" role="status">
          {problem}
        </p>
      )}
      {error === null ? null : (
        <p className="tr-warn tr-line" role="alert">
          {error}
        </p>
      )}
      {blocked !== null ? (
        <p className={blocked === 'stopped' ? 'tr-act__why tr-held' : 'tr-act__why'}>
          {blocked === 'stopped' ? <span className="tr-held__dot" aria-hidden="true" /> : null}
          {BLOCKED[blocked]}
        </p>
      ) : editing ? (
        <div className="tr-act__do">
          <button
            type="button"
            className={lead}
            disabled={problem !== null}
            onClick={() => {
              setText(typed);
              setTyped(null);
              setCopied(0);
            }}
          >
            Garder ce texte
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain"
            onClick={() => {
              setTyped(null);
            }}
          >
            Annuler
          </button>
        </div>
      ) : rejecting ? (
        <>
          <p className="tr-act__why" id={whyId}>
            Pourquoi ?
          </p>
          <div className="tr-act__reasons" role="radiogroup" aria-labelledby={whyId}>
            {REASONS.map((one) => (
              <button
                key={one}
                type="button"
                role="radio"
                className="nv-chip"
                aria-checked={reason === one}
                onClick={() => {
                  setReason(one);
                }}
              >
                {one}
              </button>
            ))}
          </div>
          {reason === OTHER_REASON ? (
            <label className="nv-field">
              <span className="nv-field__label">En un mot (facultatif)</span>
              <input
                className="nv-field__control"
                maxLength={500}
                value={other}
                onChange={(event) => {
                  setOther(event.target.value);
                }}
              />
            </label>
          ) : null}
          <div className="tr-act__do">
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={pending || reason === null}
              onClick={() => void run(() => rejectDraft(creatorId, conversationId, draft.id, refusal))}
            >
              {pending ? 'Envoi au serveur…' : 'Refuser le brouillon'}
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              disabled={pending}
              onClick={() => {
                setRejecting(false);
                setReason(null);
              }}
            >
              Annuler
            </button>
          </div>
        </>
      ) : (
        <>
          {sendable ? null : (
            <CopyBrief copied={copied} total={bubbles.length} media={offer.media} price={offer.price} />
          )}
          <div className="tr-act__do">
            {sendable ? (
              <button
                type="button"
                className={lead}
                disabled={pending}
                onClick={() =>
                  void run(() =>
                    approveDraft(creatorId, conversationId, draft.id, isChanged ? bubbles : undefined),
                  )
                }
              >
                {pending
                  ? 'Envoi au serveur…'
                  : stopped
                    ? 'Réessayer'
                    : offer.media
                      ? 'Envoyer avec le média'
                      : isChanged
                        ? 'Envoyer la retouche'
                        : 'Envoyer'}
              </button>
            ) : allCopied ? (
              <>
                {onNext === undefined ? null : (
                  <button type="button" className="nv-btn nv-btn--soft" onClick={onNext}>
                    Fan suivant
                  </button>
                )}
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  onClick={() => {
                    setCopied(0);
                  }}
                >
                  Copier encore
                </button>
              </>
            ) : (
              <button type="button" className={lead} disabled={pending} onClick={() => void copyNext()}>
                <Icon name="copy" />
                {copied === 0 ? 'Copier pour Reveal' : `Copier la bulle ${String(copied + 1)}`}
              </button>
            )}
            {!sendable && allCopied ? null : (
              <>
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={pending}
                  onClick={() => {
                    setTyped(text);
                  }}
                >
                  Retoucher
                </button>
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={pending}
                  onClick={() => {
                    setRejecting(true);
                  }}
                >
                  Refuser
                </button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** What to do in Reveal with what was just copied; the media of the step never leaves with the text. */
function CopyBrief({
  copied,
  total,
  media,
  price,
}: {
  copied: number;
  total: number;
  media: boolean;
  /** « 12 € », `null` when it is offered. */
  price: string | null;
}): JSX.Element | null {
  const done = copied >= total;
  if (copied > 0 && !done)
    return (
      <p className="tr-act__why" role="status">
        Colle-la dans Reveal, envoie, puis copie la suivante.
      </p>
    );
  return (
    <>
      {media ? (
        <p className="tr-act__say tr-act__say--warn">
          <Icon name="photo" />
          {done
            ? `Envoie maintenant le média${price === null ? '' : ` à ${price}`} depuis Reveal.`
            : joinMediaWords(price)}
        </p>
      ) : null}
      {done ? (
        <p className="tr-act__say" role="status">
          <Icon name="done" />
          Tout est copié
        </p>
      ) : null}
    </>
  );
}
