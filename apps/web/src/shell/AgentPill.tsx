import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import type { JSX } from 'react';

import { pillOf } from '@/agent/mode';
import { useCreatorScope } from '@/agent/scope';
import { pillStatusLabel } from '@/agent/state';
import { useAgentMode } from '@/agent/useAgentMode';
import { useCreators } from '@/creators/api';
import { creatorsOverviewQuery } from '@/creators/overview/api';
import { useAiOutage } from '@/screens/tracking/outage';
import { outageWords } from '@/screens/tracking/view';
import { LyahMascot } from '@/shell/mascot/LyahMascot';
import { moodOf } from '@/shell/mascot/mood';
import { useLyahMascot } from '@/shell/mascot/preference';
import { useMomentary } from '@/shell/mascot/useMomentary';

/** How long a read of Reveal keeps her thinking, and a new sale keeps her smiling. */
const READ_MS = 4_000;
const SALE_MS = 9_000;

const TITLE = {
  unavailable: 'Le serveur ne répond pas : mode de Lyah inconnu. Ouvrir le Dashboard.',
  empty: 'Aucune créatrice encore : pas d’agent à suivre. Ouvrir le Dashboard.',
} as const;

/**
 * What the agent does right now, read-only, in the bar of every screen but the Dashboard. The control itself lives on
 * the Dashboard (one control, decided 17/10): the pill only opens it. It shows the server's mode only: « Injoignable »
 * when the server does not answer, « Sans créatrice » before any creator, a quiet dot while it is asked (NAV-05: the
 * word « Agent » is the pill's own, never said twice). With several creators it names the one followed (DASH-03): the
 * mode of one is not the mode of all.
 */
