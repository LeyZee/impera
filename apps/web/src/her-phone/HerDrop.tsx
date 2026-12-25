import {
  ContentDropIdSchema,
  DROP_FORMAT_RULES,
  type ContentDrop,
  type ContentRequest,
  type DropCategory,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { KindMark } from './KindMark';
import { VoiceRecorder } from './VoiceRecorder';
import { PHONE_NAMES } from './names';
import { paidWords, toMake } from './orders';
import { Row, Rows } from './parts';
import { shareSent } from './sending';
import { closeDrop, openDrop, say, useDropAsk, type DropAsk } from './store';

import { OrderIcon } from '@/fan-orders/OrderIcon';
import { dayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { RefuseDialog } from '@/screens/content/ContentPage';
import { DropSheet } from '@/screens/content/DropSheet';
import { startScriptDrop, useContent } from '@/screens/content/api';
import { landDrop, rereadDrops, useSendsHeld } from '@/screens/content/land';
import {
  DROP_TILES,
  dueNow,
  dueOf,
  isInterrupted,
  onTheirWay,
  shotMomentHint,
  shotMomentOf,
  toRedo,
  toShoot,
} from '@/screens/content/model';
import { useLiveSends } from '@/screens/content/sends';
import { HER_ORDERS_KEY, useHerOrders } from '@/screens/orders/api';
import { awaitsDrop, isLate, kindOf, nameOf } from '@/screens/orders/model';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Ring } from '@/shell/figures/figures';

/** A script asked with its structure is shot card by card, on its own page: never one choice of files. */
const isScripted = (request: ContentRequest): boolean =>
  request.category === 'script' && request.structureVersionId !== null;

/**
 * The « + » of her bar and what it opens (maquette validée par Charles le 24/12): what the agency waits for, then
 * anything else she wants to send, then what is on its way. One sheet over the page she is on, whatever it is.
 */
export function HerDrop(): JSX.Element {
  const ask = useDropAsk();
  const client = useQueryClient();
  // Read here for the dot alone: something of hers is late or for today.
  const content = useContent().data;
  const today = dayOf(useNow(), readerZone());
  const due = content === undefined ? 0 : dueNow(toShoot(content.requests, content.drops), today).length;
  const [sent, setSent] = useState<ContentDrop | null>(null);
  useSendsHeld();
  return (
    <>
      <button
        type="button"
        className="nv-rail__item hp-plus"
        aria-haspopup="dialog"
        aria-expanded={ask !== null}
        aria-label={due === 0 ? 'Déposer' : `Déposer, ${String(due)} pour aujourd’hui`}
        onClick={() => {
          openDrop({ kind: 'list' });
        }}
      >
        <span className="hp-plus__disc" data-due={due > 0 || undefined}>
          <Icon name="add" size={20} />
        </span>
      </button>
      {ask === null ? null : (
        <Asked
          ask={ask}
          onSent={(drop) => {
            setSent(drop);
          }}
        />
      )}
      {sent === null ? null : (
        <Sent
          drop={sent}
          onClose={() => {
            setSent(null);
            rereadDrops(client);
          }}
        />
      )}
    </>
  );
}

function Asked({ ask, onSent }: { ask: DropAsk; onSent: (drop: ContentDrop) => void }): JSX.Element | null {
  const client = useQueryClient();
  const content = useContent().data;
  const orders = useHerOrders().data;
  if (ask.kind === 'list') return <DropList />;
  if (ask.kind === 'order') {
    // Being read: nothing yet, rather than a list that would jump.
    if (orders === undefined) return null;
    const order = orders.find((one) => one.id === ask.order && awaitsDrop(one));
    if (order === undefined) return <DropList />;
    return (
      <DropSheet
        category="custom_order"
        request={null}
        order={order}
        onClose={closeDrop}
        onDropped={(drop, files) => {
          closeDrop();
          landDrop(client, drop, files);
          void client.invalidateQueries({ queryKey: HER_ORDERS_KEY });
          onSent(drop);
        }}
      />
    );
  }
  const request =
    ask.request === null
      ? null
      : (content?.requests.find((one) => one.id === ask.request && one.state === 'open') ?? null);
  // Its request is gone, or not read yet: the list says what there is.
  if (ask.request !== null && request === null) return <DropList />;
  if (ask.kind === 'cannot')
    return request === null ? null : (
      <RefuseDialog
        request={request}
        onClose={closeDrop}
        onRefused={() => {
          closeDrop();
          rereadDrops(client);
          say('L’agence est prévenue');
        }}
      />
    );
  if (ask.kind === 'brief') return request === null ? null : <Brief request={request} />;
  return (
    <DropSheet
      category={ask.category}
      request={request}
      record={
        DROP_FORMAT_RULES[ask.category].kinds.every((kind) => kind === 'audio')
          ? (add) => <VoiceRecorder onRecorded={add} />
          : undefined
      }
      onClose={closeDrop}
      onDropped={(drop, files) => {
        closeDrop();
        landDrop(client, drop, files);
        onSent(drop);
      }}
    />
  );
}

/** The « + » sheet. */
function DropList(): JSX.Element {
  const content = useContent();
  const navigate = useNavigate();
  const sends = useLiveSends();
  const now = useNow();
  const today = dayOf(now, readerZone());
  const paid = toMake(useHerOrders().data ?? [], now);
  const { data } = content;
  const asked = data === undefined ? [] : toShoot(data.requests, data.drops);
  const redo = data === undefined ? [] : toRedo(data.redone, data.drops);
  const moving = data === undefined ? [] : onTheirWay(data.drops);
  const cut = moving.some((drop) => drop.files.some((file) => isInterrupted(file, sends.get(file.id))));
  return (
    <Dialog title="Déposer" className="hp-sheet" onClose={closeDrop}>
      {content.isError && data === undefined ? (
        <p className="hp-quiet">Ce que l’agence attend ne se charge pas : vérifie ta connexion.</p>
      ) : null}
      {asked.length + redo.length === 0 ? null : (
        <Part title="L’agence attend">
          <Rows>
            {redo.map((one) => (
              <Row
                key={one.dropId}
                mark={<KindMark category={one.category} />}
                title={PHONE_NAMES[one.category]}
                detail={one.redo.sentence}
                end={<span data-warn="">à refaire</span>}
                onOpen={() => {
                  openDrop({ kind: 'drop', category: one.category, request: null });
                }}
              />
            ))}
            {asked.map((item) => {
              const { request } = item;
              const category = item.kind === 'script' ? item.drop.category : item.request.category;
              const due = request === null ? null : dueOf(request.dueOn, today);
              return (
                <Row
                  key={item.kind === 'script' ? item.drop.id : item.request.id}
                  mark={<KindMark category={category} />}
                  title={PHONE_NAMES[category]}
                  detail={due?.text}
                  warn={due?.late === true || request?.redo != null}
                  onOpen={() => {
                    if (item.kind === 'script') {
                      closeDrop();
                      void navigate({ to: '/contenu/script/$dropId', params: { dropId: item.drop.id } });
                    } else openDrop({ kind: 'brief', request: item.request.id });
                  }}
                />
              );
            })}
          </Rows>
        </Part>
      )}
      {paid.length === 0 ? null : (
        <Part title={paid.length === 1 ? 'Un fan attend' : 'Des fans attendent'}>
          <Rows>
            {paid.map((order) => (
              <Row
                key={order.id}
                mark={<OrderIcon kind={kindOf(order)} size="sm" />}
                title={`${order.fanName} · ${nameOf(order)}`}
                detail={paidWords(order, now)}
                warn={order.redo !== null || isLate(order, now)}
                onOpen={() => {
                  openDrop({ kind: 'order', order: order.id });
                }}
              />
            ))}
          </Rows>
        </Part>
      )}
      <Part title={asked.length + redo.length + paid.length === 0 ? 'Que veux-tu envoyer ?' : 'Autre chose'}>
        <div className="hp-kinds">
          {DROP_TILES.map((category) => (
            <Kind key={category} category={category} />
          ))}
        </div>
      </Part>
      <Part title="Déjà déposé">
        <Rows>
          <Row
            icon="upload"
            title="Mes contenus"
            detail={cut ? 'Un envoi s’est arrêté' : null}
            warn={cut}
            end={moving.length === 0 ? null : `${String(moving.length)} en route`}
            onOpen={() => {
              closeDrop();
              void navigate({ to: '/contenu' });
            }}
          />
        </Rows>
      </Part>
    </Dialog>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="hp-part">
      <h3 className="nv-eyebrow">{title}</h3>
      {children}
    </section>
  );
}

function Kind({ category }: { category: DropCategory }): JSX.Element {
  return (
    <button
      type="button"
      className="hp-kind"
      onClick={() => {
        openDrop({ kind: 'drop', category, request: null });
      }}
    >
      <KindMark category={category} />
      <span>{PHONE_NAMES[category]}</span>
    </button>
  );
}

/** One request, read before she shoots: when, what is wanted, and her two answers. */
function Brief({ request }: { request: ContentRequest }): JSX.Element {
  const navigate = useNavigate();
  const today = dayOf(useNow(), readerZone());
  const [dropId] = useState(() => ContentDropIdSchema.parse(crypto.randomUUID()));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const moment = shotMomentOf(request);
  const hint = shotMomentHint(request);
  const due = dueOf(request.dueOn, today).text;
  const begin = (): void => {
    if (!isScripted(request)) {
      openDrop({ kind: 'drop', category: request.category, request: request.id });
      return;
    }
    setBusy(true);
    setFailed(false);
    // Its id drawn once: a tap replayed after a cut network answers the same script.
    startScriptDrop({ id: dropId, requestId: request.id })
      .then((script) => {
        closeDrop();
        void navigate({ to: '/contenu/script/$dropId', params: { dropId: script.drop.id } });
      })
      .catch(() => {
        setFailed(true);
        setBusy(false);
      });
  };
  return (
    <Dialog
      title={PHONE_NAMES[request.category]}
      lead={moment === null ? due : `${due} · ${moment}`}
      className="hp-sheet"
      onClose={closeDrop}
    >
      <p className="hp-brief">{request.reason}</p>
      {hint === null ? null : <p className="hp-quiet">{hint}</p>}
      {request.redo === null || request.dropId !== null ? null : (
        <p className="hp-brief hp-brief--redo">
          <b>À refaire</b>
          {request.redo.sentence}
        </p>
      )}
      {failed ? (
        <p className="hp-quiet" role="alert">
          Ton script n’a pas pu s’ouvrir : réessaie dans un instant.
        </p>
      ) : null}
      {request.dropId === null ? (
        <div className="hp-acts">
          <button
            type="button"
            className="nv-btn nv-btn--neon nv-btn--lg"
            data-autofocus
            disabled={busy}
            onClick={begin}
          >
            {isScripted(request) ? 'Commencer' : 'Déposer'}
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--lg"
            onClick={() => {
              openDrop({ kind: 'cannot', request: request.id });
            }}
          >
            Je ne peux pas
          </button>
        </div>
      ) : (
        // Her drop for it still goes up (recette CRE-12): no second drop, she finishes the one on its way.
        <p className="hp-quiet">Ton dépôt est en route. S’il s’arrête, reprends-le dans Mes contenus.</p>
      )}
    </Dialog>
  );
}

/** What she just sent, leaving: a ring that fills, then « C'est arrivé ». She may close it, it goes on. */
function Sent({ drop, onClose }: { drop: ContentDrop; onClose: () => void }): JSX.Element {
  const sends = useLiveSends();
  const { share, state } = shareSent(
    drop.files.map((file) => file.id),
    sends,
  );
  const percent = Math.floor(share * 100);
  return (
    <Dialog
      title={state === 'done' ? 'C’est arrivé' : state === 'cut' ? 'L’envoi s’est arrêté' : 'Ça part'}
      className="hp-sheet"
      onClose={onClose}
    >
      <div className="hp-sent">
        <Ring
          className="hp-sent__ring"
          share={share}
          label={`${String(percent)} % envoyés`}
          colour="var(--nv-ink)"
        >
          {state === 'done' ? <Icon name="done" size={20} /> : `${String(percent)} %`}
        </Ring>
        <p role="status">
          {state === 'done'
            ? 'Merci, l’agence s’occupe du reste.'
            : state === 'cut'
              ? 'Reprends-le dans Mes contenus, rien n’est perdu.'
              : state === 'waiting'
                ? 'Pas de réseau : ça reprend tout seul dès qu’il revient.'
                : 'Garde Impera ouverte. Si tu la quittes, l’envoi attend ton retour.'}
        </p>
      </div>
      <div className="hp-acts">
        <button type="button" className="nv-btn nv-btn--soft nv-btn--lg" data-autofocus onClick={onClose}>
          Fermer
        </button>
      </div>
    </Dialog>
  );
}
