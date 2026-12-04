import type {
  SampleConversationView,
  SamplePointView,
  WeeklySampleId,
  WeeklySampleView,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX, type ReactNode } from 'react';

import {
  approveSample,
  removeSamplePoint,
  restoreSamplePoint,
  SAMPLES_KEY,
  useMySamples,
  useSampleQueue,
} from './samples-api';
import './review.css';

import { Panel, PanelSection } from '@/shell/layout';
import { Failure } from '@/shell/states';

/** Green for what went well, amber for what to revisit: everywhere, tags, dots, figures and bubbles (Design, 04/12). */
const GOOD = 'var(--nv-trend-up)';
const BAD = 'var(--nv-warning)';

const live = (points: readonly SamplePointView[]): SamplePointView[] =>
  points.filter((p) => p.removed === null);
const goodCount = (points: readonly SamplePointView[]): number =>
  live(points).filter((p) => p.kind === 'good').length;
const badCount = (points: readonly SamplePointView[]): number =>
  live(points).filter((p) => p.kind === 'bad').length;
const colourOf = (c: SampleConversationView): string => (badCount(c.points) > 0 ? BAD : GOOD);
const allPoints = (s: WeeklySampleView): SamplePointView[] => s.conversations.flatMap((c) => c.points);

/** « semaine du 30 nov. », the week's Monday as the agency counts it. */
export const weekLabel = (weekStart: string): string =>
  `semaine du ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${weekStart}T00:00:00Z`))}`;

const dayLabel = (iso: string, zone: string): string =>
  new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: zone,
  }).format(new Date(iso));

const timeOf = (iso: string, zone: string): string =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
    .format(new Date(iso))
    .replace(':', ' h ');

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n < 2 ? one : many}`;

function Tag({ colour, children }: { colour: string; children: ReactNode }): JSX.Element {
  return (
    <span className="nv-tag nv-tag--tint" style={{ '--_c': colour }}>
      {children}
    </span>
  );
}

/** The answer first, in large: how many read, what went well, what to revisit; then one dot per conversation. */
export function SampleSummary({ sample }: { sample: WeeklySampleView }): JSX.Element {
  const points = allPoints(sample);
  const good = goodCount(points);
  const bad = badCount(points);
  return (
    <div className="rv-sample__summary">
      <p className="rv-sample__answer">
        {plural(sample.conversations.length, 'conversation relue', 'conversations relues')} :{' '}
        <span style={{ color: GOOD }}>{plural(good, 'chose bien', 'choses bien')}</span>,{' '}
        <span style={{ color: BAD }}>{String(bad)} à revoir</span>
      </p>
      {/* The tags of each row say the same in words: the dots are a picture of it. */}
      <div className="rv-sample__dots" aria-hidden="true">
        {sample.conversations.map((c) => (
          <span key={c.conversationId} className="nv-dot" style={{ '--_c': colourOf(c) }} />
        ))}
      </div>
    </div>
  );
}

function Tally({ points }: { points: readonly SamplePointView[] }): JSX.Element {
  const good = goodCount(points);
  const bad = badCount(points);
  if (good + bad === 0) return <Tag colour={GOOD}>Rien à redire</Tag>;
  return (
    <>
      {good === 0 ? null : <Tag colour={GOOD}>{good} bien</Tag>}
      {bad === 0 ? null : <Tag colour={BAD}>{bad} à revoir</Tag>}
    </>
  );
}

interface OwnerHands {
  readonly sampleId: WeeklySampleId;
  readonly memberName: string;
}

function RemovedPoint({ point, hands }: { point: SamplePointView; hands: OwnerHands }): JSX.Element {
  const id = useId();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState(point.removed?.reason ?? '');
  const [failed, setFailed] = useState(false);
  const refresh = (): Promise<void> => queryClient.invalidateQueries({ queryKey: SAMPLES_KEY });
  const saved = (point.removed?.reason ?? '') === reason.trim();
  return (
    <div className="rv-sample__point">
      <div className="rv-row rv-sample__removed">
        <span className="rv-faint">
          Retiré · <b>{point.title}</b>
        </span>
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm"
          onClick={() => {
            void restoreSamplePoint(hands.sampleId, point.pointId)
              .then(refresh)
              .catch(() => {
                setFailed(true);
              });
          }}
        >
          Remettre
        </button>
      </div>
      <div className="nv-field">
        <label className="nv-field__label" htmlFor={`${id}-reason`}>
          Pourquoi, si tu veux (ça aide l’IA à mieux juger)
        </label>
        <textarea
          id={`${id}-reason`}
          className="nv-field__control nv-glass"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </div>
      {saved ? null : (
        <div className="rv-row rv-row--end">
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              const said = reason.trim();
              void removeSamplePoint(hands.sampleId, point.pointId, said === '' ? null : said)
                .then(refresh)
                .catch(() => {
                  setFailed(true);
                });
            }}
          >
            Garder la raison
          </button>
        </div>
      )}
      {failed ? <p className="rv-faint">Pas enregistré : réessaie dans un instant.</p> : null}
      <p className="rv-sample__note">{hands.memberName} ne le verra pas.</p>
    </div>
  );
}