export function AgentPill(): JSX.Element {
  // On a creator's sheet, the pill speaks of her, not of the one the Dashboard follows (recette 05/11, PRO-28).
  const shown = useRouterState({
    select: ({ location }) => {
      const search: Record<string, unknown> = location.search;
      const { creatrice } = search;
      return location.pathname.startsWith('/creatrices') && typeof creatrice === 'string' ? creatrice : null;
    },
  });
  // Else the creator the selector is set on: one creator of context in the menu, never « Toutes » above and another
  // one below (L07-04). On « Toutes » it names the one it follows, as before.
  const { chosen } = useCreatorScope();
  const view = useAgentMode(shown ?? chosen);
  const live = view.source === 'live' ? view : null;
  const stalled = live?.stalled ?? null;
  // What runs for her, from her card (recette 27/11, PRO-15): never « Copilote » for an agent that writes nothing. A
  // reader without the list of Créatrices, or an older server, gets her mode as before.
  const overview = useQuery({ ...creatorsOverviewQuery, enabled: live !== null });
  const status = overview.data?.find((card) => card.creatorId === live?.creatorId)?.agentStatus;
  const said = live === null || live.mode === 'stop' ? null : pillStatusLabel(status);
  // No model answers (recette 27/11, A9): the pill says the outage as Suivi's banner does, from the same reading, red as
  // its dot. An Arrêt someone chose stays said by its mode.
  const aiOutage = useAiOutage(live !== null && live.mode !== 'stop');
  const modePill = pillOf(live?.mode ?? null, stalled === null);
  // The read of Reveal says itself in the bar of every screen (27/11/2026): cut in red before the outage (a cut read
  // is what the team acts on first), late in amber after it, the mode after.
  const reveal = live?.mode === 'stop' ? 'ok' : (live?.reveal ?? 'ok');
  const several = (useCreators().data?.length ?? 0) >= 2;
  const pill: {
    readonly label: string;
    readonly tone: 'ok' | 'warn' | 'bad' | 'unknown';
    readonly live: boolean;
  } =
    reveal === 'cut'
      ? { label: 'Reveal coupé', tone: 'bad', live: false }
      : aiOutage !== null
        ? // Her face (or the dot) already says who: the bar says the state alone (Design 10/12, one grammar for the
          // bar). Under a creator's name, the cause, never a word that would read as the creator's own state.
          { label: live !== null && several ? 'IA en panne' : 'Indisponible', tone: 'bad', live: false }
        : reveal === 'late'
          ? { label: 'Reveal en retard', tone: 'warn', live: false }
          : said === null
            ? modePill
            : {
                label: said,
                tone:
                  status === 'no_persona' || status === 'no_scripts' || status === 'session_expired'
                    ? 'warn'
                    : 'unknown',
                live: false,
              };
  // Her face beside the dot, when this browser asked for it (Charles, 04/12/2026): a read of Reveal makes her think
  // a few seconds, a new sale of today makes her smile; what needs someone always wins (`moodOf`).
  const withFace = useLyahMascot();
  const justRead = useMomentary(live?.lastReadAt ?? null, READ_MS);
  const justSold = useMomentary(live?.salesToday ?? null, SALE_MS);
  const mood = moodOf({
    source: view.source,
    mode: live?.mode ?? null,
    status,
    tone: pill.tone,
    justSold,
    justRead,
  });
  const dot = (
    <span className={`nv-dot${pill.tone === 'unknown' ? '' : ` nv-tone--${pill.tone}`}`} aria-hidden="true">
      {pill.live && live?.lastReadAt != null ? (
        <span key={live.lastReadAt} className="nv-rail__beat" />
      ) : null}
    </span>
  );
  const mode = view.source === 'loading' ? '…' : view.source === 'empty' ? 'Sans créatrice' : pill.label;
  const label = live !== null && several ? `${live.creatorName} · ${mode}` : mode;
  // The title keeps the mode the pill gives up to the read of Reveal.
  const modeName = live !== null && several ? `${live.creatorName} · ${modePill.label}` : modePill.label;
  const title =
    view.source === 'loading'
      ? 'Lyah : lecture en cours.'
      : view.source === 'unavailable' || view.source === 'empty'
        ? TITLE[view.source]
        : reveal === 'cut'
          ? `Lyah : ${modeName}. La lecture de Reveal est coupée : Lyah ne lit plus les fans. Voir le Dashboard.`
          : aiOutage !== null
            ? `Lyah : ${live !== null && several ? `${live.creatorName} · ` : ''}${outageWords(aiOutage, aiOutage.zone)} Voir le Dashboard.`
            : reveal === 'late'
              ? `Lyah : ${modeName}. Reveal est lu avec du retard. Voir le Dashboard.`
              : stalled !== null && live?.mode !== 'stop'
                ? `Lyah : ${label}, mais rien ne tourne : ${stalled}. Voir le Dashboard.`
                : `Lyah : ${label}. Le changer sur le Dashboard.`;
  return (
    <Link
      to="/"
      search={shown === null ? {} : { creatrice: shown }}
      className={`nv-rail__agent${live !== null && several ? ' nv-rail__agent--named' : ''}`}
      data-tone={pill.tone}
      data-urgent={reveal === 'cut' || aiOutage !== null ? 'true' : undefined}
      title={title}
      aria-label={title}
    >
      {/* Her face, when this browser asked for it, with the tone dot pinned to it: green, amber and red keep saying the
          state (Design, 04/12). Running, the dot beats once at each read of Reveal (Charles, 27/11/2026), never in a loop. */}
      {withFace ? (
        <span className="lyah-mascot-face">
          <LyahMascot mood={mood} compact calm />
          {dot}
        </span>
      ) : (
        dot
      )}
      {/* Her name above, what runs under it (recette 27/11): a long state never cuts the name to one letter. A name
          wider than the pill is cut with « … », its title keeping it whole (recette 05/11, PRO-12). */}
      {live !== null && several ? (
        <span className="nv-rail__agent-text">
          <span className="nv-rail__agent-label">{live.creatorName}</span>
          <span className="nv-rail__agent-mode">{mode}</span>
        </span>
      ) : (
        <span className="nv-rail__agent-label">{label}</span>
      )}
    </Link>
  );
}
