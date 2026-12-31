import { fanChecksCount, fanSheetOf, responderOf, TICKET_SAID_MAX, type Responder } from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { Icon } from '../../shell/Icon';

import { CareBanner } from './CareBanner';
import { DraftPanel } from './DraftPanel';
import { FanAlerts } from './FanAlerts';
import { useFanFlags } from './FanLimits';
import { spentWords } from './FanList';
import { FanSheet } from './FanSheet';
import { MediaType } from './MediaType';
import {
  LookInReveal,
  WithdrawButton,
  WithdrawConfirm,
  useWithdraw,
  type Unknown,
  type Withdrawing,
} from './Withdraw';
import { AgeDecision } from './age/AgeDecision';
import { AgeStop, isAgeMuted } from './age/AgeStop';
import { AlertContext } from './age/AlertContext';
import { ChatterAge } from './age/ChatterAge';
import { AGE_BADGES } from './age-badge';
import { useAgeSettled } from './age-case/api';
import {
  ConversationClosed,
  ConversationGone,
  fetchConversation,
  giveBack,
  sendingStopQuery,
  takeOver,
  todosAcrossQuery,
  type ConversationRead,
  type Decision,
} from './api';
import { useFanCard } from './card/api';
import { ageStateOf } from './flags-model';
import {
  draftsOf,
  SEND_UNSURE,
  type ThreadItem,
  endsRun,
  isUnsureSend,
  graveHandoffOf,
  heldByRefusal,
  messageTime,
  stoppedText,
  threadOf,
  whyHuman,
} from './reader-model';
import { bringIntoView, useEndInView } from './scroll';
import { useThreeColumns } from './useThreeColumns';
import { fanWaits as conversationWaits, MAYBE_SENT, situationOf, STOP_SITUATION, withCare } from './view';

import { useAskHer } from '@/ask-her/team/useAskHer';
import { useCreatorsOverview } from '@/creators/overview/api';
import { frenchSpaces, initialOf } from '@/lib/utils';
import { LyahName } from '@/shell/LyahName';
import { OpenReveal } from '@/shell/OpenReveal';
import { Switch } from '@/shell/Switch';
import { Empty, Failure, Skeleton } from '@/shell/states';

import './tracking.css';

/** The reader follows the conversation more closely than the list: a draft or a fan's message shows up quickly. */
const REFRESH_MS = 10_000;

/** A read that will answer the same until something else changes: gone, or no longer open to this reader. */
const isFinal = (error: unknown): boolean =>
  error instanceof ConversationGone || error instanceof ConversationClosed;

/**
 * One conversation, read in Impera (decided by Charles on 19/10, « Valider dans Suivi »): the thread, the drafts
 * waiting for a person, and who has the hand. Nobody writes to a fan from here: a person who takes over answers in
 * Reveal, and gives the hand back once done.
 */
export function Reader({
  creatorId,
  conversationId,
  alertAt = null,
  canDecide,
  selfScope = false,
  onClose,
  onReleased,
  onClosedToYou,
  backLabel = 'Toutes les conversations',
  creatorLink,
  onTurned,
  undoing,
  creatorName,
  holderName = null,
  onNext,
}: {
  creatorId: string;
  conversationId: string;
  /** The instant of the message that alerted on his age (ADR 0178): opened on it, with its context. */
  alertAt?: string | null;
  /** Owners and chatters decide; a creator reads. */
  canDecide: boolean;
  /** A team member whose scope is `self` (a chatter): see `TrackingPage`. */
  selfScope?: boolean;
  onClose: () => void;
  /**
   * The hand was given back by a member whose scope is `self` and the conversation left his list (off shift): the
   * reader closes instead of reading it again (CHAT-08). Told the fan's name for the confirmation.
   */
  onReleased?: ((fan: string) => void) | undefined;
  /**
   * The conversation is no longer open to this reader (403, a chatter whose shift ended while he read it, EQ-13): the
   * page closes the reader and says it above the list, so the phone never stays on a screen without its way back.
   */
  onClosedToYou?: (() => void) | undefined;
  /** Where the phone's back button leads: the list the reader was opened from. */
  backLabel?: string | undefined;
  /**
   * Under his name, the creator he writes to and the way to all her fans: « À répondre » mixes her creators (écran
   * des fans). Nothing elsewhere.
   */
  creatorLink?: ReactNode;
  /** Lyah was just cut off him (named as shown here), or given back: the list beside follows, and offers to undo. */
  onTurned?: ((to: 'off' | 'on', called: string) => void) | undefined;
  /** What the list says of a cut just made: over Lyah's switch, else over what to do now. Never on a button. */
  undoing?: ReactNode;
  /** Whose fan he is, before who answers him: only where the list mixes several creators. */
  creatorName?: ReactNode;
  /** Who holds him, when the list knows it: named instead of « un humain ». */
  holderName?: string | null;
  /** The next fan who waits for this person; left out when there is none. */
  onNext?: (() => void) | undefined;
}): JSX.Element {
  const key = ['conversation', creatorId, conversationId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchConversation(creatorId, conversationId),
    refetchInterval: (q) => (isFinal(q.state.error) ? false : REFRESH_MS),
    retry: (count, error) => !isFinal(error) && count < 1,
  });
  const client = useQueryClient();
  /** After a decision: this conversation, the list and the queue are read again at once. */
  const settle = async (): Promise<void> => {
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ['conversations', creatorId] }),
      client.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  /**
   * His hand given back (a member whose scope is `self`): the conversation, read again, says whether it is still open
   * to him. In his shift it is, and the reader stays (EQ-13); off shift it answers 403, so the reader closes and the
   * list says it (CHAT-08). Whether it closed is the answer.
   */
  const released =
    onReleased === undefined
      ? undefined
      : async (fan: string): Promise<boolean> => {
          const stillOpen = await client
            .query({
              queryKey: key,
              queryFn: () => fetchConversation(creatorId, conversationId),
              staleTime: 0,
              retry: false,
            })
            .then(
              () => true,
              (error: unknown) => !(error instanceof ConversationClosed),
            );
          if (stillOpen) return false;
          onReleased(fan);
          void client.invalidateQueries({ queryKey: ['conversations', creatorId] });
          void client.invalidateQueries({ queryKey: ['dashboard'] });
          return true;
        };

  const closedToYou = query.error instanceof ConversationClosed;
  useEffect(() => {
    if (closedToYou) onClosedToYou?.();
  }, [closedToYou, onClosedToYou]);

  const loaded = query.data !== undefined && !isFinal(query.error);
  if (loaded)
    return (
      <Loaded
        key={conversationId}
        backLabel={backLabel}
        onClose={onClose}
        read={query.data}
        stale={query.isError}
        onRetry={() => void query.refetch()}
        creatorId={creatorId}
        alertAt={alertAt}
        canDecide={canDecide}
        selfScope={selfScope}
        settle={settle}
        released={released}
        creatorLink={creatorLink}
        onTurned={onTurned}
        undoing={undoing}
        creatorName={creatorName}
        holderName={holderName}
        onNext={onNext}
      />
    );
  return (
    <section className="tr-reader" aria-label="Conversation">
      {/* Whatever replaces the conversation keeps the way back: on a phone the list is hidden behind the reader. */}
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm tr-back" onClick={onClose}>
        <Icon name="back" />
        {backLabel}
      </button>
      {query.error instanceof ConversationGone ? (
        <Empty title="Cette conversation n’existe plus." />
      ) : query.error instanceof ConversationClosed ? (
        <Empty title="Cette conversation n’est plus ouverte pour toi.">
          Hors de ton shift, seules celles dont tu as la main restent ici.
        </Empty>
      ) : query.isError ? (
        <Failure inline onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton label="Chargement de la conversation…">
          <i className="nv-skeleton__bar" />
          <i className="nv-skeleton__bar" />
          <i className="nv-skeleton__bar" />
        </Skeleton>
      )}
    </section>
  );
}

