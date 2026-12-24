import type { CreatorId, PreparedScriptCreation, PreparedScriptView } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { HandCopy } from './HandCopy';
import { moveAtReveal, undoRevealChange, createAtReveal, type RevealMove, type WriteOutcome } from './api';
import {
  aroundLine,
  branchLine,
  changedLine,
  heldLate,
  isBeingCopied,
  mediaGone,
  mediaLine,
  refusedLine,
  revealCount,
  shapeLine,
  stepsLine,
  whenLine,
} from './creation';
import type { EditorMedia } from './media';
import { copyVerdict, copyVerdictOf, priceLabel } from './model';

import { useNow } from '@/scheduling/useNow';
import { Dialog } from '@/shell/Dialog';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';

interface CardProps {
  readonly creatorId: CreatorId;
  readonly view: PreparedScriptView;
  readonly media: ReadonlyMap<string, EditorMedia>;
  /** The key is the owner's to change. */
  readonly isOwner: boolean;
  /** One neon per page: the first script that waits for a person carries it. */
  readonly leading: boolean;
  /** Under a line that already says its name: no plate, no title of its own. */
  readonly folded?: boolean;
  readonly onOpen: (view: PreparedScriptView) => void;
  readonly onSaved: (view: PreparedScriptView) => void;
  /** Reads the scripts again: an answer lost or a refusal says the screen may be behind. */
  readonly onReload: () => void;
}

/** What a click does, one at a time; `null` while nothing goes. */
type Going = 'create' | 'undo' | RevealMove;

/**
 * A script on its way to Reveal (ADR 0161 § 13): where it stands, its steps as Reveal will hold them, and the one
 * gesture that moves it on. A creation is never asked twice: its button is held while it goes, and an answer lost is
 * for Impera to check, never for the person to click again.
 */
export function RevealCard(props: CardProps): JSX.Element {
  const { creatorId, view, folded = false, onSaved, onReload } = props;
  const [going, setGoing] = useState<Going | null>(null);
  const [asking, setAsking] = useState<'create' | 'retire' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (gesture: Going): Promise<void> => {
    setAsking(null);
    setError(null);
    setGoing(gesture);
    const outcome: WriteOutcome = await (gesture === 'create'
      ? createAtReveal(creatorId, view.id, view.revision)
      : gesture === 'undo'
        ? undoRevealChange(creatorId, view.id, view.revision)
        : moveAtReveal(creatorId, view.id, gesture));
    setGoing(null);
    if (outcome.kind === 'ok') {
      onSaved(outcome.view);
      return;
    }
    setError(outcome.message);
    onReload();
  };

  return (
    <section
      className={folded ? 'se-reveal' : 'nv-plate nv-plate--pad se-reveal'}
      aria-label={view.content.name}
    >
      <State {...props} going={going} onAsk={setAsking} onRun={(gesture) => void run(gesture)} />
      {error === null ? null : (
        <p className="se-error" role="alert">
          {error}
        </p>
      )}
      {asking === null ? null : (
        <Confirm
          view={view}
          asking={asking}
          onClose={() => {
            setAsking(null);
          }}
          onConfirm={() => void run(asking)}
        />
      )}
    </section>
  );
}

interface StateProps extends CardProps {
  readonly going: Going | null;
  readonly onAsk: (gesture: 'create' | 'retire') => void;
  readonly onRun: (gesture: Going) => void;
}

