import type { CreatorId } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX, type ReactNode } from 'react';

import { CopilotSection } from '../copilot/CopilotSection';
import { FanTiersSection } from '../fan-tiers/FanTiersSection';
import { HoursSection } from '../hours/HoursSection';
import { MeetingTiersSection } from '../meeting-tiers/MeetingTiersSection';
import { PersonaSection, type AgentBlocks } from '../persona/PersonaSection';
import { CodeTag, Fold } from '../persona/fields';
import type { TabId } from '../persona/model';
import { STRATEGIES_LEAD } from '../persona/tabs';
import { ScriptTextsSection } from '../script-texts/ScriptTextsSection';
import { Sections, useSection, type SectionItem } from '../sections/Sections';

import './lyah.css';

/** The groups of the tab, in the order of a conversation (maquette validée le 10/12, « ok maquette onglets »). */
export const LYAH_GROUPS: readonly SectionItem[] = [
  { id: 'lyah-quand', label: 'Quand elle répond', short: 'Quand' },
  { id: 'lyah-vente', label: 'Vers la vente', short: 'Vente' },
  { id: 'lyah-relances', label: 'Relances', short: 'Relances' },
  { id: 'lyah-ecrit', label: 'Comment elle écrit', short: 'Écriture' },
  { id: 'lyah-fan', label: 'Selon le fan', short: 'Selon le fan' },
  { id: 'lyah-limites', label: 'Ses limites', short: 'Limites' },
  { id: 'lyah-chatteurs', label: 'Pour les chatteurs', short: 'Chatteurs' },
];

const labelOf = (id: string): string => LYAH_GROUPS.find((group) => group.id === id)?.label ?? id;

/**
 * Créatrices › sa fiche › Lyah, the owner's alone: everything Lyah applies for her, in seven groups, since the audit des
 * onglets (10/12). Before, it lay in three places: this tab (copilot, hours), « Réglages de Lyah » under Persona and
 * four cards of Compte. Each group says how it is saved: with her persona, as a new version (sales, follow-ups, how
 * she writes, her limits), or at once (her hours, the texts of the scripts, by fan, for the chatters).
 */
export function LyahTab({
  creatorId,
  creatorName,
  timezone,
  onDirty,
  onElsewhere,
}: {
  creatorId: CreatorId;
  creatorName: string;
  timezone: string;
  /** Told whether her persona or her hours hold changes not saved. Must be stable. */
  onDirty: (dirty: boolean) => void;
  /** A field to fix lives in her sheet: the page opens Persona. */
  onElsewhere: (part: TabId) => void;
}): JSX.Element {
  const [personaDirty, setPersonaDirty] = useState(false);
  const [hoursDirty, setHoursDirty] = useState(false);
  const markPersona = useCallback((now: boolean) => {
    setPersonaDirty(now);
  }, []);
  const markHours = useCallback((now: boolean) => {
    setHoursDirty(now);
  }, []);
  const dirty = personaDirty || hoursDirty;
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  const [current, pick] = useSection(LYAH_GROUPS);

  const layout = (blocks: AgentBlocks): ReactNode => (
    <>
      <Group
        current={current}
        id="lyah-quand"
        lead="Ses heures, cette semaine. S’enregistre ici, hors des versions de sa persona."
      >
        <HoursSection creatorId={creatorId} creatorName={creatorName} onDirty={markHours} />
      </Group>
      <Group current={current} id="lyah-vente" code lead={STRATEGIES_LEAD}>
        <div className="nv-plate ps-panel ly-folds">
          {blocks.strategy('kyc')}
          {blocks.strategy('sexualization')}
          {blocks.strategy('script_launch')}
          {blocks.strategy('post_offer')}
          {blocks.objections === null ? null : (
            <Fold title="Réponses aux objections de prix" summary="Toi seul les vois">
              {blocks.objections}
            </Fold>
          )}
        </div>
        <p className="ly-saved">Textes des scripts : s’enregistre ici, hors des versions de sa persona.</p>
        <ScriptTextsSection creatorId={creatorId} />
      </Group>
      <Group current={current} id="lyah-relances" code>
        <div className="nv-plate ps-panel">{blocks.followUps}</div>
      </Group>
      <Group current={current} id="lyah-ecrit" code>
        <div className="nv-plate ps-panel">{blocks.behavior}</div>
      </Group>
      <Group
        current={current}
        id="lyah-fan"
        lead="Ce qui change selon ce qu’il a dépensé et depuis quand il est là. S’enregistre ici, hors des versions de sa persona."
      >
        <FanTiersSection creatorId={creatorId} />
        <MeetingTiersSection creatorId={creatorId} />
      </Group>
      <Group current={current} id="lyah-limites" code>
        <div className="nv-plate ps-panel">
          {blocks.rules}
          {blocks.keywords}
        </div>
      </Group>
      <Group
        current={current}
        id="lyah-chatteurs"
        lead="Ce que l’extension montre à côté de Reveal. Enregistré tout de suite, hors des versions de sa persona."
      >
        <CopilotSection creatorId={creatorId} creatorName={creatorName} />
      </Group>
    </>
  );

  return (
    <Sections
      items={LYAH_GROUPS}
      label="Dans cet onglet"
      current={current}
      unsaved={hoursDirty ? HOURS : NONE}
      onPick={pick}
    >
      <div className={APART.has(current) && !personaDirty ? 'ly-body ly-body--apart' : 'ly-body'}>
        <p className="ly-legend">
          <CodeTag /> le code l’applique à la lettre, quoi que Lyah écrive ; ce n’est jamais laissé au modèle.
        </p>
        <PersonaSection
          part="agent"
          agentLayout={layout}
          onElsewhere={onElsewhere}
          creatorId={creatorId}
          canSave
          isOwner
          creatorName={creatorName}
          timezone={timezone}
          onDirty={markPersona}
          onReveal={pick}
        />
      </div>
    </Sections>
  );
}

/** Her hours are saved apart: their section says when they wait. What waits in her persona, its head says. */
const HOURS: readonly string[] = ['lyah-quand'];
const NONE: readonly string[] = [];
/** What saves at once, outside her versions: the head of her versions would only add a second « Enregistrer » there. */
const APART: ReadonlySet<string> = new Set(['lyah-quand', 'lyah-fan', 'lyah-chatteurs']);

/** A group of the tab: its title, what it is, then its cards. Hidden, never unmounted, while another one shows. */
function Group({
  id,
  current,
  code = false,
  lead,
  children,
}: {
  id: string;
  current: string;
  code?: boolean;
  lead?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="ly-group" id={id} aria-labelledby={`${id}-title`} hidden={id !== current}>
      <div className="ly-group__head">
        <h2 className="nv-h2 ly-group__title" id={`${id}-title`}>
          {labelOf(id)}
          {code ? <CodeTag /> : null}
        </h2>
        {lead === undefined ? null : <p className="ly-group__lead">{lead}</p>}
      </div>
      {children}
    </section>
  );
}
