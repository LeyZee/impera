import type {
  ContentDropId,
  CreatorId,
  CreatorLimits,
  PendingSaleClaims,
  PersonaCorrection,
  PersonaVersionSummary,
} from '@impera/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';

import type { TodoItem } from './todo';

import { creatorsQuery } from '@/creators/api';
import { herDrops } from '@/creators/drops/model';
import { correctionsQuery } from '@/creators/persona/corrections';
import { personaVersionsQuery } from '@/creators/persona/source';
import { creatorContentQuery } from '@/creators/scripts/api';
import { agencyCreatorWeekQuery } from '@/creators/week/api';
import { usePendingSaleClaims } from '@/payroll/api';
import { addDays, dayMonth, dayOf, mondayOf, readerZone } from '@/scheduling/time';
import { creatorLimitsQuery } from '@/screens/today/her-limits/api';

/**
 * What her creators and the chatters told the agency and that waits on it (audit des workflows, 24/12): the notification
 * rings once, these lines stay until the thing is settled. A list unread gives no line, as the others of « À faire ».
 */

/** What one creator told, as far as it is read. */
export interface HerSay {
  readonly creatorId: CreatorId;
  readonly name: string;
  readonly limits: CreatorLimits | undefined;
  /** Her stored versions; read only while she stopped something. */
  readonly versions: readonly PersonaVersionSummary[] | undefined;
  readonly corrections: readonly PersonaCorrection[] | undefined;
  /** Her drops that wait to be put out by hand. */
  readonly toPublish: readonly ContentDropId[] | undefined;
  /** Her weeks computed and not validated, by their Monday, the nearest first: she sees none of them yet. */
  readonly draftWeeks: readonly string[];
}

const line = (
  key: string,
  title: string,
  detail: readonly string[],
  where: string,
  creatorId: CreatorId,
  sheet: NonNullable<TodoItem['sheet']>,
): TodoItem => ({
  key,
  tone: 'neutral',
  title,
  detail,
  to: '/creatrices',
  where,
  members: [],
  more: false,
  creatorId,
  sheet,
});

/**
 * What she no longer does and no version in force has been saved since: Lyah already holds to it, her sheet does not say
 * it yet. Unknown versions give nothing: a line never says « not written » of what was not read.
 */
function unwrittenStops({ limits, versions }: HerSay): readonly string[] {
  if (limits === undefined || versions === undefined) return [];
  const active = versions.find((version) => version.isActive);
  const since = active === undefined ? Number.NEGATIVE_INFINITY : Date.parse(active.createdAt);
  return limits.stops.filter((stop) => Date.parse(stop.createdAt) > since).map((stop) => stop.what);
}

/** `forOwner`: only the owner saves her sheet, so only the owner is asked to write in it. */
export function herSayItems(says: readonly HerSay[], forOwner: boolean): TodoItem[] {
  return says.flatMap((say) => {
    const { creatorId, name } = say;
    const stops = forOwner ? unwrittenStops(say) : [];
    const corrections = (say.corrections ?? []).filter((one) => one.state === 'open').length;
    const drops = say.toPublish?.length ?? 0;
    const [week] = forOwner ? say.draftWeeks : [];
    return [
      ...(week === undefined
        ? []
        : [
            {
              ...line(
                `week-${creatorId}-${week}`,
                `Valide la semaine de ${name}`,
                [`Semaine du ${dayMonth(week)} : elle ne la voit pas avant`],
                'Semaine',
                creatorId,
                'agenda',
              ),
              day: week,
            },
          ]),
      ...(stops.length === 0
        ? []
        : [
            line(
              `stops-${creatorId}`,
              `Écris dans la fiche de ${name} ce qu’elle ne fait plus`,
              [`${stops.join(', ')}. Lyah en tient déjà compte.`],
              'Persona',
              creatorId,
              'persona',
            ),
          ]),
      ...(corrections === 0
        ? []
        : [
            line(
              `corrections-${creatorId}`,
              corrections === 1
                ? `Une correction de ${name} à lire`
                : `${String(corrections)} corrections de ${name} à lire`,
              [],
              'Persona',
              creatorId,
              'persona',
            ),
          ]),
      ...(drops === 0
        ? []
        : [
            line(
              `drops-${creatorId}`,
              drops === 1 ? `Un dépôt de ${name} à publier` : `${String(drops)} dépôts de ${name} à publier`,
              [],
              'Contenu',
              creatorId,
              'content',
            ),
          ]),
    ];
  });
}

/** The sales a chatter says he decided, a claim of the reader's own left out: another validator answers it. */
export function saleClaimItem(
  pending: PendingSaleClaims | undefined,
  ownMemberId: string | null,
): TodoItem | null {
  const claims = (pending?.claims ?? []).filter((claim) => claim.memberId !== ownMemberId);
  if (claims.length === 0) return null;
  const names = [...new Set(claims.map((claim) => claim.memberName))];
  return {
    key: 'sale-claims',
    tone: 'neutral',
    title:
      claims.length === 1
        ? 'Une vente signalée par un chatteur à trancher'
        : `${String(claims.length)} ventes signalées par des chatteurs à trancher`,
    detail: [names.join(', ')],
    to: '/paie/quinzaine',
    where: 'Paie',
    members: [],
    more: false,
  };
}

/** The lines above, read for the owner and an active manager; the corrections and her sheet are the owner's alone to settle. */
export function useHerSays(enabled: boolean, forOwner: boolean, ownMemberId: string | null): TodoItem[] {
  const creators = useQuery({ ...creatorsQuery, enabled }).data ?? [];
  const mine = enabled ? creators : [];
  const limits = useQueries({
    queries: mine.map((creator) => ({ ...creatorLimitsQuery(creator.id), enabled: forOwner })),
  });
  const versions = useQueries({
    queries: mine.map((creator, index) => ({
      ...personaVersionsQuery(creator.id),
      enabled: forOwner && (limits[index]?.data?.stops.length ?? 0) > 0,
    })),
  });
  const corrections = useQueries({
    queries: mine.map((creator) => ({ ...correctionsQuery(creator.id), enabled: forOwner })),
  });
  // This week's and the next one's, computed on Sunday evening: only the owner validates them.
  const monday = mondayOf(dayOf(new Date(), readerZone()));
  const mondays = [monday, addDays(monday, 7)];
  const weeks = useQueries({
    queries: mine.flatMap((creator) =>
      mondays.map((week) => ({ ...agencyCreatorWeekQuery(creator.id, week), enabled: forOwner })),
    ),
  });
  const contents = useQueries({ queries: mine.map((creator) => creatorContentQuery(creator.id)) });
  const claim = saleClaimItem(usePendingSaleClaims(enabled).data, ownMemberId);
  return [
    ...herSayItems(
      mine.map((creator, index) => {
        const content = contents[index]?.data;
        return {
          creatorId: creator.id,
          name: creator.displayName,
          limits: limits[index]?.data,
          versions: versions[index]?.data?.versions,
          corrections: corrections[index]?.data,
          draftWeeks: mondays.filter((_, at) => weeks[index * mondays.length + at]?.data?.state === 'draft'),
          toPublish:
            content === undefined
              ? undefined
              : herDrops(content)
                  .filter((drop) => drop.standing === 'to_publish')
                  .map((drop) => drop.dropId),
        };
      }),
      forOwner,
    ),
    ...(claim === null ? [] : [claim]),
  ];
}