function State(props: StateProps): JSX.Element {
  const { view, going, isOwner, leading, folded = false, onOpen, onAsk, onRun } = props;
  const now = useNow();
  const { creation, content } = view;
  const main = leading ? 'neon' : 'soft';
  const button = (
    label: string,
    kind: 'neon' | 'soft' | 'plain',
    onClick: () => void,
    busy?: string,
  ): JSX.Element => (
    <button
      type="button"
      className={`nv-btn nv-btn--${kind} nv-btn--sm`}
      disabled={going !== null}
      aria-busy={busy === undefined ? undefined : true}
      onClick={onClick}
    >
      {busy ?? label}
    </button>
  );
  const run = (label: string, kind: 'neon' | 'soft' | 'plain', gesture: Going, busy: string): JSX.Element =>
    button(
      label,
      kind,
      () => {
        onRun(gesture);
      },
      going === gesture ? busy : undefined,
    );
  const ask = (label: string, kind: 'neon' | 'soft' | 'plain', gesture: 'create' | 'retire', busy: string) =>
    button(
      label,
      kind,
      () => {
        onAsk(gesture);
      },
      going === gesture ? busy : undefined,
    );
  const open = (label: string, kind: 'neon' | 'soft' | 'plain'): JSX.Element =>
    button(label, kind, () => {
      onOpen(view);
    });
  const steps = <Steps {...props} />;
  const byHand = <ByHand {...props} />;
  /** While Impera still tries: a person who copies says so, and it stops. */
  const byHandStop = <ByHand {...props}>{run('Je l’ai recopié', 'soft', 'stop', 'Un instant…')}</ByHand>;

  /** The version Reveal still holds when its replacement did not go through: going back to it stays one click. */
  const undo = run('Annuler ma modification', 'plain', 'undo', 'Un instant…');
  if (!view.creationOpen && creation?.state !== 'created')
    return (
      <Closed
        view={view}
        steps={steps}
        hand={
          leading ? (
            <HandCopy {...props} />
          ) : (
            <>
              {steps}
              <Fold title="Le recopier à la main">
                <div className="se-reveal__hand">
                  <HandCopy {...props} />
                </div>
              </Fold>
            </>
          )
        }
      >
        {creation?.state === 'checking' ? (
          run('Je l’ai recopié', 'soft', 'stop', 'Un instant…')
        ) : (
          <>{creation?.state === 'retiring' ? null : open('Modifier', 'plain')}</>
        )}
      </Closed>
    );

  if (creation === null)
    return (
      <>
        <Head view={view} eyebrow="Prêt à partir" />
        {steps}
        <div className="se-reveal__foot">
          {ask('Créer dans Reveal', main, 'create', 'Création…')}
          {open('Modifier', 'plain')}
        </div>
        {byHand}
      </>
    );

  switch (creation.state) {
    case 'checking':
      return (
        <Checking {...props} creation={creation} run={run} steps={steps} byHand={byHandStop} main={main} />
      );
    case 'refused':
      return (
        <>
          <Head view={view} eyebrow="Rien n’a été créé" />
          <p>
            {creation.step === null
              ? refusedLine(creation, content)
              : 'Reveal a refusé une étape, donc il n’en a gardé aucune.'}
          </p>
          {creation.replacing ? <StillThere /> : null}
          <Steps {...props} refused={creation.step} />
          <div className="se-reveal__foot">
            {open(
              creation.step === null ? 'Corriger' : `Corriger l’étape ${String(creation.step + 1)}`,
              main,
            )}
            {/* Too many scripts: the same version would be refused again. */}
            {creation.code === 'too_many' ? null : ask('Réessayer', 'plain', 'create', 'Création…')}
            {creation.replacing ? undo : null}
          </div>
          {byHand}
        </>
      );
    case 'blocked':
      return (
        <>
          <Head
            view={view}
            eyebrow={
              creation.problem === 'missing_access'
                ? `Il manque un droit à ${isOwner ? 'ta clé' : 'la clé de l’agence'}`
                : `${isOwner ? 'Ta clé Reveal' : 'La clé de l’agence'} ne marche plus`
            }
          />
          {creation.replacing ? <StillThere /> : null}
          <KeySteps missing={creation.problem === 'missing_access'} isOwner={isOwner} />
          <div className="se-reveal__foot">
            {isOwner ? <KeyLink main={main} /> : null}
            {ask('Réessayer', isOwner ? 'plain' : 'soft', 'create', 'Création…')}
            {creation.replacing ? undo : null}
          </div>
          {byHand}
        </>
      );
    case 'stopped':
      return (
        <>
          <Head view={view} eyebrow="Recopié à la main" />
          <p>Impera n’essaie plus de le créer. L’import suivant cherche ta copie.</p>
          {creation.replacing ? <StillThere /> : null}
          {steps}
          <div className="se-reveal__foot">
            {ask('Créer dans Reveal', 'soft', 'create', 'Création…')}
            {creation.replacing ? undo : open('Modifier', 'plain')}
          </div>
          {byHand}
        </>
      );
    case 'created':
      if (creation.missing)
        return (
          <>
            <Head view={view} eyebrow="Plus dans Reveal" />
            <p>Au dernier import, Reveal ne l’avait plus en entier. Lyah ne le propose plus.</p>
            {steps}
            {view.creationOpen ? (
              <div className="se-reveal__foot">
                {view.gaps.length > 0
                  ? open('Finir ma modification', main)
                  : ask('Le recréer dans Reveal', main, 'create', 'Création…')}
                {ask('Retirer de Reveal', 'plain', 'retire', 'Retrait…')}
              </div>
            ) : (
              <ClosedNote />
            )}
          </>
        );
      if (creation.changed)
        return (
          <>
            <Head view={view} eyebrow="Modifié depuis la création" />
            <p className="se-warn">
              {changedLine(creation.changedSteps)}{' '}
              {creation.activatedAt === null
                ? 'Reveal garde l’ancienne version.'
                : 'Lyah ne le propose plus tant que Reveal garde l’ancienne version.'}
            </p>
            {steps}
            <p className="se-note">
              Un fan au milieu du script finit l’ancienne version. Impera l’efface de Reveal ensuite.
            </p>
            <div className="se-reveal__foot">
              {view.gaps.length > 0
                ? open('Finir ma modification', main)
                : view.creationOpen
                  ? ask('Remplacer dans Reveal', main, 'create', 'Remplacement…')
                  : null}
              {undo}
            </div>
            {view.creationOpen ? null : <ClosedNote />}
          </>
        );
      return (
        <>
          {folded ? (
            <p className="se-note">{shapeLine(content)}</p>
          ) : (
            <Head view={view} eyebrow="Dans Reveal" />
          )}
          <p className="se-reveal__state">
            <Icon name="done" />
            {creation.activatedAt === null
              ? `Créé ${whenLine(creation.createdAt, now)}. ${view.creationOpen ? 'Lyah peut le proposer dès que tu l’actives.' : 'Lyah ne le propose pas encore.'}`
              : `Lyah le propose. Activé ${whenLine(creation.activatedAt, now)}.`}
          </p>
          {steps}
          {view.creationOpen ? (
            <div className="se-reveal__foot">
              {creation.activatedAt === null
                ? run('Activer pour Lyah', main, 'activate', 'Un instant…')
                : null}
              {ask('Retirer de Reveal', 'plain', 'retire', 'Retrait…')}
            </div>
          ) : (
            <ClosedNote />
          )}
        </>
      );
    case 'retiring': {
      const held = heldLate(creation, now);
      if (held !== null)
        return (
          <>
            <Head view={view} eyebrow={`Reveal ne l’efface pas depuis ${sinceLine(held.since, now)}`} />
            {held.problem === 'missing_access' || held.problem === 'unauthorized' ? (
              <KeySteps missing={held.problem === 'missing_access'} isOwner={isOwner} />
            ) : (
              <p>
                Impera réessaie toutes les heures. Tu peux aussi effacer ses scripts toi-même dans Reveal :
                Impera le verra.
              </p>
            )}
            <p className="se-note">Aucun nouveau fan ne le reçoit.</p>
            {steps}
          </>
        );
      return (
        <>
          <Head view={view} eyebrow="Retrait en cours" />
          <p>
            Un fan au milieu du script le termine, puis Impera l’efface de Reveal. Personne d’autre ne le
            reçoit.
          </p>
          {steps}
        </>
      );
    }
  }
}

