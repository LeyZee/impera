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

import { SectionNav, type NavGroup } from './SectionNav';
import './lyah.css';

/** The groups of the tab, in the order of a conversation (maquette validée le 10/12, « ok maquette onglets »). */
export const LYAH_GROUPS: readonly NavGroup[] = [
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

  const layout = (blocks: AgentBlocks): ReactNode => (
    <div className="ly-groups">
      <Group
        id="lyah-quand"
        lead="Ses heures, cette semaine. S’enregistre ici, hors des versions de sa persona."
      >
        <HoursSection creatorId={creatorId} creatorName={creatorName} onDirty={markHours} />
      </Group>
      <Group id="lyah-vente" code lead={STRATEGIES_LEAD}>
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
      <Group id="lyah-relances" code>
        <div className="nv-plate ps-panel">{blocks.followUps}</div>
      </Group>
      <Group id="lyah-ecrit" code>
        <div className="nv-plate ps-panel">{blocks.behavior}</div>
      </Group>
      <Group
        id="lyah-fan"
        lead="Ce qui change selon ce qu’il a dépensé et depuis quand il est là. S’enregistre ici, hors des versions de sa persona."
      >
        <FanTiersSection creatorId={creatorId} />
        <MeetingTiersSection creatorId={creatorId} />
      </Group>
      <Group id="lyah-limites" code>
        <div className="nv-plate ps-panel">
          {blocks.rules}
          {blocks.keywords}
        </div>
      </Group>
      <Group
        id="lyah-chatteurs"
        lead="Ce que l’extension montre à côté de Reveal. Enregistré tout de suite, hors des versions de sa persona."
      >
        <CopilotSection creatorId={creatorId} creatorName={creatorName} />
      </Group>
    </div>
  );

  return (
    <div className="ly-tab">
      <SectionNav groups={LYAH_GROUPS} label="Dans cet onglet" />
      <div className="ly-tab__body">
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
        />
      </div>
    </div>
  );
}

/** A group of the tab: its title (the target of « Dans cet onglet »), what it is, then its cards. */
function Group({
  id,
  code = false,
  lead,
  children,
}: {
  id: string;
  code?: boolean;
  lead?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="ly-group" id={id} aria-labelledby={`${id}-title`}>
      <div className="ly-group__head">
        <h2 className="nv-h2 ly-group__title" id={`${id}-title`} tabIndex={-1}>
          {labelOf(id)}
          {code ? <CodeTag /> : null}
        </h2>
        {lead === undefined ? null : <p className="ly-group__lead">{lead}</p>}
      </div>
      {children}
    </section>
  );
}
