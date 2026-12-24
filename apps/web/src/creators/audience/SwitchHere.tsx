import type { CreatorId } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { CutDialog } from '@/agent/AgentSwitch';
import type { AgentState } from '@/agent/state';
import { useAgentModeWriter } from '@/agent/write';
import { useCreatorsOverview } from '@/creators/overview/api';
import { AutomaticConfirm } from '@/screens/dashboard/AutomaticConfirm';

const RUNNING: ReadonlySet<AgentState['kind']> = new Set(['on', 'out', 'no_scripts', 'outage', 'expired']);

/**
 * « Couper maintenant » or « Rallumer », the head's own setting, on a phone alone: there the head of the tab is hidden
 * behind the section being read. Nothing while her state is unknown, or held by the agency's stop.
 */
export function SwitchHere({
  creatorId,
  creatorName,
  agent,
}: {
  creatorId: CreatorId;
  creatorName: string;
  agent: AgentState | null;
}): JSX.Element | null {
  const overview = useCreatorsOverview();
  const writer = useAgentModeWriter(creatorId, overview.dataUpdatedAt);
  const [cutting, setCutting] = useState(false);
  const resumesAs = overview.data?.find((one) => one.creatorId === creatorId)?.resumesAs;
  if (agent === null) return null;
  const isStopped = agent.kind === 'off' || agent.kind === 'paused';
  if (!RUNNING.has(agent.kind) && !(isStopped && resumesAs !== undefined)) return null;
  return (
    <div className="au-here">
      <button
        type="button"
        className={`nv-btn nv-btn--soft ${isStopped ? '' : 'nv-btn--destructive'}`}
        disabled={writer.pending}
        onClick={() => {
          if (isStopped && resumesAs !== undefined) writer.setMode(resumesAs);
          else setCutting(true);
        }}
      >
        {isStopped ? 'Rallumer Lyah' : 'Couper maintenant'}
      </button>
      {writer.notice === null ? null : (
        <p className="au-notice" data-bad role="alert">
          {writer.notice}
        </p>
      )}
      {cutting ? (
        <CutDialog
          creatorName={creatorName}
          onCancel={() => {
            setCutting(false);
          }}
          onConfirm={() => {
            setCutting(false);
            writer.setMode('stop');
          }}
        />
      ) : null}
      {writer.asking ? (
        <AutomaticConfirm
          creatorName={creatorName}
          onConfirmed={writer.confirmed}
          onCancel={writer.cancelled}
        />
      ) : null}
    </div>
  );
}