/** A replacement that did not go through takes nothing away. */
const StillThere = (): JSX.Element => (
  <p className="se-note">
    L’ancienne version est toujours dans Reveal. Un fan au milieu du script peut la finir.
  </p>
);

const ClosedNote = (): JSX.Element => (
  <p className="se-note">La création dans Reveal est fermée pour l’instant : Impera n’y change rien.</p>
);

/** The server writes nothing at Reveal yet: the copy by hand, open for the first one, and nothing it would refuse. */
function Closed({
  view,
  steps,
  hand,
  children,
}: {
  readonly view: PreparedScriptView;
  readonly steps: ReactNode;
  readonly hand: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  const state = view.creation?.state;
  if (state === 'retiring')
    return (
      <>
        <Head view={view} eyebrow="Retrait en pause" />
        <p>Aucun nouveau fan ne le reçoit. Impera l’effacera de Reveal quand la création y sera ouverte.</p>
        {steps}
      </>
    );
  return (
    <>
      <Head
        view={view}
        eyebrow={state === 'stopped' ? 'Recopié à la main' : 'À recopier dans Reveal'}
        byHand
      />
      <p>
        {state === 'checking'
          ? 'La création dans Reveal est fermée pour l’instant. Regarde d’abord si ce script y est déjà, puis recopie-le si besoin.'
          : 'La création dans Reveal n’est pas encore ouverte : recopie-le à la main en attendant.'}
      </p>
      {hand}
      <div className="se-reveal__foot">{children}</div>
    </>
  );
}

/** Asked, no sure answer yet: what Impera does by itself, and the little a person can do. */
function Checking({
  view,
  creation,
  isOwner,
  run,
  steps,
  byHand,
  main,
}: StateProps & {
  readonly creation: Extract<PreparedScriptCreation, { state: 'checking' }>;
  readonly run: (label: string, kind: 'neon' | 'soft' | 'plain', gesture: Going, busy: string) => JSX.Element;
  readonly steps: ReactNode;
  readonly byHand: ReactNode;
  readonly main: 'neon' | 'soft';
}): JSX.Element {
  const now = useNow();
  switch (creation.problem) {
    case 'unconfirmed':
      return (
        <>
          <Head view={view} eyebrow="Impera vérifie" />
          <p>
            Reveal n’a pas confirmé. Impera regarde si le script y est déjà, pour ne jamais le créer deux
            fois. Tu n’as rien à faire.
          </p>
          {steps}
        </>
      );
    case 'unreachable':
      return (
        <>
          <Head view={view} eyebrow={`Reveal ne répond pas depuis ${sinceLine(creation.since, now)}`} />
          <p>
            Impera réessaie toutes les 5 minutes et finira seul dès que Reveal revient. Si tu le recopies à la
            main, <span className="whitespace-nowrap">dis-le</span> ici : Impera arrête d’essayer.
          </p>
          {steps}
          <div className="se-reveal__foot">{run('Réessayer maintenant', 'soft', 'retry', 'Essai…')}</div>
          {byHand}
        </>
      );
    case 'unclear':
      return (
        <>
          <Head view={view} eyebrow="À toi de regarder" />
          <p>
            Reveal a des scripts à son nom, mais pas tous, ou en double. Impera ne devine pas : dans Reveal,
            efface seulement ceux qui commencent par «&nbsp;{view.content.name}&nbsp;» et créés{' '}
            {aroundLine(creation.sentAt ?? creation.since, now)}, puis reviens ici.
          </p>
          <p className="se-warn">
            {creation.replacing
              ? 'Garde l’ancienne version : elle porte les mêmes noms, et un fan est peut-être en train de la finir.'
              : 'Garde ceux créés à un autre moment, même si leur nom ressemble.'}
          </p>
          {steps}
          <div className="se-reveal__foot">
            {run('C’est fait, vérifier à nouveau', main, 'retry', 'Essai…')}
          </div>
          {byHand}
        </>
      );
    case 'missing_access':
    case 'unauthorized':
      return (
        <>
          <Head view={view} eyebrow={`${isOwner ? 'Ta clé Reveal' : 'La clé de l’agence'} ne suffit plus`} />
          <p>
            Reveal n’a pas confirmé, et Impera ne peut pas regarder si le script y est déjà sans une clé qui
            marche.
          </p>
          <KeySteps missing={creation.problem === 'missing_access'} isOwner={isOwner} />
          <div className="se-reveal__foot">
            {isOwner ? <KeyLink main={main} /> : null}
            {run('Réessayer', isOwner ? 'plain' : 'soft', 'retry', 'Essai…')}
          </div>
          {byHand}
        </>
      );
  }
}

/** « 14 h 10 » the same day, « hier à 14 h 10 », « le 12 décembre à 14 h 10 ». */
const sinceLine = (iso: string, now: Date): string => whenLine(iso, now).replace(/^aujourd’hui à /u, '');

function Head({
  view,
  eyebrow,
  byHand = false,
}: {
  view: PreparedScriptView;
  eyebrow: string;
  /** Copied by hand, it is one script there: how the key would split it says nothing of use. */
  byHand?: boolean;
}): JSX.Element {
  return (
    <div>
      <p className="nv-eyebrow">{eyebrow}</p>
      <h2 className="nv-h2">{view.content.name}</h2>
      <p className="se-note">{byHand ? `${stepsLine(view.content)}.` : shapeLine(view.content)}</p>
    </div>
  );
}

/** Its steps as Reveal will hold them: one line per branch, its text, what it sells and its price. */
function Steps({
  view,
  media,
  refused = null,
}: Pick<CardProps, 'view' | 'media'> & { readonly refused?: number | null }): JSX.Element {
  const { content } = view;
  return (
    <ol className="se-reveal__steps" aria-label="Ses étapes">
      {content.steps.flatMap((step, index) =>
        step.branches.map((branch, order) => {
          const gone = mediaGone(branch, media);
          const last = order === step.branches.length - 1;
          return (
            <li key={branch.key} className="se-reveal__step">
              <span className="se-step__num nv-num" aria-label={`Étape ${String(index + 1)}`}>
                {index + 1}
              </span>
              <div>
                <p>{branch.offerText}</p>
                {step.branches.length > 1 ? <small>{branchLine(content, branch, order)}</small> : null}
                <small>{mediaLine(branch, media)}</small>
                {gone ? (
                  <p className="se-warn">Un média de cette étape n’est plus dans son coffre Reveal.</p>
                ) : refused === index && last ? (
                  <p className="se-warn">
                    Reveal refuse cette étape : relis son texte, ses médias et son prix.
                  </p>
                ) : null}
              </div>
              <span className="se-reveal__price nv-num">{priceLabel(branch.priceMinor)}</span>
            </li>
          );
        }),
      )}
    </ol>
  );
}

function ByHand({
  creatorId,
  view,
  media,
  children,
}: Pick<CardProps, 'creatorId' | 'view' | 'media'> & { readonly children?: ReactNode }): JSX.Element {
  // Already begun by hand, with something that differs: what to correct must be seen without opening it.
  const begun = isBeingCopied(view) && copyVerdictOf(view)?.kind === 'not_recognised';
  return (
    <>
      {begun ? <p className="se-warn">{copyVerdict(view)}</p> : null}
      <Fold title="Le recopier à la main" sum="en secours">
        <div className="se-reveal__hand">
          <HandCopy creatorId={creatorId} view={view} media={media} />
          {children === undefined ? null : <div className="se-reveal__foot">{children}</div>}
        </div>
      </Fold>
    </>
  );
}

/** What to do about the key, once; Impera never asks for it here, only where the owner keeps it. */
function KeySteps({ missing, isOwner }: { missing: boolean; isOwner: boolean }): JSX.Element {
  if (!isOwner)
    return (
      <p>
        {missing
          ? 'La clé Reveal de l’agence n’a pas le droit de créer des scripts : demande au propriétaire de la changer.'
          : 'La clé Reveal de l’agence n’ouvre plus rien : demande au propriétaire de la changer.'}
      </p>
    );
  return (
    <>
      <p>
        {missing
          ? 'Ta clé Reveal n’a pas le droit de créer des scripts. À faire une seule fois :'
          : 'Reveal ne reconnaît plus ta clé. À faire une seule fois :'}
      </p>
      <ol className="se-reveal__todo">
        <li>Dans Reveal, ouvre Paramètres, puis CRM / API.</li>
        <li>
          Crée une clé avec les accès que tu as déjà, plus «&nbsp;Scripts et séquences&nbsp;» et
          «&nbsp;Création de scripts&nbsp;».
        </li>
        <li>Colle-la dans Impera, à la place de l’ancienne.</li>
      </ol>
    </>
  );
}

const KeyLink = ({ main }: { main: 'neon' | 'soft' }): JSX.Element => (
  <Link to="/reglages/ventes" className={`nv-btn nv-btn--${main} nv-btn--sm`}>
    Changer la clé
  </Link>
);

/** Before Reveal changes: what will be there, and what no fan receives. */
function Confirm({
  view,
  asking,
  onClose,
  onConfirm,
}: {
  view: PreparedScriptView;
  asking: 'create' | 'retire';
  onClose: () => void;
  onConfirm: () => void;
}): JSX.Element {
  const { name } = view.content;
  const total = revealCount(view.content);
  const replacing = view.creation?.state === 'created' && !view.creation.missing;
  const gesture = asking === 'retire' ? 'Retirer' : replacing ? 'Remplacer dans Reveal' : 'Créer dans Reveal';
  return (
    <Dialog
      title={
        asking === 'retire'
          ? `Retirer « ${name} » de Reveal ?`
          : replacing
            ? `Remplacer « ${name} » dans Reveal ?`
            : `Créer « ${name} » dans Reveal ?`
      }
      onClose={onClose}
    >
      <div className="se-dialog__body se-reveal__ask">
        {asking === 'retire' ? (
          <>
            <p>
              Plus aucun nouveau fan ne le reçoit. Un fan au milieu du script va au bout, puis Impera l’efface
              de Reveal.
            </p>
            <p className="se-note">
              Il reste prêt dans Impera. Dans Reveal, un script effacé se restaure pendant 30 jours.
            </p>
          </>
        ) : (
          <>
            <p>
              {total === 1
                ? 'Son script y est créé, avec son texte, ses médias et son prix.'
                : `Ses ${String(total)} scripts y sont créés d’un coup, avec leurs textes, leurs médias et leurs prix.`}{' '}
              Aucun fan ne reçoit rien.
            </p>
            <p className="se-note">
              {replacing
                ? 'Un fan au milieu du script finit l’ancienne version. Impera l’efface de Reveal ensuite.'
                : 'L’ordre des étapes reste dans Impera : la clé de Reveal ne permet pas de le créer.'}
            </p>
          </>
        )}
      </div>
      <div className="se-dialog__foot">
        <span />
        <div className="se-dialog__btns">
          <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className={`nv-btn nv-btn--${asking === 'retire' ? 'soft' : 'neon'} nv-btn--sm`}
            onClick={onConfirm}
          >
            {gesture}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