function Point({
  point,
  zone,
  creatorName,
  hands,
}: {
  point: SamplePointView;
  zone: string;
  creatorName: string;
  hands: OwnerHands | null;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  if (hands !== null && point.removed !== null) return <RemovedPoint point={point} hands={hands} />;
  const us = hands === null ? 'Toi' : hands.memberName;
  return (
    <div className="rv-sample__point" data-kind={point.kind}>
      <div className="rv-top">
        <div className="rv-head">
          <div className="rv-row">
            {point.kind === 'good' ? <Tag colour={GOOD}>Allait bien</Tag> : <Tag colour={BAD}>À revoir</Tag>}
            {point.guilt ? <Tag colour="var(--nv-ink-muted)">Culpabilisation</Tag> : null}
            {point.alreadyCounted ? (
              <span className="rv-faint">
                {hands === null ? 'Déjà dans ton bilan de la semaine' : 'Déjà dans son bilan de la semaine'}
              </span>
            ) : null}
          </div>
          <h4 className="rv-title">{point.title}</h4>
        </div>
        {hands === null ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              void removeSamplePoint(hands.sampleId, point.pointId, null)
                .then(() => queryClient.invalidateQueries({ queryKey: SAMPLES_KEY }))
                .catch(() => {
                  setFailed(true);
                });
            }}
          >
            Retirer
          </button>
        )}
      </div>
      {failed ? <p className="rv-faint">Pas retiré : réessaie dans un instant.</p> : null}
      {point.excerpt.length === 0 ? null : (
        <div className="nv-thread rv-thread" aria-label="Extrait redessiné">
          {point.excerpt.map((line) => (
            <div key={line.messageId} className="rv-said" data-from={line.from}>
              <small>
                {line.from === 'fan' ? 'Fan ••••' : us} · {timeOf(line.at, zone)}
              </small>
              <div className={`nv-bubble nv-bubble--${line.from === 'fan' ? 'fan' : 'creator'}`}>
                {line.text}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="rv-why">
        <p className="rv-why__label">
          {point.kind === 'good' ? 'Pourquoi ça marche' : 'Ce qu’il a ressenti'}
        </p>
        <p>{point.felt}</p>
      </div>
      {point.instead.length === 0 ? null : (
        <div className="rv-better">
          <p className="rv-better__label">Une autre façon de faire</p>
          <div className="nv-thread rv-thread">
            {point.instead.map((text, index) => (
              <div key={`${String(index)}-${text}`} className="rv-said" data-from="chatter">
                <small>{creatorName}</small>
                <div className="nv-bubble nv-bubble--creator">{text}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Conversation({
  conversation,
  index,
  open,
  zone,
  creatorName,
  hands,
}: {
  conversation: SampleConversationView;
  index: number;
  open: boolean;
  zone: string;
  creatorName: string;
  hands: OwnerHands | null;
}): JSX.Element {
  const when =
    conversation.firstAt === null
      ? `Conversation ${String(index + 1)}`
      : dayLabel(conversation.firstAt, zone);
  const shown = hands === null ? live(conversation.points) : conversation.points;
  return (
    <details className="nv-disclosure rv-sample__row rv-sample__convo" open={open}>
      <summary>
        <span className="rv-sample__who">
          <span className="nv-disclosure__title">
            <span className="nv-dot" style={{ '--_c': colourOf(conversation) }} aria-hidden="true" />
            Fan •••• · {when}
          </span>
          <span className="rv-sample__sub">
            {creatorName} · {plural(conversation.memberMessages, 'message', 'messages')}{' '}
            {hands === null ? 'de toi' : `de ${hands.memberName}`}
          </span>
        </span>
        <span className="rv-sample__tally">
          <Tally points={conversation.points} />
        </span>
      </summary>
      <div className="rv-sample__body">
        {shown.length === 0 ? (
          <p className="rv-faint">Rien à redire sur cette conversation.</p>
        ) : (
          shown.map((point) => (
            <Point key={point.pointId} point={point} zone={zone} creatorName={creatorName} hands={hands} />
          ))
        )}
      </div>
    </details>
  );
}

function Conversations({
  sample,
  zone,
  hands,
}: {
  sample: WeeklySampleView;
  zone: string;
  hands: OwnerHands | null;
}): JSX.Element {
  // The first conversation with something to revisit opens; the others wait folded.
  const first = sample.conversations.findIndex((c) => badCount(c.points) > 0);
  return (
    <div className="rv-sample__list">
      {sample.conversations.map((conversation, index) => (
        <Conversation
          key={conversation.conversationId}
          conversation={conversation}
          index={index}
          open={index === (first === -1 ? 0 : first)}
          zone={zone}
          creatorName={sample.creatorName}
          hands={hands}
        />
      ))}
    </div>
  );
}

/**
 * The week's sample in « Mon bilan » (ADR 0170 § 33), once the owner gave his go: the answer first, then each drawn
 * conversation, what went well and what to revisit. Nothing at all before the go, nor outside the team.
 */
export function MySamplesCard({ zone, enabled }: { zone: string; enabled: boolean }): JSX.Element | null {
  const mine = useMySamples(enabled);
  const samples = mine.data?.samples ?? [];
  if (!enabled || samples.length === 0) return null;
  return (
    <>
      {samples.map((sample) => (
        <Panel
          key={sample.sampleId}
          className="rv-card rv-sample nv-enter"
          eyebrow={`Mon bilan · ${sample.creatorName} · ${weekLabel(sample.weekStart)} · L’échantillon de la semaine`}
        >
          <PanelSection>
            <SampleSummary sample={sample} />
            <div className="nv-note">
              <p className="nv-note__title">Rien ici ne compte comme une faute</p>
              <span>
                Tirées au hasard, relues en entier. Ton compteur ne bouge pas : c’est pour t’aider à
                progresser.
              </span>
            </div>
          </PanelSection>
          <Conversations sample={sample} zone={zone} hands={null} />
        </Panel>
      ))}
    </>
  );
}

function QueuedSample({
  sample,
  open,
  onOpen,
  zone,
  neon,
}: {
  sample: WeeklySampleView;
  open: boolean;
  onOpen: () => void;
  zone: string;
  neon: boolean;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const points = allPoints(sample);
  const removed = points.length - live(points).length;
  const counts = [
    plural(sample.conversations.length, 'conversation', 'conversations'),
    `${String(goodCount(points))} bien, ${String(badCount(points))} à revoir`,
    ...(removed === 0 ? [] : [plural(removed, 'retiré par toi', 'retirés par toi')]),
  ].join(' · ');
  const hands: OwnerHands = { sampleId: sample.sampleId, memberName: sample.memberName };
  return (
    <details className="nv-disclosure rv-sample__row rv-sample__chatter" open={open}>
      <summary
        onClick={(event) => {
          // One sample open at a time: never two « Valider et envoyer » in sight (Design, 04/12).
          event.preventDefault();
          onOpen();
        }}
      >
        <span className="nv-avatar nv-avatar--sm" aria-hidden="true">
          {sample.memberName.charAt(0)}
        </span>
        <span className="rv-sample__who">
          <span className="nv-disclosure__title">
            {sample.memberName} · {sample.creatorName} · {weekLabel(sample.weekStart)}
          </span>
          <span className="rv-sample__sub">{counts}</span>
        </span>
      </summary>
      {open ? (
        <div className="rv-sample__queued">
          <SampleSummary sample={sample} />
          <div className="rv-sample__list rv-sample__list--inset">
            <Conversations sample={sample} zone={zone} hands={hands} />
          </div>
          <div className="rv-sample__foot">
            <p className="rv-faint">
              Rien ne part sans toi. Un point retiré n’est jamais montré à {sample.memberName}. Le tirage est
              gardé, tu peux le revérifier.
            </p>
            {failed ? <p className="rv-faint">Pas envoyé : réessaie dans un instant.</p> : null}
            <button
              type="button"
              className={neon ? 'nv-btn nv-btn--neon' : 'nv-btn nv-btn--soft'}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setFailed(false);
                void approveSample(sample.sampleId)
                  .then(() => queryClient.invalidateQueries({ queryKey: SAMPLES_KEY }))
                  .catch(() => {
                    setFailed(true);
                  })
                  .finally(() => {
                    setBusy(false);
                  });
              }}
            >
              Valider et envoyer à {sample.memberName}
            </button>
          </div>
        </div>
      ) : null}
    </details>
  );
}

/**
 * The owner's queue, at the head of Équipe › Rapports (ADR 0170 § 33): the newest sample of each chatter waiting for
 * his go, one open at a time. `neon` when the page has no other neon in sight.
 */
export function SampleQueuePanel({ zone, neon }: { zone: string; neon: boolean }): JSX.Element | null {
  const queue = useSampleQueue(true);
  // null: the first one opens by itself; 'none': he folded it.
  const [choice, setChoice] = useState<WeeklySampleId | 'none' | null>(null);
  if (queue.isError) {
    return (
      <Panel className="rv-sample" eyebrow="À valider avant que tes chatteurs le voient">
        <PanelSection>
          <Failure
            inline
            onRetry={() => {
              void queue.refetch();
            }}
          />
        </PanelSection>
      </Panel>
    );
  }
  const samples = queue.data?.samples ?? [];
  if (samples.length === 0) return null;
  const opened =
    choice === 'none'
      ? null
      : samples.some((s) => s.sampleId === choice)
        ? choice
        : (samples[0]?.sampleId ?? null);
  return (
    <Panel
      className="rv-sample nv-enter"
      eyebrow="À valider avant que tes chatteurs le voient"
      title={
        samples.length === 1
          ? '1 échantillon attend ton OK'
          : `${String(samples.length)} échantillons attendent ton OK`
      }
    >
      <div className="rv-sample__list">
        {samples.map((sample) => (
          <QueuedSample
            key={sample.sampleId}
            sample={sample}
            open={sample.sampleId === opened}
            onOpen={() => {
              setChoice(sample.sampleId === opened ? 'none' : sample.sampleId);
            }}
            zone={zone}
            neon={neon}
          />
        ))}
      </div>
    </Panel>
  );
}
