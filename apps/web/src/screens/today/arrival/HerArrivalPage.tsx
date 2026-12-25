import type { HerArrivalMessage } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { HER_ARRIVAL_KEY, sayReread, useHerArrival } from './api';
import {
  depositOf,
  herVersion,
  mediaLine,
  messageName,
  messageText,
  messageWhen,
  otherWords,
  otherWordsMax,
  purposeOf,
} from './model';
import './her-arrival.css';

import { useGrowingArea } from '@/lib/growing-area';
import { NOT_SENT } from '@/screens/agenda/api';
import { DropSheet } from '@/screens/content/DropSheet';
import { useContent } from '@/screens/content/api';
import { landDrop, useSendsHeld } from '@/screens/content/land';
import { useLiveSends } from '@/screens/content/sends';
import '@/screens/content/content.css';
import { readMineAgain, useMyMessages, writeToAgency } from '@/screens/today/to-agency/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * « Tes premiers messages » (« ok maquette », Charles, 24/12), opened from her Aujourd'hui: what each new fan receives
 * in her name. She rereads them once, says one her way (it reaches the agency as any message of hers), drops her voice
 * for it without leaving the page. No figure here.
 */
export function HerArrivalPage(): JSX.Element {
  const read = useHerArrival();
  return (
    <Page className="har-page">
      <PageHeader
        eyebrow={
          <Link to="/aujourdhui" className="nv-btn nv-btn--plain nv-btn--sm">
            <Icon name="back" />
            Aujourd’hui
          </Link>
        }
        title="Tes premiers messages"
        lead="Chaque nouveau fan les reçoit. Ils doivent sonner comme toi."
      />
      {read.data === undefined ? (
        read.isError ? (
          <Failure onRetry={() => void read.refetch()} />
        ) : (
          <Skeleton label="Chargement de tes premiers messages…">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </Skeleton>
        )
      ) : read.data.messages.length === 0 ? (
        <Empty plate icon={<Icon name="message" size={20} />} title="Rien à relire">
          L’agence n’a pas encore noté tes premiers messages.
        </Empty>
      ) : (
        <Messages messages={read.data.messages} />
      )}
    </Page>
  );
}

const focused = (node: HTMLElement | null): void => node?.focus();

function Messages({ messages }: { messages: readonly HerArrivalMessage[] }): JSX.Element {
  const [saying, setSaying] = useState<HerArrivalMessage | null>(null);
  const [dropping, setDropping] = useState<HerArrivalMessage | null>(null);
  const [dropped, setDropped] = useState<string | null>(null);
  const client = useQueryClient();
  const drops = useContent().data?.drops ?? [];
  const sends = useLiveSends();
  const mine = useMyMessages().data?.messages ?? [];
  useSendsHeld();
  // The voice still missing is the page's one neon gesture, until she sends it.
  const voice = messages.find(
    (one) => one.media === 'voice' && !one.inPlace && depositOf(one, drops, sends) === null,
  );
  const purpose = dropping === null ? null : purposeOf(dropping);
  return (
    <div className="har">
      <div className="har-cards">
        {messages.map((message) => {
          const media = mediaLine(message);
          const deposit = depositOf(message, drops, sends);
          const version = herVersion(message, mine);
          return (
            <section
              key={message.id}
              className="nv-plate nv-plate--pad har-card"
              aria-label={messageName(message)}
            >
              <h2 className="nv-h3">{messageWhen(message)}</h2>
              <p className="nv-bubble nv-bubble--creator har-words">{messageText(message)}</p>
              {media === null ? null : (
                <div className="har-media">
                  <Icon name={media.icon} size={20} />
                  {/* What became of the one she sent says it all: never beside what was asked. */}
                  {deposit === null ? (
                    <p>
                      {media.title}
                      {media.detail === null ? null : <small>{media.detail}</small>}
                    </p>
                  ) : (
                    <p
                      className={
                        deposit.state === 'refused' || deposit.state === 'cut' ? 'har-failed' : undefined
                      }
                      role="status"
                      tabIndex={-1}
                      ref={dropped === message.id ? focused : undefined}
                    >
                      {deposit.words}
                    </p>
                  )}
                  {deposit?.state === 'cut' ? (
                    <Link to="/contenu" className="nv-btn nv-btn--soft">
                      Reprendre dans Contenu
                    </Link>
                  ) : deposit === null || deposit.state === 'refused' ? (
                    <button
                      type="button"
                      className={`nv-btn ${message.id === voice?.id ? 'nv-btn--neon' : 'nv-btn--soft'}`}
                      onClick={() => {
                        setDropping(message);
                      }}
                    >
                      {media.gesture}
                    </button>
                  ) : null}
                </div>
              )}
              {version === null ? null : (
                <div className="har-mine" role="status">
                  <p className="har-mine__label">Ta version, envoyée à l’agence</p>
                  <p>{version.words}</p>
                  {version.answer === null ? null : (
                    <>
                      <p className="har-mine__label har-mine__answer">Réponse de l’agence</p>
                      <p>{version.answer}</p>
                    </>
                  )}
                </div>
              )}
              {version !== null && version.answer === null ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain har-other"
                  onClick={() => {
                    setSaying(message);
                  }}
                >
                  Je dirais autrement
                </button>
              )}
            </section>
          );
        })}
      </div>
      <Reread messages={messages} />
      {saying === null ? null : (
        <OtherWords
          message={saying}
          onClose={() => {
            setSaying(null);
          }}
          onSent={() => {
            setSaying(null);
          }}
        />
      )}
      {purpose === null ? null : (
        <DropSheet
          category="mass_dm"
          request={null}
          purpose={purpose}
          onClose={() => {
            setDropping(null);
          }}
          onDropped={(drop, files) => {
            // Its button leaves with the drop: the keyboard waits on what became of it.
            setDropped(dropping?.id ?? null);
            setDropping(null);
            landDrop(client, drop, files);
          }}
        />
      )}
    </div>
  );
}

