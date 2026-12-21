import type { CreatorId } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX, type ReactNode } from 'react';

import { CopilotSection } from '../copilot/CopilotSection';
import { FanTiersSection } from '../fan-tiers/FanTiersSection';
import { HoursSection } from '../hours/HoursSection';
import { MeetingTiersSection } from '../meeting-tiers/MeetingTiersSection';
import { PersonaSection, type AgentBlocks } from '../persona/PersonaSection';
import { CodeTag, Fold } from '../persona/fields';
import { hasChange, type TabId } from '../persona/model';
import { STRATEGIES_LEAD } from '../persona/tabs';
import { ScriptTextsSection } from '../script-texts/ScriptTextsSection';
import { Sections, useSection, type SectionItem } from '../sections/Sections';

import './lyah.css';

interface LyahGroup extends SectionItem {
  /** Applied by the code to the letter: « Règle stricte » beside the title. */
  readonly code?: boolean;
  readonly lead?: ReactNode;
  /** Saved at once, outside her versions: their head would only add a second « Enregistrer » there. */
  readonly apart?: boolean;
  /** The parts of her versioned settings it holds, to say where changes wait. */
  readonly holds?: readonly string[];
}

/** The groups of the tab, in the order of a conversation (maquette validée le 10/12, « ok maquette onglets »). */
export const LYAH_GROUPS: readonly LyahGroup[] = [
  {
    id: 'lyah-quand',
    label: 'Quand elle répond',
    short: 'Quand',
    apart: true,
    lead: 'Ses heures, cette semaine. S’enregistre ici, hors des versions de sa persona.',
  },
  {
    id: 'lyah-vente',
    label: 'Vers la vente',
    short: 'Vente',
    code: true,
    lead: STRATEGIES_LEAD,
    holds: ['agent.strategies', 'agent.objection_replies'],
  },
  { id: 'lyah-relances', label: 'Relances', short: 'Relances', code: true, holds: ['agent.follow_ups'] },
  { id: 'lyah-ecrit', label: 'Comment elle écrit', short: 'Écriture', code: true, holds: ['agent.behavior'] },
  {
    id: 'lyah-fan',
    label: 'Selon le fan',
    short: 'Selon le fan',
    apart: true,
    lead: 'Ce qui change selon ce qu’il a dépensé et depuis quand il est là. S’enregistre ici, hors des versions de sa persona.',
  },
  {
    id: 'lyah-limites',
    label: 'Ses limites',
    short: 'Limites',
    code: true,
    holds: ['agent.rules', 'agent.notifications'],
  },
  {
    id: 'lyah-chatteurs',
    label: 'Pour les chatteurs',
    short: 'Chatteurs',
    apart: true,
    lead: 'Ce que l’extension montre à côté de Reveal. Enregistré tout de suite, hors des versions de sa persona.',
  },
];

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
  const [changed, setChanged] = useState<readonly string[]>([]);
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
  const shown = LYAH_GROUPS.find((group) => group.id === current);
  // Where changes wait, said on the list: what is typed in a group stays when another one is read.
  const unsaved = LYAH_GROUPS.filter(
    (group) =>
      (group.id === 'lyah-quand' && hoursDirty) ||
      (group.holds ?? []).some((part) => hasChange(changed, part)),
  ).map((group) => group.id);

  const layout = (blocks: AgentBlocks): ReactNode => (
    <>
      <header className="ly-group__head">
        <h2 className="nv-h2 ly-group__title" id="lyah-title">
          {shown?.label}
          {shown?.code === true ? <CodeTag /> : null}
        </h2>
        {shown?.lead === undefined ? null : <p className="ly-group__lead">{shown.lead}</p>}
      </header>
      {/* Kept mounted: changes waiting in her version bring it back wherever one is. */}
      <div className="ly-version" hidden={shown?.apart === true && !personaDirty}>
        {blocks.head}
      </div>
      <Group current={current} id="lyah-quand">
        <HoursSection creatorId={creatorId} creatorName={creatorName} onDirty={markHours} />
      </Group>
      <Group current={current} id="lyah-vente">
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
      <Group current={current} id="lyah-relances">
        <div className="nv-plate ps-panel">{blocks.followUps}</div>
      </Group>
      <Group current={current} id="lyah-ecrit">
        <div className="nv-plate ps-panel">{blocks.behavior}</div>
      </Group>
      <Group current={current} id="lyah-fan">
        <FanTiersSection creatorId={creatorId} />
        <MeetingTiersSection creatorId={creatorId} />
      </Group>
      <Group current={current} id="lyah-limites">
        <div className="nv-plate ps-panel">
          {blocks.rules}
          {blocks.keywords}
        </div>
      </Group>
      <Group current={current} id="lyah-chatteurs">
        <CopilotSection creatorId={creatorId} creatorName={creatorName} />
      </Group>
    </>
  );

  return (
    <Sections items={LYAH_GROUPS} label="Dans cet onglet" current={current} unsaved={unsaved} onPick={pick}>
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
        onChanged={setChanged}
        onReveal={pick}
      />
    </Sections>
  );
}

/** The cards of a group, hidden, never unmounted, while another one shows. */
function Group({ id, current, children }: { id: string; current: string; children: ReactNode }): JSX.Element {
  return (
    <section className="ly-group" id={id} aria-labelledby="lyah-title" hidden={id !== current}>
      {children}
    </section>
  );
}
