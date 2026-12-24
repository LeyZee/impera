import {
  LINK_DESTINATION_MAX,
  LINK_PLACEMENTS,
  LINK_USAGE_NOTE_MAX,
  REDIRECT_LINKS_MAX,
  type AgencyRedirectLink,
  type LinkPlacement,
  type LinkProposal,
} from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useMemo, useState, type JSX, type SyntheticEvent } from 'react';

import { LinkHours } from './LinkHours';
import {
  attachLink,
  detectLinks,
  linksQueryKey,
  saveRedirectLink,
  useLinkHours,
  useRedirectLinks,
  type DetectOutcome,
} from './api';
import { clicksText, hoursView, ranked } from './hours';
import { linkProblems, middleCut, PLACEMENT_LABELS, sameWords } from './model';

import { fetchLinkService } from '@/settings/link-service/api';
import { PasswordPrompt } from '@/settings/services/PasswordPrompt';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Empty, Failure } from '@/shell/states';

import './links.css';

const PLACEMENT_OPTIONS = LINK_PLACEMENTS.map((value) => ({ value, label: PLACEMENT_LABELS[value] }));

interface Draft {
  readonly name: string;
  readonly url: string;
  readonly destination: string;
  readonly placement: LinkPlacement | '';
  readonly usageNote: string;
  readonly enabled: boolean;
}

const BLANK: Draft = { name: '', url: '', destination: '', placement: '', usageNote: '', enabled: true };

const writeOf = (draft: Draft) => ({
  name: draft.name.trim(),
  url: draft.url.trim(),
  destination: draft.destination.trim(),
  placement: draft.placement === '' ? null : draft.placement,
  usageNote: draft.usageNote.trim(),
  enabled: draft.enabled,
});

/**
 * Diffusion › Sources (INS-03, ADR 0121 § 1): her clicks first, then her redirect links, the most clicked on top; a row
 * opens the link. A link is never removed: it is switched off. One that has no place yet is « à renseigner »: she does
 * not see it and nothing is counted on it.
 */
