import type { CreatorId, FanWaitingItem } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { FANS_ERRORS, fansErrorKind, useWaiting } from './api';
import './fans.css';
import { byUrgency, verdictOf } from './model';
import { CutIslands, Line, Verdict, useAiSwitch, useNow } from './parts';

import { useCreators } from '@/creators/api';
import { creatorsSearch } from '@/creators/search';
import { Reader } from '@/screens/tracking/Reader';
import '@/screens/tracking/tracking.css';
import { ChatArt, CrownArt } from '@/shell/art/EmptyArt';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure, Skeleton } from '@/shell/states';

/** The line open beside the list: his conversation, and the creator it belongs to. */
export interface Open {
  readonly creatorId: CreatorId;
  readonly conversationId: string;
}

/**
 * « À répondre » (écran des fans, maquette validée le 27/11), in place of Suivi for the owner and an active manager:
 * across every creator they follow, those who wait and whom nobody answers, then those Lyah or a human is on, then
 * those the agent does not answer, who waits longest first in each, each line with her name and the capsule. A line opens his conversation beside the list, with a link to
 * all her fans. Empty when all is well, and it says why. Read only: one answers in Reveal.
 */
export function AnswerPage({
  nav,
  canAddCreator,
  opened,
  onOpen,
}: {
  nav: ReactNode;
  canAddCreator: boolean;
  /**
   * The line open, when the address holds it (recette 04/12, L07-11), with the way to change it; left out, the page
   * keeps it itself.
   */
  opened?: Open | null;
  onOpen?: (open: Open | null) => void;
}): JSX.Element {
  const waiting = useWaiting();
  const creators = useCreators();
  const now = useNow();
  const { cuts, failure, switchAi, undo } = useAiSwitch();
  const [own, setOwn] = useState<Open | null>(null);
  const open = opened === undefined ? own : opened;
  const setOpen = onOpen ?? setOwn;
  const page = waiting.data;
  const items = byUrgency(page?.items ?? [], now);
  const nameOf = (creatorId: string): string =>
    creators.data?.find((one) => one.id === creatorId)?.displayName ?? 'Sa créatrice';
  const verdict = page === undefined ? null : verdictOf(page, now);
  const many = (page?.perCreator.length ?? 0) > 1;

  const list = (
    <Panel className="fa-panel">
      {verdict === null ? null : <Verdict verdict={verdict} />}
      {failure === null ? null : (
        <p className="fa-failure" role="alert">
          {failure}
        </p>
      )}
      {waiting.isError && page === undefined ? (
        fansErrorKind(waiting.error) === 'unavailable' ? (
          <Failure
            inline
            onRetry={() => {
              void waiting.refetch();
            }}
          />
        ) : (
          <p className="fa-empty" role="alert">
            {FANS_ERRORS[fansErrorKind(waiting.error)]}
          </p>
        )
      ) : waiting.isPending ? (
        <Skeleton className="fa-skeleton">
          {[0, 1, 2].map((row) => (
            <i key={row} className="nv-skeleton__bar fa-skeleton__row" />
          ))}
        </Skeleton>
      ) : items.length === 0 ? (
        <p className="fa-empty">
          {many
            ? 'Lyah répond à chaque fan de tes créatrices. Tous leurs fans sont dans l’onglet Fans de chacune.'
            : 'Lyah répond à chacun de ses fans. Tous ses fans sont dans l’onglet Fans de sa fiche.'}
        </p>
      ) : (
        <>
          <div className="fa-head" aria-hidden="true">
            <span>Fan</span>
            <span className="fa-num">Attend</span>
            <span className="fa-num">Dépensé</span>
            <span className="fa-num">Dernier achat</span>
            <span className="fa-num">Scripts achetés</span>
            <span className="fa-cap-head">Lyah</span>
          </div>
          <ul className="nv-list fa-list" aria-label="Fans à qui répondre">
            {items.map((item: FanWaitingItem) => (
              <Line
                key={`${item.creatorId}:${item.fanId}`}
                item={item}
                now={now}
                creatorName={nameOf(item.creatorId)}
                open={item.conversationId !== null && item.conversationId === open?.conversationId}
                onOpen={() => {
                  if (item.conversationId !== null)
                    setOpen({ creatorId: item.creatorId, conversationId: item.conversationId });
                }}
                onSwitch={(to) => void switchAi(item.creatorId, item, to)}
              />
            ))}
          </ul>
        </>
      )}
      <p className="fa-note">
        On ne répond pas d’ici : la conversation se lit ici, la réponse s’écrit dans Reveal.
      </p>
    </Panel>
  );

  return (
    <Page className={open === null ? 'tr-page' : 'tr-page tr-is-reading'}>
      <PageHeader
        title={screenLabel('/suivi')}
        // One short line, as every tab of a section has one (COH-01): the verdict below is the answer.
        lead="Qui attend, puis qui n’a pas Lyah, toutes tes créatrices."
        tabs={nav}
      />
      {creators.isSuccess && creators.data.length === 0 ? (
        canAddCreator ? (
          <Empty
            plate
            art={<CrownArt />}
            title="Aucune créatrice pour l’instant"
            action={
              <Link to="/creatrices" className="nv-btn nv-btn--soft nv-btn--sm">
                Aller à Créatrices
              </Link>
            }
          >
            Ajoute ta première créatrice : ses fans qui attendent arriveront ici dès que sa session Reveal
            sera reliée.
          </Empty>
        ) : (
          <Empty plate art={<ChatArt />} title="Rien pour toi pour l’instant">
            Les fans des créatrices qui te sont confiées arrivent ici.
          </Empty>
        )
      ) : (
        <div className={open === null ? 'fa-sheet' : 'fa-sheet fa-sheet--reading'}>
          {open === null ? (
            list
          ) : (
            <div className="tr-layout tr-is-reading fa-layout">
              <div className="tr-side fa-side">{list}</div>
              <Reader
                key={open.conversationId}
                creatorId={open.creatorId}
                conversationId={open.conversationId}
                canDecide
                backLabel={screenLabel('/suivi')}
                creatorLink={
                  <Link className="fa-all" to="/creatrices" search={creatorsSearch('fans', open.creatorId)}>
                    {nameOf(open.creatorId)} · Tous ses fans ›
                  </Link>
                }
                onClose={() => {
                  setOpen(null);
                }}
              />
            </div>
          )}
        </div>
      )}
      <CutIslands cuts={cuts} onUndo={(conversationId) => void undo(conversationId)} />
    </Page>
  );
}
