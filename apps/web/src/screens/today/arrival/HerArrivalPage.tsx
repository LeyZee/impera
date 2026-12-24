import type { HerArrivalMessage } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { HER_ARRIVAL_KEY, sayReread, useHerArrival } from './api';
import { mediaLine, messageName, messageText, messageWhen, otherWords, otherWordsMax } from './model';
import './her-arrival.css';

import { useGrowingArea } from '@/lib/growing-area';
import { NOT_SENT } from '@/screens/agenda/api';
import { readMineAgain, writeToAgency } from '@/screens/today/to-agency/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * « Tes premiers messages » (« ok maquette », Charles, 24/12), opened from her Aujourd'hui: what each new fan receives
 * in her name. She rereads them once, says one her way (it reaches the agency as any message of hers), sends her voice
 * from Contenu. No figure here.
 */
export function HerArrivalPage(): JSX.Element {
  const read = useHerArrival();
  return (
    <Page className="har-page">
      <PageHeader
        eyebrow={<Link to="/aujourdhui">Aujourd’hui</Link>}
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

function Messages({ messages }: { messages: readonly HerArrivalMessage[] }): JSX.Element {
  const [saying, setSaying] = useState<HerArrivalMessage | null>(null);
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  // Her voice is the page's one neon gesture, while she has not reread it.
  const voice = messages.find((one) => one.media === 'voice' && !one.read);
  return (
    <div className="har">
      <div className="har-cards">
        {messages.map((message) => {
          const media = mediaLine(message);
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
                  <p>
                    {media.title}
                    {media.detail === null ? null : <small>{media.detail}</small>}
                  </p>
                  <Link
                    to="/contenu"
                    search={{ depot: 'mass_dm', pour: 'bienvenue' }}
                    className={`nv-btn ${message.id === voice?.id ? 'nv-btn--neon' : 'nv-btn--soft'}`}
                  >
                    {media.gesture}
                  </Link>
                </div>
              )}
              {sent.has(message.id) ? (
                <p className="har-told" role="status">
                  C’est parti. L’agence te répond dans Aujourd’hui.
                </p>
              ) : (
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
            setSent((before) => new Set([...before, saying.id]));
            setSaying(null);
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
  if (messages.every((one) => one.read)) return <p className="har-told">Tu les as relus.</p>;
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
              if (outcome.kind === 'ok') await client.invalidateQueries({ queryKey: HER_ARRIVAL_KEY });
              else setFailed(outcome.kind === 'refused' ? NOT_SENT.failed : NOT_SENT[outcome.kind]);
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
              void readMineAgain(client);
              onSent();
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