/** Said once for the versions she sees: a text changed since asks again. */
function Reread({ messages }: { messages: readonly HerArrivalMessage[] }): JSX.Element {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [said, setSaid] = useState(false);
  if (messages.every((one) => one.read))
    return (
      // The button leaves with her answer: the keyboard waits on what it said.
      <p className="har-told" role="status" tabIndex={-1} ref={said ? focused : undefined}>
        Tu les as relus.
      </p>
    );
  return (
    <div className="har-end">
      <button
        type="button"
        className="nv-btn nv-btn--soft"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setFailed(null);
          void sayReread(messages.map((one) => one.id))
            .then(async (outcome) => {
              if (outcome.kind === 'ok') {
                setSaid(true);
                await client.invalidateQueries({ queryKey: HER_ARRIVAL_KEY });
              } else setFailed(outcome.kind === 'refused' ? NOT_SENT.failed : NOT_SENT[outcome.kind]);
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        J’ai tout relu
      </button>
      {failed === null ? null : (
        <p className="har-failed" role="alert">
          {failed}
        </p>
      )}
    </div>
  );
}

function OtherWords({
  message,
  onClose,
  onSent,
}: {
  message: HerArrivalMessage;
  onClose: () => void;
  onSent: () => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  // One id for the whole form: a second tap after a cut writes nothing twice.
  const [key] = useState(() => crypto.randomUUID());
  const [text, setText] = useState('');
  const area = useGrowingArea(text);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Dialog
      title="Je dirais autrement"
      lead="L’agence reçoit ta version et te répond."
      busy={busy}
      onClose={onClose}
    >
      <form
        className="har-form"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setFailed(null);
          void writeToAgency({ id: key, kind: 'idea', body: otherWords(message, text) })
            .then((outcome) => {
              if (outcome.kind !== 'ok') {
                setFailed(outcome.kind === 'refused' ? NOT_SENT.failed : NOT_SENT[outcome.kind]);
                return;
              }
              // Her words are shown from what the agency holds: read before the form closes.
              return readMineAgain(client).then(onSent);
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        <p className="har-now">{messageText(message)}</p>
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={id}>
            Ta version
          </label>
          <textarea
            ref={area}
            id={id}
            className="nv-field__control grow-area"
            rows={3}
            maxLength={otherWordsMax(message)}
            value={text}
            data-autofocus
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        {failed === null ? null : (
          <p className="har-failed" role="alert">
            {failed}
          </p>
        )}
        <button type="submit" className="nv-btn nv-btn--neon" disabled={busy || text.trim() === ''}>
          Envoyer
        </button>
      </form>
    </Dialog>
  );
}
