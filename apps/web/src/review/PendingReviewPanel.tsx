import type { RemarkDecision } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { FaultDialog, LEVEL_TEXT } from './FaultDialog';
import { askedOf, leftToRead, titleOf, whenOf, type QueuedRemark } from './pending';
import { decideRemark, PENDING_KEY, usePendingRemarks } from './pending-api';
import './pending.css';

import { useCreators } from '@/creators/api';
import { useAppHold, type HoldResult } from '@/reports/Hold';
import { signedAmountText } from '@/reports/model';
import { Avatar } from '@/shell/Avatar';
import { Panel } from '@/shell/layout';
import { Failure } from '@/shell/states';

/**
 * What the code saw of the shifts, before its chatter reads it (ADR 0170 §§ 49 to 52; « OK maquette », Charles 23/12):
 * the owner's alone, in Équipe › Rapports. One point at a time, one person after the other: sent, taken out, or kept
 * for later. A decision is held five seconds, then never changes.
 */
export function PendingReviewPanel({ zone, now }: { zone: string; now: Date }): JSX.Element | null {
  const creators = useCreators();
  const queue = usePendingRemarks(creators.data ?? []);
  const client = useQueryClient();
  const hold = useAppHold();
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  const [later, setLater] = useState<readonly string[]>([]);
  /** The points sent, each with whom it went to: by point, so that one taken back leaves the others' names. */
  const [sentPoints, setSentPoints] = useState<ReadonlyMap<string, string>>(new Map());
  const [writing, setWriting] = useState(false);

  const left = leftToRead(queue.remarks, handled, later);
  const [current] = left;
  const sentTo = [...new Set(sentPoints.values())];

  if (current === undefined) {
    if (queue.isError) {
      return (
        <Panel className="rp-group" title="Avant d’envoyer un bilan">
          <Failure inline onRetry={queue.refetch} />
        </Panel>
      );
    }
    // Nothing waited: no card. Something did, and he has just read it all: said once.
    if (handled.size === 0) return null;
    return (
      <Panel className="rp-group nv-enter" title="Tout est lu">
        {sentTo.length === 0 ? null : (
          <p className="rp-group__text">
            {sentTo.length === 1
              ? `${sentTo[0] ?? ''} trouve ses points dans Moi › Mon bilan.`
              : 'Chacun trouve ses points dans Moi › Mon bilan.'}
          </p>
        )}
      </Panel>
    );
  }

  const { remark } = current;
  const waitsWords = remark.faultCode !== null && remark.fault === null;
  const isLater = later.includes(remark.remarkId);
  const at = handled.size + (isLater ? 0 : later.filter((id) => !handled.has(id)).length) + 1;

  const decide = (decision: RemarkDecision): void => {
    const { remarkId, memberName } = remark;
    const { creatorId } = current;
    const title = titleOf(remark);
    const sent = decision === 'sent';
    setHandled((before) => new Set([...before, remarkId]));
    if (sent) setSentPoints((before) => new Map([...before, [remarkId, memberName]]));
    const unsend = (): void => {
      setSentPoints((before) => new Map([...before].filter(([id]) => id !== remarkId)));
    };
    const back = (): void => {
      setHandled((before) => new Set([...before].filter((id) => id !== remarkId)));
      unsend();
    };
    hold.hold(
      {
        title: sent ? `Envoi à ${memberName}` : 'Retiré du bilan',
        text: title,
        onCancel: back,
      },
      async (): Promise<HoldResult> => {
        const outcome = await decideRemark(remarkId, { creatorId, decision }).catch(() => 'failed' as const);
        void client.invalidateQueries({ queryKey: PENDING_KEY });
        if (outcome === 'decided')
          return { ok: true, title: sent ? `Envoyé à ${memberName}` : 'Retiré du bilan', text: title };
        if (outcome === 'failed') back();
        // Nothing left: the point is over, and he has nothing new to read.
        else unsend();
        return {
          ok: false,
          title: sent ? `Rien n’a été envoyé à ${memberName}` : 'Le point n’a pas été retiré',
          text:
            outcome === 'gone'
              ? 'La conversation a changé depuis : ce point n’a plus lieu d’être.'
              : 'Il revient dans la liste. Réessaie dans un instant.',
        };
      },
    );
  };

  return (
    <>
      <Panel
        className="rp-group rvp nv-enter"
        eyebrow={`Avant de l’envoyer à ${remark.memberName}`}
        actions={
          <span className="rvp-count nv-num">
            {at} sur {handled.size + left.length}
          </span>
        }
      >
        <div className="rvp-point nv-swap" key={remark.remarkId}>
          <div className="rvp-head">
            <Avatar kind="chatter" name={remark.memberName} size={40} />
            <div>
              <h2 className="nv-h2">{titleOf(remark)}</h2>
              <p className="rvp-hint">
                {remark.fanName}, chez {current.creatorName}
              </p>
            </div>
          </div>
          <div className="rvp-body">
            <Quote point={current} zone={zone} now={now} />
            <Told
              point={current}
              onEdit={() => {
                setWriting(true);
              }}
            />
          </div>
          <div className="rvp-foot">
            <Link
              to="/suivi/conversations"
              search={{ conversation: remark.conversationId, creatrice: current.creatorId }}
              className="nv-btn nv-btn--plain rvp-see"
            >
              Voir la conversation
            </Link>
            {left.length === 1 ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                onClick={() => {
                  setLater((before) => [...before.filter((id) => id !== remark.remarkId), remark.remarkId]);
                }}
              >
                Plus tard
              </button>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              onClick={() => {
                decide('withdrawn');
              }}
            >
              {remark.kind === 'fault' ? 'Pas une faute' : 'Ne pas envoyer'}
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--soft rvp-send"
              onClick={() => {
                if (waitsWords) setWriting(true);
                else decide('sent');
              }}
            >
              {waitsWords ? 'Écrire l’explication' : 'Envoyer'}
            </button>
          </div>
        </div>
      </Panel>
      {writing && remark.faultCode !== null ? (
        <FaultDialog
          faultCode={remark.faultCode}
          saved={remark.fault}
          sends={waitsWords}
          onSaved={() => {
            if (waitsWords) decide('sent');
          }}
          onClose={() => {
            setWriting(false);
          }}
        />
      ) : null}
    </>
  );
}

/** What was written, as it stands: neutral bubbles, each with what it asked and what the fan did. */
function Quote({ point, zone, now }: { point: QueuedRemark; zone: string; now: Date }): JSX.Element {
  const lines = point.remark.excerpt;
  return (
    <ol className="rvp-quote" aria-label={`Ce que ${point.remark.memberName} a écrit`}>
      {lines.map((line, index) => (
        <li key={line.messageId}>
          <time dateTime={line.at}>{whenOf(line.at, lines[index - 1]?.at ?? null, zone, now)}</time>
          <div className="nv-bubble rvp-bubble">
            {line.text === '' ? null : line.text}
            <small>{askedOf(line)}</small>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** What the chatter will read beside it. */
function Told({ point, onEdit }: { point: QueuedRemark; onEdit: () => void }): JSX.Element {
  const { remark } = point;
  if (remark.faultCode === null) {
    return (
      <dl className="rvp-told">
        <div>
          <dt>{remark.memberName} lira</dt>
          <dd>« Il a acheté ce que tu lui as proposé. »</dd>
        </div>
        {remark.earned === null ? null : (
          <div>
            <dt>Rapporté</dt>
            <dd className="rvp-earned nv-num">
              {signedAmountText(remark.earned.minor, remark.earned.currency)}
            </dd>
          </div>
        )}
      </dl>
    );
  }
  if (remark.fault === null) {
    return (
      <dl className="rvp-told">
        <div>
          <dt>À écrire une seule fois</dt>
          <dd>
            {remark.memberName} a besoin de comprendre pourquoi. Ton explication resservira à chaque fois.
          </dd>
        </div>
      </dl>
    );
  }
  const { fault } = remark;
  return (
    <div className="rvp-told">
      <dl className="rvp-told">
        {fault.fanFeeling === '' ? null : (
          <div>
            <dt>Ce que le fan ressent</dt>
            <dd>{fault.fanFeeling}</dd>
          </div>
        )}
        {fault.alternative.length === 0 ? null : (
          <div>
            <dt>Une autre façon de faire</dt>
            {fault.alternative.map((line, index) => (
              <dd key={`${String(index)}-${line}`}>« {line} »</dd>
            ))}
          </div>
        )}
        <div>
          <dt>Dans son bilan, jamais dans sa paie</dt>
          <dd>{LEVEL_TEXT[fault.level]}</dd>
        </div>
      </dl>
      <button type="button" className="nv-btn nv-btn--plain rvp-edit" onClick={onEdit}>
        Modifier l’explication
      </button>
    </div>
  );
}
