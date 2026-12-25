import { PUSH_TITLE_MAX, type CreatorId, type PushMessage } from '@impera/contracts';

/** What a phone says, pure: never the question nor who asks, they stay in Impera behind a login. */

export function roundNotice(count: number): PushMessage {
  return {
    title: count === 1 ? 'Ton équipe te demande une chose' : `Ton équipe te demande ${String(count)} choses`,
    body: 'Réponds quand tu veux, dans Aujourd’hui.',
    url: '/aujourdhui',
  };
}

/** Opens her sheet where « Ce que l'équipe lui demande » is: no line of the Dashboard says it (recette 25/12). */
export function lateNotice(creatorId: CreatorId, creatorName: string, count: number): PushMessage {
  return {
    title: `${creatorName} · sans réponse`.slice(0, PUSH_TITLE_MAX),
    body:
      count === 1
        ? 'Une question de l’équipe attend toujours sa réponse.'
        : `${String(count)} questions de l’équipe attendent toujours ses réponses.`,
    url: `/creatrices?onglet=persona&creatrice=${creatorId}`,
  };
}

export const roundKey = (creatorId: string, moment: string): string =>
  `creator-questions:${creatorId}:${moment}`;
export const lateKey = (firstId: string): string => `creator-questions-late:${firstId}`;
