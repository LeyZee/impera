import type {
  AgentAudienceChoice,
  AgentAudiencePreview,
  AgentAudienceView,
  CreatorId,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { Segment } from '../persona/fields';
import { useSaveTone } from '../save-tone';

import { EntrustDialog } from './EntrustDialog';
import { NeverThem } from './NeverThem';
import { StopCard } from './StopCard';
import { SwitchHere } from './SwitchHere';
import { askRead, audienceKey, saveAudience, useAudience, useAudiencePreview } from './api';
import {
  choiceOf,
  fansWords,
  headline,
  isOld,
  neverRead,
  readWords,
  restWords,
  sameChoice,
  soldWords,
} from './model';

import './audience.css';

import type { AgentState } from '@/agent/state';
import { useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Icon } from '@/shell/Icon';
import { Switch } from '@/shell/Switch';
import { useFloatingTip } from '@/shell/figures/tip';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

export const AUDIENCE_LEAD = 'Pour donner des fans à Lyah, confirme ton mot de passe et ton code.';
const NOT_SAVED = 'Pas enregistré : réessaie dans un instant.';
const LISTS_CHANGED = 'Tes listes ont changé dans Reveal : relis-les ci-dessous, puis enregistre.';

/**
 * Créatrices › sa fiche › Lyah › « Avec qui elle parle » (ADR 0209, « ok maquette » du 24/12), the owner's alone: the
 * lists she already keeps on Reveal, ticked or not, when the agent stops by itself, and the fans never entrusted.
 */
export function AudienceSection({
  creatorId,
  creatorName,
  timezone,
  agent,
  onDirty,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
  /** How she is now: cut, her fans are with the chatters; running, she can be cut from here on a phone. */
  agent: AgentState | null;
  /** Told whether groups are ticked and not saved. Must be stable. */
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const read = useAudience(creatorId);
  if (read.data === undefined)
    return read.isError ? (
      <Failure onRetry={() => void read.refetch()} />
    ) : (
      <Skeleton>
        <SkeletonCard />
      </Skeleton>
    );
  return (
    <>
      <WhoCard
        // Read again with other lists: the ticks not saved start again from what the server now has.
        key={read.data.lists.map((list) => list.id).join()}
        creatorId={creatorId}
        timezone={timezone}
        view={read.data}
        creatorName={creatorName}
        agent={agent}
        onDirty={onDirty}
      />
      <StopCard
        creatorId={creatorId}
        creatorName={creatorName}
        stopAfter={read.data.stopAfter}
        agent={agent}
      />
      <NeverThem creatorId={creatorId} timezone={timezone} excluded={read.data.excluded} />
    </>
  );
}

function WhoCard({
  creatorId,
  timezone,
  view,
  creatorName,
  agent,
  onDirty,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
  view: AgentAudienceView;
  agent: AgentState | null;
  onDirty: (dirty: boolean) => void;
}): JSX.Element {
  const isCut = agent?.kind === 'off';
  const client = useQueryClient();
  const saveTone = useSaveTone();
  const confirm = useConfirmAgain();
  const stored = choiceOf(view);
  const [draft, setDraft] = useState<AgentAudienceChoice>(stored);
  const [asking, setAsking] = useState<'choice' | 'rest' | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ readonly text: string; readonly bad: boolean } | null>(null);
  const changed = !sameChoice(draft, stored);
  // A small start is previewed too: « Confier le reste » says how many are left.
  const preview = useAudiencePreview(creatorId, draft, changed || view.waiting !== null);
  const next: AgentAudiencePreview | null = changed && preview.data !== undefined ? preview.data : null;
  useEffect(() => {
    onDirty(changed);
  }, [changed, onDirty]);
  useEffect(
    () => () => {
      onDirty(false);
    },
    [onDirty],
  );

  const edit = (choice: Partial<AgentAudienceChoice>): void => {
    setDraft({ ...draft, ...choice });
    setNotice(null);
  };

  async function save(startWith: number | null): Promise<void> {
    setSaving(true);
    setNotice(null);
    const outcome = await saveAudience(creatorId, { ...draft, startWith });
    setSaving(false);
    if (outcome.kind === 'reauth') {
      confirm.ask(() => {
        void save(startWith);
      });
      return;
    }
    setAsking(null);
    if (outcome.kind === 'ok') {
      client.setQueryData(audienceKey(creatorId), outcome.view);
      setDraft(choiceOf(outcome.view));
      setNotice({ text: 'Enregistré.', bad: false });
      // The fans' own lines (« Lyah lui répond ») follow the choice.
      void client.invalidateQueries({ queryKey: audienceKey(creatorId) });
      return;
    }
    setNotice({ text: outcome.kind === 'lists_changed' ? LISTS_CHANGED : NOT_SAVED, bad: true });
    if (outcome.kind === 'lists_changed')
      await client.invalidateQueries({ queryKey: audienceKey(creatorId) });
  }

  const reread = async (): Promise<void> => {
    const outcome = await askRead(creatorId);
    if (outcome.kind === 'ok') client.setQueryData(audienceKey(creatorId), outcome.view);
    else setNotice({ text: 'La lecture n’a pas été demandée : réessaie dans un instant.', bad: true });
  };

  const held = next?.held ?? view.held;
  const total = next?.total ?? view.total;
  const waiting = changed ? null : view.waiting;
  const foot = [
    ...(draft.everyone
      ? []
      : [
          'Un fan passe dans une liste décochée : Lyah finit la conversation, puis un chatteur prend la suite.',
        ]),
    ...(waiting === null ? [] : ['Un nouveau venu va aux chatteurs, jusqu’à « Confier le reste ».']),
  ].join(' ');
  const prompt = confirm.prompt({ lead: AUDIENCE_LEAD, layout: 'inline', onBusyChange: setSaving });

  return (
    <section className="nv-plate nv-plate--pad au-card" aria-label="Ses fans">
      <div className="au-answer" aria-live="polite">
        {isCut ? (
          <>
            <p className="au-answer__big">{fansWords(view.held)} reviennent aux chatteurs</p>
            <p className="au-quiet">
              {view.everyone ? '' : 'Tes listes restent cochées. '}Rien ne part tant que tu ne rallumes pas
              Lyah.
            </p>
            <SwitchHere creatorId={creatorId} creatorName={creatorName} agent={agent} />
          </>
        ) : waiting === null ? (
          <>
            <p className="au-answer__big">{headline(held, next !== null)}</p>
            <p className="au-quiet">{restWords(held, total, view.excluded.length)}</p>
          </>
        ) : (
          <>
            <p className="au-answer__big">
              {headline(held)} sur {(held + waiting).toLocaleString('fr-FR')}
            </p>
            <div className="au-part">
              <p className="au-quiet">
                {waiting === 1
                  ? 'L’autre reste aux chatteurs'
                  : `Les ${waiting.toLocaleString('fr-FR')} autres restent aux chatteurs`}
              </p>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={saving || preview.data === undefined || waiting === 0}
                onClick={() => {
                  setAsking('rest');
                }}
              >
                Confier le reste
              </button>
            </div>
          </>
        )}
        {next === null ? null : <p className="au-quiet">Pas encore enregistré</p>}
      </div>

      <ReadState view={view} onReread={() => void reread()} />

      <div className="au-seg">
        <Segment
          label="Quels fans"
          options={[
            { value: 'lists', label: 'Listes choisies' },
            { value: 'everyone', label: 'Tout le monde' },
          ]}
          value={draft.everyone ? 'everyone' : 'lists'}
          onChange={(value) => {
            edit({ everyone: value === 'everyone' });
          }}
        />
      </div>

      {neverRead(view) ? (
        draft.everyone ? (
          <p className="au-quiet">Futurs abonnés compris.</p>
        ) : null
      ) : (
        <>
          {draft.everyone ? (
            <details className="nv-disclosure nv-disclosure--flush au-groups">
              <summary>Toutes tes listes et les futurs abonnés. Voir les groupes</summary>
              <Groups view={view} timezone={timezone} draft={draft} disabled={saving} />
            </details>
          ) : (
            <Groups view={view} timezone={timezone} draft={draft} disabled={saving} onEdit={edit} />
          )}
        </>
      )}

      <div className="au-foot">
        {foot === '' ? null : <p className="au-quiet">{foot}</p>}
        {asking === null && prompt !== null ? null : (
          <button
            type="button"
            className={`nv-btn ${changed ? saveTone : 'nv-btn--soft'}`}
            data-idle={changed ? undefined : true}
            disabled={!changed || saving || next === null || preview.isPlaceholderData}
            aria-busy={saving}
            onClick={() => {
              if (next === null) return;
              if (next.in === 0 && next.out === 0) void save(null);
              else setAsking('choice');
            }}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        )}
      </div>
      {asking === null ? prompt : null}
      {changed && preview.isError ? (
        <Failure inline onRetry={() => void preview.refetch()}>
          Le nombre de fans ne se lit pas, rien n’est enregistré.
        </Failure>
      ) : null}
      {notice === null ? null : (
        <p className="au-notice" data-bad={notice.bad || undefined} role={notice.bad ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}
      {asking !== null && preview.data !== undefined ? (
        <EntrustDialog
          key={[preview.data.in, preview.data.out, preview.data.held].join('-')}
          moves={preview.data}
          isRest={asking === 'rest'}
          busy={saving}
          prompt={prompt}
          onSave={(startWith) => void save(startWith)}
          onClose={() => {
            confirm.cancel();
            setAsking(null);
          }}
        />
      ) : null}
    </section>
  );
}

/** What is wrong with the read of her lists, and its gesture: never read, old, or a list gone from Reveal. */
function ReadState({
  view,
  onReread,
}: {
  view: AgentAudienceView;
  onReread: () => void;
}): JSX.Element | null {
  const act = view.sessionExpired ? (
    <Link to="/aide/reveal" className="nv-btn nv-btn--soft">
      Lancer la Sync
    </Link>
  ) : view.readAsked ? (
    <span className="au-quiet" role="status">
      Lecture demandée, une minute ou deux.
    </span>
  ) : (
    <button type="button" className="nv-btn nv-btn--soft" onClick={onReread}>
      {view.readAt === null && !view.unmatched ? 'Lire les listes Reveal' : 'Relire'}
    </button>
  );
  if (view.readAt === null)
    return (
      <div className="au-warn">
        <Icon name="warning" />
        <p>
          {view.unmatched
            ? 'Impera ne reconnaît aucun de tes fans dans tes listes Reveal. Par sécurité, elles ne confient personne à Lyah.'
            : 'Impera n’a pas encore lu tes listes Reveal.'}
        </p>
        {act}
      </div>
    );
  return (
    <>
      {view.unmatched ? (
        <div className="au-warn">
          <Icon name="warning" />
          <p>La dernière lecture n’a reconnu aucun de tes fans : Impera garde tes listes d’avant.</p>
          {act}
        </div>
      ) : isOld(view.readAt, new Date()) ? (
        <div className="au-warn">
          <Icon name="warning" />
          <p>Tes listes datent un peu. Un fan qui a changé de liste depuis n’est pas à jour.</p>
          {act}
        </div>
      ) : null}
      {view.goneLists.map((list) => (
        <div className="au-warn" key={list.id}>
          <Icon name="warning" />
          <p>
            « {list.name} » n’existe plus dans Reveal.{' '}
            {list.fans === 1 ? 'Son fan est revenu' : `Ses ${fansWords(list.fans)} sont revenus`} aux
            chatteurs, sauf s’ils sont dans une autre liste cochée.
          </p>
        </div>
      ))}
    </>
  );
}

/** Her lists, then the fans of none: what each holds, what Lyah sold there this month, and its switch. */
function Groups({
  view,
  timezone,
  draft,
  disabled,
  onEdit,
}: {
  view: AgentAudienceView;
  timezone: string;
  draft: AgentAudienceChoice;
  disabled: boolean;
  /** Without it, the groups are read, never ticked (« Tout le monde »). */
  onEdit?: (choice: Partial<AgentAudienceChoice>) => void;
}): JSX.Element {
  const tip = useFloatingTip();
  const groups = [
    ...view.lists.map((list) => ({
      ...list,
      detail: `${fansWords(list.fans)}, ${list.kind === 'automatic' ? 'automatique' : 'à la main'}`,
      ticked: draft.listIds.includes(list.id),
      set: (on: boolean) => ({
        listIds: on ? [...draft.listIds, list.id] : draft.listIds.filter((id) => id !== list.id),
      }),
    })),
    {
      ...view.noList,
      id: 'none',
      name: 'Dans aucune liste',
      detail: `${fansWords(view.noList.fans)}, surtout de nouveaux abonnés`,
      ticked: draft.noList,
      set: (on: boolean) => ({ noList: on }),
    },
  ];
  const isSelling = groups.some((group) => soldWords(group.soldMinor) !== null);
  return (
    <div>
      <p className="au-listhead">
        <span>
          <span className="au-listhead__what">Tes listes Reveal, </span>
          {view.readAt === null ? '' : `lues ${readWords(view.readAt, timezone, new Date())}`}
        </span>
        {isSelling ? <span>Vendu ce mois-ci</span> : null}
      </p>
      <ul className="au-list">
        {groups.map((group) => {
          const sold = soldWords(group.soldMinor);
          return (
            <li key={group.id} className="au-row">
              <div className="au-row__words">
                <p className="au-row__name">{group.name}</p>
                <p className="au-row__detail nv-num">{group.detail}</p>
              </div>
              {sold === null ? null : (
                <span
                  className="au-row__sold nv-num"
                  tabIndex={0}
                  {...tip.bind(
                    {
                      title: `${fansWords(group.replied)} sur ${group.fans.toLocaleString('fr-FR')}`,
                      text: group.replied > 1 ? 'lui ont répondu ce mois-ci.' : 'lui a répondu ce mois-ci.',
                      aside: 'Un fan présent dans deux listes compte dans les deux.',
                    },
                    { around: true, still: true },
                  )}
                >
                  {sold}
                </span>
              )}
              {onEdit === undefined ? null : (
                <Switch
                  label={`Lyah parle à la liste ${group.name}`}
                  checked={group.ticked}
                  disabled={disabled}
                  onChange={(on) => {
                    onEdit(group.set(on));
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {tip.element}
    </div>
  );
}
