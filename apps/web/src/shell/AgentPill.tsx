import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import type { JSX } from 'react';

import { pillOf } from '@/agent/mode';
import { useCreatorScope } from '@/agent/scope';
import { pillStatusLabel, RELAYED_LABEL } from '@/agent/state';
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
/** What the pill and the Lyah row of the menu both say: one reading, two places. */
function useLyahState(): {
  readonly shown: string | null;
  readonly pill: {
    readonly label: string;
    readonly tone: 'ok' | 'warn' | 'bad' | 'unknown';
    readonly live: boolean;
  };
  readonly named: string | null;
  readonly mode: string;
  readonly label: string;
  readonly title: string;
  readonly urgent: boolean;
  readonly withFace: boolean;
  readonly mood: ReturnType<typeof moodOf>;
  readonly restingMood: ReturnType<typeof moodOf>;
  readonly lastReadAt: string | null;
  /** Her state in a word or two, for the menu's single line: the reason why she waits is on the Lyah screen. */
  readonly brief: string;
  /** A creator is chosen in the selector right above (or shown on her sheet): her name needs no repeating. */
  readonly scoped: boolean;
} {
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
    reveal === 'cut' || reveal === 'expired'
      ? { label: reveal === 'cut' ? 'Reveal coupé' : 'Session expirée', tone: 'bad', live: false }
      : reveal === 'relayed'
        ? { label: RELAYED_LABEL, tone: 'warn', live: false }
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
  const settled = { source: view.source, mode: live?.mode ?? null, status, tone: pill.tone };
  const mood = moodOf({ ...settled, justSold, justRead });
  // At rest, her face changes with the state only: never a read or a sale (Design 10/12, the menu's row).
  const restingMood = moodOf({ ...settled, justSold: false, justRead: false });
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
          ? `Lyah : ${modeName}. La lecture de Reveal est coupée : Lyah ne répond plus aux fans. Ouvrir le détail.`
          : reveal === 'expired'
            ? `Lyah : ${modeName}. Session Reveal expirée : Lyah ne répond plus aux fans. Ouvrir le détail.`
            : reveal === 'relayed'
              ? `Lyah : ${modeName}. Session Reveal expirée : les réponses validées partent par la clé, Lyah n’envoie plus seule. Ouvrir le détail.`
              : aiOutage !== null
                ? `Lyah : ${live !== null && several ? `${live.creatorName} · ` : ''}${outageWords(aiOutage, aiOutage.zone)}. Ouvrir le détail.`
                : reveal === 'late'
                  ? `Lyah : ${modeName}. Reveal est lu avec du retard. Ouvrir le détail.`
                  : stalled !== null && live?.mode !== 'stop'
                    ? `Lyah : ${label}, mais rien ne tourne : ${stalled}. Ouvrir le détail.`
                    : `Lyah : ${label}. Ouvrir pour le changer.`;
  return {
    shown,
    pill,
    named: live !== null && several ? live.creatorName : null,
    mode,
    label,
    title,
    urgent: reveal === 'cut' || reveal === 'expired' || aiOutage !== null,
    withFace,
    mood,
    restingMood,
    brief: pill.label === said && (status === 'no_persona' || status === 'no_scripts') ? 'en attente' : mode,
    scoped: (shown ?? chosen) !== null,
    lastReadAt: live?.lastReadAt ?? null,
  };
}

export function AgentPill(): JSX.Element {
  const { shown, pill, named, mode, label, title, urgent, withFace, mood, lastReadAt } = useLyahState();
  const dot = (
    <span className={`nv-dot${pill.tone === 'unknown' ? '' : ` nv-tone--${pill.tone}`}`} aria-hidden="true">
      {pill.live && lastReadAt !== null ? <span key={lastReadAt} className="nv-rail__beat" /> : null}
    </span>
  );
  return (
    <Link
      to="/"
      search={shown === null ? {} : { creatrice: shown }}
      className={`nv-rail__agent${named === null ? '' : ' nv-rail__agent--named'}`}
      data-tone={pill.tone}
      data-urgent={urgent ? 'true' : undefined}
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
      {named !== null ? (
        <span className="nv-rail__agent-text">
          <span className="nv-rail__agent-label">{named}</span>
          <span className="nv-rail__agent-mode">{mode}</span>
        </span>
      ) : (
        <span className="nv-rail__agent-label">{label}</span>
      )}
    </Link>
  );
}

/**
 * Lyah's row of the menu on a computer (maquette du 10/12, Design 10/12): her face at rest beside « Lyah », her state
 * under it once, on one line, in words, coloured only when it asks for someone (amber, red); running, it stays in quiet
 * ink. On « Toutes » among several creators it says whose state it is (« Lina Test : IA en panne »); under a chosen
 * creator, the state alone. The face moves only when the state changes,
 * never at each read or sale: the open tab's icon keeps the only light.
 */
export function LyahRailState({ label }: { label: JSX.Element }): JSX.Element {
  const { pill, named, brief, scoped, title, withFace, restingMood } = useLyahState();
  // The name only on « Toutes »: under a chosen creator the selector above already says whose state it is.
  const line = named === null || scoped ? brief : `${named} : ${brief}`;
  return (
    <>
      {withFace ? (
        <span className="nv-rail__lyah-face" aria-hidden="true">
          <LyahMascot mood={restingMood} compact calm />
        </span>
      ) : null}
      {/* The menu in icons alone hides the words: a dot on her face or icon then says she needs someone, red or amber,
          nothing while she runs (Design 10/12). Her state stays in the row's accessible name. */}
      {pill.tone === 'warn' || pill.tone === 'bad' ? (
        <span className={`nv-dot nv-tone--${pill.tone} nv-rail__lyah-dot`} aria-hidden="true" />
      ) : null}
      <span className="nv-rail__lyah-text">
        {label}
        <span className="nv-rail__lyah-state" data-tone={pill.tone} title={`${line}. ${title}`}>
          {line}
        </span>
      </span>
    </>
  );
}