function Loaded({
  backLabel,
  onClose,
  read,
  stale,
  onRetry,
  creatorId,
  alertAt,
  canDecide,
  selfScope,
  settle,
  released,
  creatorLink,
  onTurned,
  undoing,
  creatorName,
  holderName,
  onNext,
}: {
  /** The way back to the list, kept with the fan's name at the top of the screen on a phone. */
  backLabel: string;
  onClose: () => void;
  read: ConversationRead;
  /** The last read failed: what shows is the previous answer, and the screen says so. */
  stale: boolean;
  /** Reads the thread again, when it is stale. */
  onRetry: () => void;
  creatorId: string;
  alertAt: string | null;
  canDecide: boolean;
  selfScope: boolean;
  settle: () => Promise<void>;
  /** Set for a member whose scope is `self`: a hand given back closes the reader if the conversation left his list. */
  released: ((fan: string) => Promise<boolean>) | undefined;
  creatorLink: ReactNode;
  onTurned: ((to: 'off' | 'on', called: string) => void) | undefined;
  undoing: ReactNode;
  creatorName: ReactNode;
  holderName: string | null;
  onNext: (() => void) | undefined;
}): JSX.Element {
  const { detail } = read;
  // The stop already holds her messages (recette CHAT-07): no draft is offered, wherever the reader is opened from.
  const stopAhead = useQuery(sendingStopQuery(creatorId)).data === true;
  const name = detail.fanDisplayName.trim() === '' ? 'Fan sans nom' : detail.fanDisplayName;
  const drafts = draftsOf(read);
  const unsure = drafts.failure === 'unsure';
  const isHuman = drafts.state === 'human';
  // His own hand is said to him (EQ-13): routed to him, or his takeover not given back.
  const mine = detail.heldBy === 'you';
  const why = isHuman ? whyHuman(read, mine) : null;
  // Her draft was refused: she did not step back.
  const refused = isHuman && detail.heldBy === null && heldByRefusal(read);
  // The same words as the list and « À traiter »: an idle conversation whose fan waits is « Sans réponse » (PRO-03).
  // A draft the stop holds says so, as its line does (recette CHAT-07, v2).
  // No model answers (A9): she prepares nothing, whatever the state still says.
  const outage = useQuery({ ...todosAcrossQuery, enabled: canDecide }).data?.aiOutage != null;
  // In Copilote she proposes again once he is answered (ADR 0086); stopped or down, she prepares nothing.
  const proposesAgain =
    refused && detail.mode === 'copilot' && detail.careSince === null && !stopAhead && !outage;
  const situation =
    stopAhead && drafts.state === 'awaiting_approval' && !detail.blocked
      ? STOP_SITUATION
      : withCare(
          situationOf(
            {
              state: drafts.state,
              lastInboundAt: detail.lastInboundAt,
              lastOutboundAt: detail.lastOutboundAt,
              heldBy: detail.heldBy,
              touched: detail.touched,
              blocked: detail.blocked,
              isSendUnsure: drafts.failure === 'unsure',
            },
            selfScope,
            outage,
          ),
          // Never said to a creator, who never reads his care mode (ADR 0063).
          canDecide && detail.careSince !== null,
        );
  // A chatter gives back his own hand, or a handoff nobody took; another person's he only reads (EQ-13).
  const canGiveBack = canDecide && !(selfScope && detail.heldBy === 'other');
  const pendingDraft = detail.openDrafts.some((draft) => draft.status === 'pending');
  // Nobody will answer him (a draft refused, the hand given back with nothing new): a person must, in Reveal (CHAT-25).
  const fanWaits = situation.label === 'Sans réponse' && situation.hand === 'yours' && !pendingDraft;
  // He only touched a ready-made phrase: what is left to do is to write to him, whoever's hand it was.
  const touched = situation.hand === 'touched' && !pendingDraft;
  // The agent stepped back for a reason a person must read: said at the top, in amber (CHAT-24).
  const handoff = isHuman && latestHandChange(read) === 'handoff_requested';
  const now = new Date();
  /** The emergency stop refused a decision: said at the top, in this reader's words (CHAT-07). */
  const [stopped, setStopped] = useState(false);
  const [hand, setHand] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });
  /** A decision that came too late: said here, since the draft it was about leaves the screen. */
  const [outdated, setOutdated] = useState<string | null>(null);

  // His age waits on a person (ADR 0178 § 2): nobody takes the hand nor gives it back, nobody is told to answer him.
  // The server refuses each gesture; the screen only stops offering them.
  const flags = useFanFlags(creatorId, detail.fanId);
  const muted = flags.data !== undefined && isAgeMuted(flags.data.flags);
  // His limits first; while they load, his line's word; unreadable, a doubt, as the buttons stay cut (Sécurité, 04/12).
  const ageState =
    flags.data !== undefined
      ? ageStateOf(flags.data.flags)
      : flags.isError
        ? 'doubt'
        : (detail.ageState ?? null);
  const ageBadge = ageState === null ? null : AGE_BADGES[ageState];
  // Blocked on the platform: nothing reaches him, so nothing is offered to be sent (ADR 0018, « présence »).
  const blocked = detail.blocked;
  // Her agent's state from the creators' cards; unknown (not read, or not the reader's to read): Lyah taken as running.
  const cards = useCreatorsOverview();
  const responder = responderOf({
    state: drafts.state,
    mode: detail.mode,
    heldBy: detail.heldBy,
    // His limits unreadable: taken as muted, as the buttons stay cut (Sécurité, 04/12).
    ageMuted: blocked || (flags.data === undefined ? flags.isError : isAgeMuted(flags.data.flags)),
    agentStatus: cards.data?.find((card) => card.creatorId === creatorId)?.agentStatus ?? null,
  });
  const spent = detail.standing?.spentMinor ?? 0;
  const answers = answersWords(responder, {
    // Blocked on the platform, nobody writes to him, whoever had the hand before.
    mine: mine && !blocked,
    failed: blocked
      ? null
      : drafts.failed === null
        ? null
        : drafts.failure === 'unsure'
          ? 'unsure'
          : 'not_sent',
    fanWaits: fanWaits || touched,
    holderName,
    outage,
  });
  const ageSettled = useAgeSettled(creatorId);
  // A chatter signals a doubt or asks for its lift (ADR 0178 § 5); the owner and the managers decide right there (`AgeDecision`).
  const chatterAge =
    canDecide && selfScope && flags.data !== undefined ? (
      <ChatterAge
        creatorId={creatorId}
        fanId={detail.fanId}
        flags={flags.data.flags}
        onChanged={ageSettled}
      />
    ) : null;
  // His sheet: its own column on a wide screen (Charles, 08/11), else over the conversation when asked for.
  const beside = useThreeColumns();
  const [asked, setAsked] = useState(false);
  // « Demander » takes the place of his sheet while it is open (maquette validée par Charles le 24/12).
  const her = useAskHer({
    creatorId,
    conversationId: detail.id,
    enabled: canDecide,
    lastFanLine: lastFanLineOf(read),
    fanLines: fanLinesOf(read),
  });
  const closeAsk = her.close;
  const asksHer = her.open;
  const askOver = asksHer && !beside;
  const sheetOver = asked && !beside && !askOver;
  const sheetRef = useRef<HTMLButtonElement>(null);
  const closeSheet = (): void => {
    setAsked(false);
    // The conversation is out of reach under it on a phone: the focus goes back once it is not.
    requestAnimationFrame(() => sheetRef.current?.focus());
  };
  useEffect(() => {
    if (!sheetOver && !asksHer) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      const writing = event.target instanceof HTMLElement && event.target.matches('input, textarea');
      if (event.key !== 'Escape' || writing || event.defaultPrevented) return;
      if (asksHer) closeAsk();
      else closeSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [sheetOver, asksHer, closeAsk]);
  const card = useFanCard(creatorId, detail.fanId, canDecide);
  // Who he is, as his sheet says it: his first name once known, then what a chatter must have in mind.
  const known =
    card.data === undefined ? null : fanSheetOf(card.data, { flags: flags.data?.flags ?? null, now });
  const called = known?.name ?? name;
  const pseudo = called.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr') ? null : name;
  const facts = [known?.age, known?.city, known?.rows.find((row) => row.field === 'job')?.text]
    .filter((fact) => fact != null)
    .join(', ');
  const toCheck = card.data === undefined ? 0 : fanChecksCount(card.data);
  // A grave handoff (minor, consent, distress) is given back only after a second, explicit click (PRO-26).
  const grave = isHuman ? graveHandoffOf(read) : null;
  const [confirming, setConfirming] = useState(false);
  // The focus follows the question: on the safe choice when it opens, back on the button when it closes.
  const keepRef = useRef<HTMLButtonElement>(null);
  const handRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (wasConfirming.current) handRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const toggleHand = async (): Promise<void> => {
    if (grave !== null && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setHand({ pending: true, error: null });
    setOutdated(null);
    const result = await (isHuman ? giveBack(creatorId, detail.id) : takeOver(creatorId, detail.id));
    // His hand given back off shift, the conversation left his list: the reader closes, the list says it (CHAT-08).
    if (result.ok && isHuman && released !== undefined && (await released(name))) return;
    if (result.ok) onTurned?.(isHuman ? 'on' : 'off', called);
    // A takeover or a release that came too late: what shows is read again at once, as after a success.
    if (result.ok || result.outdated) await settle();
    setHand({ pending: false, error: result.ok ? null : result.message });
  };

  /** The switch of his sheet: the question a grave handoff asks is in the conversation, so his sheet steps aside. */
  const turnLyah = (): void => {
    if (grave !== null && !confirming) setAsked(false);
    void toggleHand();
  };

  const decided = async (decision: Decision): Promise<string | null> => {
    if (decision.ok) {
      setOutdated(null);
      setStopped(false);
      await settle();
      return null;
    }
    if (decision.stopped === true) {
      setStopped(true);
      return null;
    }
    if (!decision.outdated) return decision.message;
    setOutdated(decision.message);
    await settle();
    return null;
  };

  // Hers to take back, the last one always offering it (ADR 0213 § 25); never to whoever only reads.
  const taking = useWithdraw({ creatorId, conversationId: detail.id, decided });
  const items = threadOf(
    // The bubble of a send nobody can tell about says it: no note above it.
    unsure ? { ...read, events: read.events.filter((event) => !isUnsureSend(event)) } : read,
  );
  const lastOurs = items.findLast((item) => item.kind === 'message' && item.from === 'creator')?.id;
  const canTake = canDecide && detail.canWithdraw;
  const [touchedId, setTouchedId] = useState<string | null>(null);
  // What only Reveal can say comes before anything else: a message asked back, then a send that may have left.
  const askedBack = items.find(
    (item) =>
      item.kind === 'message' && item.withdrawal?.state === 'asked' && taking.stepOf(item.id) !== 'sending',
  );
  const unknown: Unknown | null =
    askedBack !== undefined
      ? { kind: 'withdrawal', messageId: askedBack.id }
      : unsure && drafts.failed !== null && !isHuman
        ? { kind: 'send', draftId: drafts.failed.id }
        : null;

  // Like any messenger, the reader opens on the end of the thread: the draft waiting for a decision, else the last
  // message. A new draft brings it into view again only if the end of the thread was in view: a person reading higher
  // up is not pulled down. From 900 px the thread scrolls on its own, so the list beside it never moves.
  const pending = detail.openDrafts.find((draft) => draft.status === 'pending') ?? null;
  const pendingId = pending?.id ?? null;
  const bodyRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const endInView = useEndInView(endRef);
  const openedId = useRef<string | null>(null);
  useEffect(() => {
    const opening = openedId.current !== detail.id;
    openedId.current = detail.id;
    if (opening || endInView.current) bringIntoView(bodyRef.current, draftRef.current, endRef.current);
  }, [detail.id, pendingId, endInView]);

  // What is around the thread (his alerts, the draft) can take its room after it opened: its end stays in view.
  useEffect(() => {
    const body = bodyRef.current;
    if (body === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (endInView.current && getComputedStyle(body).overflowY === 'auto')
        body.scrollTop = body.scrollHeight;
    });
    observer.observe(body);
    return () => {
      observer.disconnect();
    };
  }, [endInView]);

  const handButton = (
    <button
      ref={handRef}
      type="button"
      // Taking over is a rare gesture beside the state, quiet so that it is not touched by chance (D-03).
      className={`nv-btn ${isHuman ? 'nv-btn--soft' : 'nv-btn--plain'}`}
      disabled={hand.pending}
      onClick={() => void toggleHand()}
    >
      {hand.pending ? 'Envoi au serveur…' : isHuman ? 'Rendre la main à Lyah' : 'Reprendre la main'}
    </button>
  );

  const waits = conversationWaits(detail);
  /** The hand is a person's, or nobody's yet: why, then what to do. */
  function handFoot(): JSX.Element {
    const nobody = detail.heldBy === null;
    return (
      <Foot
        title={mine ? 'Tu as la main' : nobody ? 'Il attend ta réponse' : `${whose} lui répond`}
        says={
          <>
            {why === null ? null : <strong className={handoff ? 'tr-warn' : undefined}>{`${why}. `}</strong>}
            {proposesAgain
              ? 'Son brouillon est refusé. Réponds-lui, et Lyah proposera de nouveau à son prochain message.'
              : canGiveBack
                ? 'Lyah ne lui écrit plus.'
                : 'Lyah ne lui écrit plus. C’est à lui de rendre la main.'}
          </>
        }
      >
        {canGiveBack ? (
          <div className="tr-hand__give">
            {mine || nobody ? <OpenReveal lit={her.drawer === null} label="Répondre dans Reveal" /> : null}
            {confirming && grave !== null ? (
              <div className="tr-hand__confirm" role="alert">
                <p>
                  Lyah a passé la main pour « {grave} ». Rends-la seulement si tu as vérifié : elle répondra à
                  ce fan tout de suite s’il attend une réponse.
                </p>
                <div className="tr-hand__confirm-actions">
                  <button
                    ref={keepRef}
                    type="button"
                    className="nv-btn nv-btn--plain nv-btn--sm"
                    onClick={() => {
                      setConfirming(false);
                    }}
                  >
                    Garder la main
                  </button>
                  <button
                    type="button"
                    className="nv-btn nv-btn--destructive nv-btn--sm"
                    disabled={hand.pending}
                    onClick={() => void toggleHand()}
                  >
                    J’ai vérifié, rendre la main
                  </button>
                </div>
              </div>
            ) : (
              handButton
            )}
          </div>
        ) : null}
      </Foot>
    );
  }

  // His age waits on a person: nobody writes to him, his banner above says what to do.
  const silent = muted || detail.ageMuted;
  const whose = holderName ?? 'Un humain';
  /** What did not leave, by who wrote it: said once, the same in the conversation and in his sheet. */
  const failedTitle =
    drafts.failed === null
      ? null
      : unsure
        ? SEND_UNSURE
        : drafts.failed.finalBubbles === null
          ? 'La réponse de Lyah n’est pas partie'
          : 'La réponse n’est pas partie';
  const foot = blocked ? null : unknown !== null && canDecide && !silent ? (
    <LookInReveal
      key={unknown.kind === 'send' ? unknown.draftId : unknown.messageId}
      unknown={unknown}
      creatorId={creatorId}
      conversationId={detail.id}
      decided={decided}
      quiet={her.drawer !== null}
    />
  ) : pending !== null ? (
    <>
      {isHuman && !muted ? handFoot() : null}
      <DraftPanel
        key={pending.id}
        draft={pending}
        creatorId={creatorId}
        conversationId={detail.id}
        blocked={silent ? 'age' : !canDecide ? 'reader' : isHuman ? 'human' : stopAhead ? 'stopped' : null}
        stopped={stopped}
        decided={decided}
        sendable={detail.sendable}
        quiet={her.drawer !== null}
        onNext={onNext}
      />
    </>
  ) : silent || !canDecide ? null : isHuman ? (
    handFoot()
  ) : drafts.failed !== null ? (
    <Foot
      title={failedTitle}
      says={
        drafts.failure === 'text_refused'
          ? 'Reveal refuse ce texte. Change-le avant de l’envoyer.'
          : 'Copie le texte et envoie-le depuis Reveal.'
      }
    >
      <CopyText bubbles={drafts.failed.finalBubbles ?? drafts.failed.bubbles} quiet={her.drawer !== null} />
      <OpenReveal />
      {handButton}
    </Foot>
  ) : fanWaits || touched ? (
    <Foot
      title="Il attend ta réponse"
      says={
        touched
          ? 'La suite de la bienvenue ne partira pas.'
          : outage
            ? 'Lyah est en panne, elle ne prépare rien pour lui.'
            : 'Lyah n’écrira qu’à son prochain message. Reprends la main pour lui répondre toi-même.'
      }
    >
      <OpenReveal lit={her.drawer === null} label="Répondre dans Reveal" />
      {touched ? null : handButton}
    </Foot>
  ) : responder === 'lyah' || responder === 'lyah_proposes' ? (
    waits ? (
      <Foot
        title={
          <>
            <LyahName /> {responder === 'lyah' ? 'lui répond' : 'prépare sa réponse'}
          </>
        }
        says="Tu peux prendre la suite à tout moment."
      >
        {handButton}
      </Foot>
    ) : (
      <Foot
        says={detail.lastInboundAt === null ? 'Il n’a pas encore écrit' : 'On lui a répondu, à lui d’écrire'}
      >
        {handButton}
      </Foot>
    )
  ) : (
    <Foot title="Lyah ne lui répond pas" says="Elle est coupée pour cette créatrice.">
      {handButton}
    </Foot>
  );

  // Who answers him, at the foot of his sheet, with the switch: the agency's gesture. A chatter takes and gives the
  // hand from the conversation.
  const lyahOn = responder === 'lyah' || responder === 'lyah_proposes';
  const lyahFoot =
    !canDecide || selfScope ? null : (
      <LyahFoot
        on={lyahOn && !outage}
        says={
          silent
            ? 'Non, son âge est en doute'
            : blocked
              ? 'Non, il est bloqué sur Reveal'
              : isHuman
                ? mine
                  ? 'Non, tu as la main'
                  : detail.heldBy === null
                    ? refused
                      ? 'Non, son brouillon est refusé'
                      : 'Non, elle t’a passé la main'
                    : `Non, ${holderName ?? 'un humain'} a la main`
                : outage && (lyahOn || failedTitle !== null)
                  ? 'En panne pour l’instant'
                  : (failedTitle ??
                    (!lyahOn
                      ? 'Non, elle est coupée pour cette créatrice'
                      : fanWaits || touched
                        ? 'Rien de préparé pour ce message'
                        : responder === 'lyah'
                          ? 'Oui, elle répond seule'
                          : 'Oui, après ton accord'))
        }
        // Nothing to turn while nobody may write to him, or while she is cut for the whole creator, or down.
        onTurn={
          silent || blocked || (!isHuman && (!lyahOn || outage)) ? null : hand.pending ? 'busy' : turnLyah
        }
      />
    );

  // What he spent: beside his name, and on a phone under it, before his name on the platform. Beside his sheet, it says it.
  const money = (told: boolean): JSX.Element | null =>
    beside || !canDecide || spent === 0 ? null : (
      <span className="tr-reader__spent nv-num" data-told={told ? 'true' : undefined}>
        {spentWords(spent)}
        <span className="sr-only"> dépensés</span>
      </span>
    );
  const reader = (
    <section
      className="tr-reader"
      aria-label="Conversation"
      data-under={sheetOver || askOver ? 'true' : undefined}
    >
      <div className="tr-reader__top">
        <header className="tr-reader__head">
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm tr-back tr-back--icon"
            aria-label={backLabel}
            onClick={onClose}
          >
            <Icon name="back" size={20} />
          </button>
          <span className="nv-avatar" aria-hidden="true">
            {initialOf(called)}
          </span>
          <span className="tr-reader__who">
            <h2 className="nv-h3">
              <span className="tr-reader__name">{called}</span>
              {money(false)}
            </h2>
            {creatorLink === undefined ? null : <span className="tr-reader__creator">{creatorLink}</span>}
            <span className="tr-reader__state">
              {money(pseudo !== null || creatorName !== undefined)}
              {/* His age waits on a person (ADR 0178 § 2): never « Tu as la main » above « Ne lui écris pas. ». */}
              {ageBadge !== null || situation === STOP_SITUATION || situation.hand === 'care' ? (
                <span className={`nv-status ${ageBadge === null ? situation.pill : ageBadge.pill}`}>
                  <span className="nv-status__dot" />
                  <span className="tr-reader__state-label">{(ageBadge ?? situation).label}</span>
                </span>
              ) : (
                <span className="tr-reader__answers" data-who={responder}>
                  {/* Two fans of one first name are told apart, and found in Reveal, by their name there. */}
                  {pseudo}
                  {creatorName === undefined ? null : (
                    <>
                      {pseudo === null ? null : ', '}
                      {creatorName}
                    </>
                  )}
                  <span className="tr-reader__by" data-below={foot === null ? undefined : 'true'}>
                    {pseudo === null && creatorName === undefined
                      ? answers.charAt(0).toLocaleUpperCase('fr') + answers.slice(1)
                      : `, ${answers}`}
                  </span>
                </span>
              )}
            </span>
            {beside || facts === '' ? null : <span className="tr-reader__facts nv-num">{facts}</span>}
          </span>
          {her.button}
          {beside ? null : (
            <button
              ref={sheetRef}
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm tr-reader__sheet"
              aria-expanded={sheetOver}
              onClick={() => {
                setAsked(true);
              }}
            >
              Sa fiche
              {toCheck === 0 ? null : (
                <>
                  <span className="tr-reader__check" aria-hidden="true" />
                  <span className="sr-only">, {`${String(toCheck)} à vérifier`}</span>
                </>
              )}
            </button>
          )}
        </header>
      </div>
      {stopped ? (
        <p className="tr-stopped" role="alert">
          {stoppedText(selfScope)}
        </p>
      ) : null}
      {stale ? (
        <Failure inline onRetry={onRetry}>
          Ce fil peut avoir changé depuis : réessaie dans un instant.
        </Failure>
      ) : null}
      {hand.error === null ? null : (
        <p className="tr-warn tr-line" role="alert">
          {hand.error}
        </p>
      )}
      {taking.error === null ? null : (
        <p className="tr-warn tr-line" role="alert">
          {taking.error}
        </p>
      )}
      {outdated === null ? null : (
        <p className="tr-warn tr-line" role="status">
          {outdated}
        </p>
      )}
      {/* His age waits on a person (ADR 0178): nobody writes to him, said before anything else. */}
      {flags.data === undefined ? null : (
        <AgeStop flags={flags.data.flags}>
          {muted ? chatterAge : null}
          {canDecide && !selfScope ? (
            <AgeDecision key={detail.fanId} creatorId={creatorId} view={flags.data} />
          ) : null}
        </AgeStop>
      )}
      {alertAt === null ? null : (
        <AlertContext
          creatorId={creatorId}
          conversationId={detail.id}
          at={alertAt}
          strong={
            flags.data?.flags.ageDisputed?.strong === true || flags.data?.flags.minorReport !== undefined
          }
        />
      )}
      {/* Never shown to a creator: her inbox is the agency's (ADR 0063). */}
      {detail.careSince === null || !canDecide ? null : (
        <CareBanner
          creatorId={creatorId}
          conversationId={detail.id}
          since={detail.careSince}
          // Whoever reads the whole creator: the owner, an active manager (the server checks it again).
          canClose={!selfScope}
          onClosed={settle}
        />
      )}
      <FanAlerts
        creatorId={creatorId}
        fanId={detail.fanId}
        blocked={blocked}
        canDecide={canDecide}
        canSetLimits={canDecide && !selfScope}
        sheetOpen={beside}
      />
      <div
        className="tr-reader__body"
        ref={bodyRef}
        tabIndex={0}
        role="group"
        aria-label={`Conversation avec ${name}`}
        // What scrolls away fades under the head: written straight on it, a scroll draws nothing again.
        onScroll={(event) => {
          event.currentTarget.toggleAttribute('data-faded', event.currentTarget.scrollTop > 4);
        }}
      >
        {read.isPartial ? (
          <p className="tr-more">Seuls les derniers messages sont affichés ; le reste se lit dans Reveal.</p>
        ) : null}
        <div className="nv-thread tr-thread">
          {items.map((item, index) =>
            item.kind === 'note' ? (
              <p key={item.id} className={item.strong ? 'tr-note tr-note--strong' : 'tr-note'}>
                {item.text}
              </p>
            ) : (
              <Message
                key={item.id}
                item={item}
                now={now}
                endsRun={endsRun(items, index)}
                taking={canTake && item.isOurs ? taking : null}
                isLast={item.id === lastOurs}
                isTouched={touchedId === item.id}
                onTouch={() => {
                  setTouchedId((current) => (current === item.id ? null : item.id));
                }}
              />
            ),
          )}
          {drafts.sending.map((draft) => (
            <div key={draft.id} className="tr-draft-sending">
              {(draft.finalBubbles ?? draft.bubbles).map((bubble, i) => (
                <div key={i} className="nv-bubble nv-bubble--draft">
                  {bubble}
                </div>
              ))}
              <span className="nv-meta nv-meta--end">Envoi en cours</span>
            </div>
          ))}
          {drafts.failed === null ? null : (
            <div className={`tr-draft-sending ${unsure ? 'tr-draft-unsure' : 'tr-draft-failed'}`}>
              {(drafts.failed.finalBubbles ?? drafts.failed.bubbles).map((bubble, i) => (
                <div key={i} className="nv-bubble nv-bubble--draft">
                  {bubble}
                </div>
              ))}
              {/* Nobody writes to a fan whose age waits on a person (ADR 0178): nothing to send in Reveal either. */}
              <p className="tr-time tr-time--creator">
                {unsure
                  ? `${MAYBE_SENT}${drafts.failedAt === null ? '' : `, ${messageTime(drafts.failedAt, now)}`}`
                  : silent
                    ? 'N’est pas parti, et ne part pas : son âge est en doute'
                    : 'N’est pas parti'}
              </p>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      {/* Nobody writes to him while his age waits, nor once he is blocked: her words stay behind « Demander ». */}
      {silent || blocked ? null : her.answer}
      {/* What to do now, always at the foot of the conversation: never scrolled away with the thread. */}
      {(beside || sheetOver) && !her.open ? null : undoing}
      {foot === null ? null : (
        <div className="tr-reader__foot" ref={draftRef}>
          {foot}
        </div>
      )}
    </section>
  );
  return (
    <>
      {reader}
      {her.drawer !== null ? (
        <aside className="tr-aside" data-over={askOver ? 'true' : undefined}>
          {her.drawer}
        </aside>
      ) : null}
      {beside || sheetOver ? (
        // Hidden, not closed, while « Demander » has its place: a note being written waits there.
        <aside
          className="tr-aside"
          aria-label="Le fan"
          hidden={her.open}
          data-over={sheetOver ? 'true' : undefined}
        >
          <FanSheet
            creatorId={creatorId}
            fanId={detail.fanId}
            fanName={name}
            conversationId={detail.id}
            standing={detail.standing}
            lastOnlineAt={detail.lastOnlineAt}
            blocked={blocked}
            desire={detail.desire}
            canDecide={canDecide}
            canSetLimits={canDecide && !selfScope}
            // Said above the thread while he must not be written to.
            age={muted ? null : chatterAge}
            foot={
              <>
                {undoing}
                {lyahFoot}
              </>
            }
            onClose={sheetOver ? closeSheet : undefined}
          />
        </aside>
      ) : null}
    </>
  );
}

/** The fan's last words, while nobody has answered them. */
function lastFanLineOf({ messages }: ConversationRead): string | null {
  const last = messages.reduce<ConversationRead['messages'][number] | null>(
    (one, message) =>
      one === null || Date.parse(message.platformCreatedAt) >= Date.parse(one.platformCreatedAt)
        ? message
        : one,
    null,
  );
  return last?.direction !== 'inbound' || last.text.trim() === '' ? null : last.text;
}

/** His last messages, the last at the end: what a ticket for him alone joins. */
const fanLinesOf = ({ messages }: ConversationRead): { readonly id: string; readonly text: string }[] =>
  messages
    .filter((message) => message.direction === 'inbound' && message.text.trim() !== '')
    .toSorted((a, b) => Date.parse(a.platformCreatedAt) - Date.parse(b.platformCreatedAt))
    .slice(-TICKET_SAID_MAX)
    .map(({ id, text }) => ({ id, text }));

type ThreadMessage = Extract<ThreadItem, { readonly kind: 'message' }>;

/**
 * One message, its hour under the last of a run. Hers can be taken back: « Retirer » always on the last one she sent,
 * and on the others under the pointer, with the keyboard, or once the bubble is touched.
 */
function Message({
  item,
  now,
  endsRun: isEnd,
  taking,
  isLast,
  isTouched,
  onTouch,
}: {
  item: ThreadMessage;
  now: Date;
  endsRun: boolean;
  /** `null` when this message cannot be taken back, or this person may not. */
  taking: Withdrawing | null;
  isLast: boolean;
  isTouched: boolean;
  onTouch: () => void;
}): JSX.Element {
  const step = taking?.stepOf(item.id) ?? null;
  const gone = item.withdrawal?.state === 'withdrawn' ? item.withdrawal : null;
  const offered = taking !== null && (step === null || step === 'refused');
  const take =
    taking === null ? null : (
      <WithdrawButton
        onAsk={() => {
          taking.ask(item.id);
        }}
      />
    );
  return (
    <div
      className="tr-msg"
      data-shown={isLast || isTouched || step === 'refused' ? 'true' : undefined}
      onClick={offered ? onTouch : undefined}
    >
      <div
        className={`nv-bubble nv-bubble--${item.from}`}
        data-author={item.author}
        data-gone={gone === null ? undefined : 'true'}
        title={messageTime(item.at, now)}
      >
        {item.text === '' ? (
          item.media.length === 0 ? (
            'Média'
          ) : null
        ) : (
          <span className="tr-text">{frenchSpaces(item.text)}</span>
        )}
        {item.media.map((media, index) => (
          <span key={index} className="tr-media">
            <MediaType kind={media.kind}>{media.label}</MediaType>
            {media.description === null ? null : ` · ${media.description}`}
          </span>
        ))}
        {item.ppv === null ? null : (
          <span className="tr-ppv">
            Média payant · {item.ppv.price} · {item.ppv.isPaid ? 'acheté' : 'pas encore acheté'}
          </span>
        )}
        {item.touched ? <span className="tr-ppv">Phrase toute faite, touchée</span> : null}
        {offered && !isEnd ? <span className="tr-take__beside">{take}</span> : null}
      </div>
      {gone !== null ? (
        <p className={`tr-time tr-time--${item.from}`}>
          {`Retiré par ${gone.by.isYou ? 'toi' : gone.by.name} à ${messageTime(gone.at, now)}, il ne le voit plus`}
        </p>
      ) : isEnd ? (
        <p className={`tr-time tr-time--${item.from}`}>
          {item.author === 'ai' ? (
            <>
              Écrit par <LyahName />,{' '}
            </>
          ) : item.author === 'human' ? (
            'Écrit par un humain, '
          ) : null}
          <time dateTime={item.at}>{messageTime(item.at, now)}</time>
          {offered ? <span className="tr-take__after"> · {take}</span> : null}
        </p>
      ) : null}
      {taking !== null && (step === 'ask' || step === 'sending') ? (
        <WithdrawConfirm
          sending={step === 'sending'}
          onKeep={taking.keep}
          onTake={() => {
            taking.take(item.id);
          }}
        />
      ) : null}
      {step === 'refused' || item.withdrawal?.state === 'asked' ? (
        <p className="tr-time tr-time--creator tr-warn" role="alert">
          {step === 'refused'
            ? 'Reveal a refusé, le message est toujours là.'
            : 'Peut-être retiré. Regarde dans Reveal.'}
        </p>
      ) : null}
    </div>
  );
}

/** What to do now, in one shape: what it is, a sentence when it adds something, the gestures. */
function Foot({
  title,
  says,
  children,
}: {
  title?: ReactNode;
  says: ReactNode;
  children?: ReactNode;
}): JSX.Element {
  return (
    <section className="tr-act" aria-label="À faire">
      {title === undefined ? null : <h3 className="nv-h2 tr-act__title">{title}</h3>}
      <p className="tr-act__why">{says}</p>
      <div className="tr-act__do">{children}</div>
    </section>
  );
}

/** « Lyah lui répond »: yes or no and why, and the switch when this person may turn it. */
function LyahFoot({
  on,
  says,
  onTurn,
}: {
  on: boolean;
  says: string;
  onTurn: (() => void) | 'busy' | null;
}): JSX.Element {
  return (
    <div className="fs-foot">
      <p>
        <strong>Lyah lui répond</strong>
        <span className="fs-quiet">{says}</span>
      </p>
      {onTurn === null ? null : (
        <Switch
          label="Lyah lui répond"
          checked={on}
          disabled={onTurn === 'busy'}
          onChange={() => {
            if (onTurn !== 'busy') onTurn();
          }}
        />
      )}
    </div>
  );
}

/** Who answers him now, in a few words after his creator's name. */
function answersWords(
  responder: Responder,
  facts: {
    readonly mine: boolean;
    readonly failed: 'unsure' | 'not_sent' | null;
    readonly fanWaits: boolean;
    readonly holderName: string | null;
    readonly outage: boolean;
  },
): string {
  if (facts.mine) return 'tu as la main';
  if (responder === 'chatter') return `${facts.holderName ?? 'un humain'} a la main`;
  if (facts.failed !== null)
    return facts.failed === 'unsure' ? 'réponse peut-être partie' : 'réponse pas partie';
  if (facts.fanWaits) return 'personne ne lui répond';
  if (facts.outage && responder !== 'nobody') return 'Lyah est en panne';
  if (responder === 'lyah') return 'Lyah répond seule';
  if (responder === 'lyah_proposes') return 'Lyah propose, tu valides';
  return 'personne ne lui répond';
}

/** How long « Copié » stays on the button. */
const COPIED_MS = 2_000;

/** What did not leave, copied to paste in Reveal: one bubble per line, as the chatter sends them. */
function CopyText({ bubbles, quiet }: { bubbles: readonly string[]; quiet: boolean }): JSX.Element {
  const [said, setSaid] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (said === 'idle') return;
    const timer = window.setTimeout(() => {
      setSaid('idle');
    }, COPIED_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [said]);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(bubbles.join('\n'));
      setSaid('copied');
    } catch {
      setSaid('failed');
    }
  };
  return (
    <button
      type="button"
      className={`nv-btn ${quiet ? 'nv-btn--soft' : 'nv-btn--neon'} tr-copy`}
      aria-live="polite"
      onClick={() => void copy()}
    >
      {said === 'copied'
        ? 'Copié'
        : said === 'failed'
          ? 'Copie impossible : sélectionne le texte'
          : 'Copier le texte'}
    </button>
  );
}

/** The latest change of hand (events come newest first): the agent stepping back, a person taking or giving it. */
function latestHandChange(read: ConversationRead): string | null {
  const event = read.events.find(
    (e) => e.type === 'handoff_requested' || e.type === 'takeover_started' || e.type === 'takeover_ended',
  );
  return event?.type ?? null;
}
