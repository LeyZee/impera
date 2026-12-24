import {
  answersToTell,
  type ConversationId,
  type CreatorId,
  type QuestionStory,
  type TeamQuestion,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX } from 'react';

import { KeepIt } from '../KeepIt';
import { readTeamAgain, tellSaid, useTeamQuestions } from '../api';
import { agoWords, failureWords, quoted } from '../words';

import { CopyHerAnswer } from './CopyHerAnswer';
import '../ask-her.css';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';

/**
 * Her answer at the foot of the conversation whose fan waits for it, until he is told: whoever holds the fan now reads
 * it with what happened before him. One at a time, the oldest first.
 */
export function HerAnswer({
  creatorId,
  creatorName,
  conversationId,
}: {
  creatorId: CreatorId;
  creatorName: string;
  conversationId: ConversationId;
}): JSX.Element | null {
  const read = useTeamQuestions(creatorId, conversationId);
  if (read.data === undefined) return null;
  const [first] = answersToTell(read.data);
  if (first === undefined) return null;
  return (
    <Answer
      key={first.question.id}
      creatorId={creatorId}
      creatorName={creatorName}
      conversationId={conversationId}
      question={first.question}
      story={first.story}
    />
  );
}

/** Too short a window for the story beside the messages: it waits behind who asked. */
const SHORT = '(max-height: 799px)';
/** The same on a computer: who asked and the gestures share one line, what he is about to send stays in sight. */
const TIGHT = `(min-width: 900px) and ${SHORT}`;

function Answer({
  creatorId,
  creatorName,
  conversationId,
  question,
  story,
}: {
  creatorId: CreatorId;
  creatorName: string;
  conversationId: ConversationId;
  question: TeamQuestion;
  story: QuestionStory;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const words = useRef<HTMLParagraphElement>(null);
  const [tall] = useState(() => !window.matchMedia(SHORT).matches);
  const [tight] = useState(() => window.matchMedia(TIGHT).matches);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const refused = question.state === 'refused';
  const toFans = !refused && question.audience === 'fans';
  const done = async (): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await tellSaid(creatorId, question.id, conversationId);
    if (outcome.kind !== 'ok') setFailed(failureWords(outcome));
    await readTeamAgain(client);
    setBusy(false);
  };
  return (
    <section
      className="ah-answer"
      data-strip=""
      data-tight={tight ? '' : undefined}
      aria-label={refused ? 'Elle n’en parle pas' : `${creatorName} a répondu`}
    >
      <div>
        {refused ? (
          <p className="ah-keep">
            <Icon name="blocked" />
            {creatorName} n’en parle pas
          </p>
        ) : (
          <p className="ah-answer__who">{creatorName} a répondu</p>
        )}
        <p className="ah-muted">{question.question}</p>
      </div>
      {refused ? (
        <p className="ah-value">Change de sujet avec lui</p>
      ) : (
        <p className="ah-value" ref={words}>
          {question.answer}
        </p>
      )}
      {!refused && !toFans ? <KeepIt /> : null}
      <div className="ah-answer__line">
        {question.mine ? null : (
          <Story story={story} open={tall} by={tight && toFans ? 'Par' : 'Demandé par'} now={now} />
        )}
        <div className="ah-answer__acts">
          {toFans ? (
            <CopyHerAnswer creatorId={creatorId} question={question} shown={words} short={tight} />
          ) : null}
          <button
            type="button"
            className={`nv-btn ${toFans ? 'nv-btn--plain' : 'nv-btn--soft'} nv-btn--sm`}
            disabled={busy}
            onClick={() => void done()}
          >
            {toFans ? 'Je lui ai dit' : 'J’ai lu'}
          </button>
        </div>
      </div>
      {failed === null ? null : (
        <p className="ah-failed" role="alert">
          {failed}
        </p>
      )}
    </section>
  );
}

/** What happened before whoever holds the fan now: who asked, what the fan said, what he was told since. */
function Story({
  story,
  open,
  by,
  now,
}: {
  story: QuestionStory;
  open: boolean;
  by: string;
  now: Date;
}): JSX.Element {
  const asked = `${by} ${story.askedBy}, ${agoWords(story.askedAt, now, readerZone())}`;
  if (story.fanSaid === null && story.toldSince === null) return <p className="ah-muted">{asked}</p>;
  return (
    <details className="nv-disclosure nv-disclosure--flush ah-told" open={open}>
      <summary>
        <span className="nv-disclosure__title">{asked}</span>
      </summary>
      <dl className="nv-disclosure__body ah-story">
        {story.fanSaid === null ? null : (
          <div>
            <dt>Le fan disait</dt>
            <dd>{quoted(story.fanSaid)}</dd>
          </div>
        )}
        {story.toldSince === null ? null : (
          <div>
            <dt>On lui a dit</dt>
            <dd>{quoted(story.toldSince)}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}