export function LinksSection({
  creatorId,
  creatorName,
  canEdit,
  now,
}: {
  creatorId: string;
  creatorName: string;
  /** The owner alone sets a link: an address decides where her readers land (ADR 0080 § 6). A manager reads. */
  canEdit: boolean;
  now?: Date;
}): JSX.Element {
  const read = useRedirectLinks(creatorId);
  const hours = useLinkHours(creatorId);
  const client = useQueryClient();
  // Read as Réglages reads it: an installation without the service offers no « Détecter ses liens » (PRO1-14).
  const service = useQuery({
    queryKey: ['settings', 'link-service'],
    queryFn: fetchLinkService,
    enabled: canEdit,
    retry: false,
  });
  const serviceOff = service.data?.state === 'off';
  const [editing, setEditing] = useState<AgencyRedirectLink | LinkProposal | 'new' | null>(null);
  /** What « Détecter ses liens » last answered; null until the owner asks. */
  const [detected, setDetected] = useState<DetectOutcome | 'busy' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const links = read.data;
  // The hour of the last reading, so that the columns move with the data and not with each render.
  const atMs = now?.getTime() ?? hours.dataUpdatedAt;
  const view = useMemo(
    () =>
      hours.data === undefined || links === undefined ? null : hoursView(hours.data, links, new Date(atMs)),
    [hours.data, links, atMs],
  );
  const refresh = (): Promise<void> => client.invalidateQueries({ queryKey: linksQueryKey(creatorId) });

  async function attach(link: AgencyRedirectLink): Promise<void> {
    setBusyId(link.id);
    setFailed(null);
    const outcome = await attachLink(creatorId, link.id);
    if (outcome.kind === 'refused') setFailed(`« ${link.name} » : ${outcome.message}`);
    await refresh();
    setBusyId(null);
  }

  if (links === undefined) {
    return read.isError ? (
      <Failure onRetry={() => void read.refetch()} />
    ) : (
      <div className="nv-plate lk-loading" aria-busy="true" aria-label="Lecture de ses liens" />
    );
  }

  const isFull = links.length >= REDIRECT_LINKS_MAX;
  const isRead = links.some((link) => link.attached);
  const byLink = view?.byLink ?? new Map<string, number>();
  const most = Math.max(1, ...byLink.values());
  const add = (
    <button
      type="button"
      // The page's one plain button stands above, on what is to settle: this one is it only where she has no link.
      className={`nv-btn ${links.length === 0 ? 'nv-btn--neon' : 'nv-btn--soft'}`}
      onClick={() => {
        setEditing('new');
      }}
    >
      Ajouter un lien
    </button>
  );
  const detect = serviceOff ? null : (
    <button
      type="button"
      className="nv-btn nv-btn--soft"
      disabled={detected === 'busy'}
      aria-busy={detected === 'busy'}
      onClick={() => {
        setDetected('busy');
        void detectLinks(creatorId).then(setDetected);
      }}
    >
      {detected === 'busy' ? 'Lecture du service…' : 'Détecter ses liens'}
    </button>
  );
  return (
    <>
      {!isRead ? null : view !== null ? (
        <LinkHours view={view} />
      ) : hours.isError ? (
        <Failure title="Ses clics ne se lisent pas." onRetry={() => void hours.refetch()} />
      ) : (
        <div className="nv-plate lk-loading" aria-busy="true" aria-label="Lecture de ses clics" />
      )}
      <section className="nv-plate lk-card" aria-label="Ses liens">
        {links.length === 0 ? (
          <Empty
            icon={<Icon name="link" size={20} />}
            title="Aucun lien pour l’instant."
            {...(canEdit
              ? {
                  action: (
                    <div className="lk-actions">
                      {add}
                      {detect}
                    </div>
                  ),
                }
              : { children: 'Seul le propriétaire ajoute un lien.' })}
          />
        ) : (
          <>
            <div className="lk-head">
              <h2 className="nv-h3 lk-title">Ses liens</h2>
              {!canEdit ? null : isFull ? (
                <p className="lk-hint">{String(REDIRECT_LINKS_MAX)} liens au plus.</p>
              ) : (
                <div className="lk-actions">
                  {detect}
                  {add}
                </div>
              )}
            </div>
            <ul className="lk-rows" aria-label="Liens de redirection">
              {ranked(links, byLink).map((link) => (
                <li key={link.id} className="lk-line">
                  <LinkRow
                    link={link}
                    clicks={link.attached && view !== null ? (byLink.get(link.id) ?? 0) : null}
                    aside={
                      link.attached || !canEdit ? null : (
                        <button
                          type="button"
                          className="nv-btn nv-btn--soft nv-btn--sm"
                          disabled={busyId === link.id}
                          aria-busy={busyId === link.id}
                          aria-label={`Compter les clics du lien « ${link.name} »`}
                          onClick={() => {
                            void attach(link);
                          }}
                        >
                          Compter ses clics
                        </button>
                      )
                    }
                    most={most}
                    onOpen={
                      canEdit
                        ? () => {
                            setEditing(link);
                          }
                        : null
                    }
                  />
                </li>
              ))}
            </ul>
            {canEdit ? null : <p className="lk-hint">Seul le propriétaire ajoute ou modifie un lien.</p>}
          </>
        )}
        {failed === null ? null : (
          <p className="ps-error" role="alert">
            {failed}
          </p>
        )}
        {canEdit && detected !== null && detected !== 'busy' ? (
          <Detected
            outcome={detected}
            creatorName={creatorName}
            links={links}
            isFull={isFull}
            onAdd={setEditing}
            onClose={() => {
              setDetected(null);
            }}
          />
        ) : null}
      </section>
      {editing === null ? null : (
        <LinkDialog
          creatorId={creatorId}
          creatorName={creatorName}
          link={editing === 'new' || 'ref' in editing ? null : editing}
          proposal={editing !== 'new' && 'ref' in editing ? editing : null}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={async () => {
            await refresh();
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

/** One of her links: its name, where it is placed, and its share of the clicks. The owner's row opens it. */
function LinkRow({
  link,
  clicks,
  most,
  aside,
  onOpen,
}: {
  link: AgencyRedirectLink;
  /** Its clicks over 24 hours; null when they are not counted. */
  clicks: number | null;
  most: number;
  /** The gesture of a line not counted yet, before the chevron. */
  aside: JSX.Element | null;
  onOpen: (() => void) | null;
}): JSX.Element {
  const place = link.placement === null ? null : PLACEMENT_LABELS[link.placement];
  const sub = [
    link.enabled ? null : 'Éteint, elle ne le voit pas',
    place === null || sameWords(link.name, place) ? null : place,
  ].filter((words) => words !== null);
  const body = (
    <>
      <span className="lk-row__words">
        <span className="lk-row__name">{link.name}</span>
        {place === null ? <span className="lk-row__todo">Endroit à renseigner</span> : null}
        {sub.length === 0 ? null : <span className="lk-row__sub">{sub.join(' · ')}</span>}
      </span>
      {clicks === null ? null : (
        <>
          <span className="lk-row__meter" aria-hidden="true">
            <span style={{ inlineSize: `${String((clicks / most) * 100)}%` }} />
          </span>
          <span className="lk-row__clicks nv-num">{clicksText(clicks)}</span>
        </>
      )}
    </>
  );
  const off = link.enabled ? undefined : 'true';
  if (onOpen === null)
    return (
      <div className="lk-row" data-off={off}>
        {body}
      </div>
    );
  // The whole line opens the link; its other gesture stands over it, a button never holds another.
  return (
    <div className="lk-row" data-off={off} data-opens="">
      <button
        type="button"
        className="lk-row__open"
        aria-label={`Ouvrir « ${link.name} »`}
        onClick={onOpen}
      />
      {body}
      {aside}
      <Icon name="next" size={16} />
    </div>
  );
}

/**
 * What the redirect service lists that she does not have yet. The account is the agency's and its list crosses
 * creators: nothing is added by itself, the owner picks hers one by one and each goes through the dialog.
 */
function Detected({
  outcome,
  creatorName,
  links,
  isFull,
  onAdd,
  onClose,
}: {
  outcome: DetectOutcome;
  creatorName: string;
  links: readonly AgencyRedirectLink[];
  isFull: boolean;
  onAdd: (proposal: LinkProposal) => void;
  onClose: () => void;
}): JSX.Element {
  if (outcome.kind === 'refused') {
    return (
      <div className="lk-found" role="alert">
        <p className="lk-found__refusal">{outcome.message}</p>
        {outcome.needsKey ? (
          <Link to="/reglages/ventes" className="nv-btn nv-btn--soft nv-btn--sm ps-self-start">
            Ouvrir Réglages › Plateformes
          </Link>
        ) : null}
      </div>
    );
  }
  // A link added since the reading leaves the list at once: her links are read again after each save.
  const kept = new Set(links.map((link) => link.url));
  const fresh = outcome.proposals.filter((one) => one.knownAs === null && !kept.has(one.url));
  const known = outcome.proposals.length - fresh.length;
  return (
    <div className="lk-found" aria-live="polite">
      <div className="lk-found__head">
        <h3 className="nv-h3 lk-title">
          {fresh.length === 0
            ? 'Rien de nouveau'
            : `${String(fresh.length)} ${fresh.length === 1 ? 'lien trouvé' : 'liens trouvés'}`}
        </h3>
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onClose}>
          Fermer
        </button>
      </div>
      <p className="lk-hint">
        {fresh.length === 0
          ? outcome.proposals.length === 0
            ? 'Le compte de l’agence n’a aucun lien pour l’instant.'
            : `Les ${String(known)} liens du compte sont déjà dans les siens.`
          : `Le compte entier de l’agence est lu : n’ajoute que ceux de ${creatorName}, puis enregistre.`}
      </p>
      {fresh.length === 0 ? null : (
        <ul className="lk-rows" aria-label="Liens trouvés dans le service">
          {fresh.map((proposal) => (
            <li key={proposal.ref} className="lk-line lk-line--found">
              <div className="lk-row__words">
                <p className="lk-row__name">{proposal.name}</p>
                <p className="lk-row__address">{middleCut(proposal.url, 48)}</p>
              </div>
              {proposal.placement === null ? null : (
                <span className="nv-tag nv-tag--declared">{PLACEMENT_LABELS[proposal.placement]}</span>
              )}
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                disabled={isFull}
                aria-label={`Ajouter le lien « ${proposal.name} »`}
                onClick={() => {
                  onAdd(proposal);
                }}
              >
                Ajouter
              </button>
            </li>
          ))}
        </ul>
      )}
      {fresh.length > 0 && known > 0 ? (
        <p className="lk-hint">
          {known === 1
            ? '1 autre est déjà dans ses liens.'
            : `${String(known)} autres sont déjà dans ses liens.`}
        </p>
      ) : null}
    </div>
  );
}

function LinkDialog({
  creatorId,
  creatorName,
  link,
  proposal = null,
  onClose,
  onSaved,
}: {
  creatorId: string;
  creatorName: string;
  link: AgencyRedirectLink | null;
  /** A link found at the service: its name, address and place prefilled, to be corrected then saved as any new link. */
  proposal?: LinkProposal | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(
    link !== null
      ? { ...link, placement: link.placement ?? '' }
      : proposal === null
        ? BLANK
        : { ...BLANK, name: proposal.name, url: proposal.url, placement: proposal.placement ?? '' },
  );
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);
  const problems = tried ? linkProblems(draft) : {};
  const set = <K extends keyof Draft>(key: K, value: Draft[K]): void => {
    setDraft((before) => ({ ...before, [key]: value }));
  };

  async function save(): Promise<void> {
    setTried(true);
    if (Object.keys(linkProblems(draft)).length > 0) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await saveRedirectLink(creatorId, link?.id ?? null, writeOf(draft));
    setBusy(false);
    if (outcome.kind === 'refused') setRefusal(outcome.message);
    else if (outcome.kind === 'reauth') setReauth(true);
    else await onSaved();
  }

  function submit(event: SyntheticEvent): void {
    event.preventDefault();
    void save();
  }

  const field = (
    key: 'name' | 'url' | 'destination' | 'usageNote',
    label: string,
    hint: string,
    props: { maxLength: number; placeholder: string; mono?: boolean; autofocus?: boolean },
  ): JSX.Element => (
    <div className="nv-field tm-field" data-invalid={problems[key] === undefined ? undefined : 'true'}>
      <label className="nv-field__label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        className={props.mono === true ? 'nv-field__control nv-glass lk-mono' : 'nv-field__control nv-glass'}
        value={draft[key]}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        autoComplete="off"
        spellCheck={key === 'url' ? false : undefined}
        inputMode={key === 'url' ? 'url' : undefined}
        aria-invalid={problems[key] !== undefined}
        aria-describedby={`${id}-${key}-hint`}
        data-autofocus={props.autofocus === true ? true : undefined}
        onChange={(event) => {
          set(key, event.target.value);
        }}
      />
      <p
        id={`${id}-${key}-hint`}
        className={problems[key] === undefined ? 'tm-hint' : 'tm-hint tm-hint--error'}
      >
        {problems[key] ?? hint}
      </p>
    </div>
  );

  return (
    <Dialog
      title={link === null ? 'Nouveau lien' : link.name}
      lead={`Ce que ${creatorName} lira dans «\u00a0Mes liens\u00a0».`}
      busy={busy}
      onClose={onClose}
    >
      <form className="tm-dialog__body" noValidate onSubmit={submit}>
        {field('name', 'Nom', 'Court, comme elle le dirait : « Story du jour ».', {
          maxLength: 60,
          placeholder: 'Story du jour',
          autofocus: true,
        })}
        {field('url', 'Adresse', 'L’adresse complète du lien de redirection.', {
          maxLength: 2048,
          placeholder: 'https://…',
          mono: true,
        })}
        {field('destination', 'Où il mène', 'Pour les posts du canal : l’endroit en mots, sans adresse.', {
          maxLength: LINK_DESTINATION_MAX,
          placeholder: 'mon Reveal, mon live ce soir 21 h…',
        })}
        <div className="nv-field tm-field">
          <label className="nv-field__label" htmlFor={`${id}-placement`}>
            Où il est posé
          </label>
          <Select
            id={`${id}-placement`}
            value={draft.placement}
            options={PLACEMENT_OPTIONS}
            placeholder="À renseigner"
            describedBy={`${id}-placement-hint`}
            onChange={(value) => {
              set('placement', value);
            }}
          />
          <p id={`${id}-placement-hint`} className="tm-hint">
            Sans endroit, elle ne le voit pas et rien n’est compté dessus.
          </p>
        </div>
        {field('usageNote', 'Phrase d’usage', 'À quoi il sert et quand le coller, sans adresse.', {
          maxLength: LINK_USAGE_NOTE_MAX,
          placeholder: 'À coller dans ta story du jour',
        })}
        <label className="lk-shown" htmlFor={`${id}-enabled`}>
          <span>
            Allumé
            <span className="lk-hint">Éteint, elle ne le voit plus.</span>
          </span>
          <input
            id={`${id}-enabled`}
            type="checkbox"
            role="switch"
            className="nv-switch"
            checked={draft.enabled}
            aria-label="Allumé"
            onChange={(event) => {
              set('enabled', event.target.checked);
            }}
          />
        </label>
        {refusal === null ? null : (
          <p className="tm-hint tm-hint--error" role="alert">
            {refusal}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="nv-btn nv-btn--neon" disabled={busy} aria-busy={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
      {reauth ? (
        <PasswordPrompt
          lead="Pour changer un de ses liens, confirme ton mot de passe et ton code."
          onConfirmed={() => {
            setReauth(false);
            void save();
          }}
          onCancel={() => {
            setReauth(false);
          }}
        />
      ) : null}
    </Dialog>
  );
}
