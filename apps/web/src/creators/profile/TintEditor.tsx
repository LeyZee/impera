import { CREATOR_TINT_NAMES, type CreatorTint } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { tintCreator, type TintResult } from '../api';

import { PasswordPrompt, SignInAgain } from '@/settings/services/PasswordPrompt';
import { Avatar } from '@/shell/Avatar';

/** What each refusal of `PATCH /v1/creators/:creatorId` says; her tint is unchanged on every one. */
const PROBLEMS: Record<Exclude<TintResult['kind'], 'tinted' | 'reauth'>, string> = {
  forbidden: 'Seul le compte propriétaire choisit la teinte d’une créatrice.',
  not_found: 'Cette créatrice n’existe plus.',
  expired: 'Ta session a expiré : reconnecte-toi, puis recommence. Sa teinte n’a pas changé.',
  failed: 'Sa teinte n’a pas changé : Impera ne répond pas. Réessaie dans un instant.',
};

/** The choices in their order: the eight tints, then none (the neutral one). */
const CHOICES: readonly (CreatorTint | null)[] = [1, 2, 3, 4, 5, 6, 7, 8, null];

const nameOf = (tint: CreatorTint | null): string =>
  tint === null ? 'Neutre' : (CREATOR_TINT_NAMES[tint - 1] ?? 'Neutre');

/**
 * Her tint, chosen by the owner alone (Charles, 04/12/2026): one of eight, carried by her avatar, her labels and her row
 * in the planning, so that she is told apart at a glance. A choice is saved at once; a sign-in over 10 minutes old asks
 * for the password first.
 */
export function TintEditor({
  creatorId,
  creatorName,
  tint,
}: {
  creatorId: string;
  creatorName: string;
  tint: CreatorTint | null;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  // Shown at once, before the server answers; back to hers on a refusal.
  const [shown, setShown] = useState<CreatorTint | null>(tint);
  const [pending, setPending] = useState<CreatorTint | null | undefined>(undefined);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const sending = useRef(false);
  const group = useRef<HTMLDivElement>(null);

  async function save(next: CreatorTint | null): Promise<void> {
    if (sending.current) return;
    sending.current = true;
    setShown(next);
    setProblem(null);
    const result = await tintCreator(creatorId, next);
    sending.current = false;
    if (result.kind === 'tinted') {
      setPending(undefined);
      setShown(result.creator.tint ?? null);
      await client.invalidateQueries({ queryKey: ['creators'] });
    } else if (result.kind === 'reauth') {
      setPending(next);
    } else {
      setShown(tint);
      setProblem(result.kind);
    }
  }

  const pick = (next: CreatorTint | null): void => {
    if (next === shown && pending === undefined) return;
    void save(next);
  };

  // Arrows move the choice inside the group, the way a radio group does; Tab leaves it.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const at = CHOICES.indexOf(shown);
    const next = CHOICES[(at + step + CHOICES.length) % CHOICES.length];
    if (next === undefined) return;
    group.current?.querySelector<HTMLButtonElement>(`[data-choice="${String(next)}"]`)?.focus();
    pick(next);
  };

  return (
    <div className="ps-stack cr-tint">
      <div className="cr-tint__row">
        <Avatar kind="creator" name={creatorName} size={56} tint={shown} />
        <p className="ps-muted" id={`${id}-hint`}>
          Teinte : {nameOf(shown)}. Elle la suit partout dans Impera : son avatar, ses étiquettes, sa ligne au
          planning. Jamais côté fan.
        </p>
      </div>
      <div
        ref={group}
        className="cr-tint__choices"
        role="radiogroup"
        aria-label="Sa teinte"
        aria-describedby={`${id}-hint`}
        onKeyDown={onKeyDown}
      >
        {CHOICES.map((choice) => (
          <button
            key={String(choice)}
            type="button"
            role="radio"
            className="cr-tint__choice"
            data-choice={String(choice)}
            aria-checked={choice === shown}
            aria-label={nameOf(choice)}
            tabIndex={choice === shown ? 0 : -1}
            onClick={() => {
              pick(choice);
            }}
          >
            <Avatar kind="creator" name={creatorName} size={32} tint={choice} />
          </button>
        ))}
      </div>
      {problem === null ? null : (
        <p className="ps-error" role="alert">
          {PROBLEMS[problem]}
        </p>
      )}
      {problem === 'expired' ? <SignInAgain /> : null}
      {pending === undefined ? null : (
        <PasswordPrompt
          lead="Pour changer sa teinte, confirme ton mot de passe et ton code."
          onConfirmed={() => {
            void save(pending);
          }}
          onCancel={() => {
            setPending(undefined);
            setShown(tint);
          }}
        />
      )}
    </div>
  );
}
