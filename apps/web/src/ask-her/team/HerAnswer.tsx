import type { ConversationId, CreatorId, QuestionStory, TeamQuestion } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX } from 'react';

import { KeepIt } from '../KeepIt';
import { readTeamAgain, tellSaid, tellUsed, useTeamQuestions } from '../api';
import { agoWords, failureWords } from '../words';

import { COPIED_WORDS, useCopy } from './CopyWords';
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
  const { questions, stories } = read.data;
  const waiting = stories
    .filter((story) => story.saidAt === null)
    .flatMap((story) => {
      const question = questions.find((one) => one.id === story.questionId);
      return question === undefined || question.state === 'waiting' ? [] : [{ story, question }];
    })
    .sort((a, b) => a.story.askedAt.localeCompare(b.story.askedAt));
  const [first] = waiting;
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
  const { state, copy } = useCopy(question.answer ?? '', words);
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
    <section className="ah-answer" aria-label={refused ? 'Elle n’en parle pas' : `${creatorName} a répondu`}>
      <p className="ah-muted">
        {refused ? `${creatorName} n’en parle pas` : `${creatorName} a répondu`}
        {'. '}
        {question.question}
      </p>
      {refused ? (
        <p className="ah-value">Change de sujet avec lui.</p>
      ) : (
        <p className="ah-value" ref={words}>
          {question.answer}
        </p>
      )}
      {!refused && !toFans ? <KeepIt /> : null}
      {question.mine ? null : (
        <dl className="ah-story">
          <div>
            <dt>Demandé par</dt>
            <dd>
              {story.askedBy}, {agoWords(story.askedAt, now, readerZone())}
            </dd>
          </div>
          {story.fanSaid === null ? null : (
            <div>
              <dt>Le fan disait</dt>
              <dd>« {story.fanSaid} »</dd>
            </div>
          )}
          {story.toldSince === null ? null : (
            <div>
              <dt>On lui a dit</dt>
              <dd>« {story.toldSince} »</dd>
            </div>
          )}
        </dl>
      )}
      <div className="ah-answer__acts">
        {toFans ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            aria-live="polite"
            onClick={() => {
              void copy();
              void tellUsed(creatorId, question.id);
            }}
          >
            <Icon name={state === 'copied' ? 'ok' : 'copy'} />
            {state === 'idle' ? 'Copier sa réponse' : COPIED_WORDS[state]}
          </button>
        ) : null}
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm"
          disabled={busy}
          onClick={() => void done()}
        >
          {toFans ? 'Je lui ai dit' : 'J’ai lu'}
        </button>
      </div>
      {failed === null ? null : (
        <p className="ah-failed" role="alert">
          {failed}
        </p>
      )}
    </section>
  );
}
