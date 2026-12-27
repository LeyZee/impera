import type { Me } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useId, type JSX } from 'react';

import { Select, type SelectOption } from './Select';

import { scopedOf, useCreatorScope } from '@/agent/scope';
import { ChipFace } from '@/creators/CreatorFace';
import { useCreators } from '@/creators/api';
import { creatorsSearch, parseCreatorsSearch, sheetOf } from '@/creators/search';
import { todosAcrossQuery } from '@/screens/tracking/api';

/** The value of « Toutes » in the list: never a creator's id. */
const ALL = 'all';

/** Who gets the selector: the owner and an active manager, who see the agency's views (ADR 0134 § 3). */
export function scopesCreators(me: Pick<Me, 'role' | 'teamScope'>): boolean {
  return me.role === 'owner' || me.teamScope === 'agency';
}

/** The screens the selector applies to: elsewhere it stays in the menu and only keeps the choice. */
const SCOPED = [
  '/',
  '/creatrices',
  '/suivi/conversations',
  '/suivi/fans',
  '/publications/liens',
  '/lyah/a-relire',
] as const;
/**
 * Screens that always show one creator, never « Toutes » (recette L05-030, audit du 21/12): the address may name her,
 * and on « Toutes » they show the first, which the selector says instead of a second selector on the page.
 */
const ONE_CREATOR = ['/publications/liens', '/lyah/a-relire'] as const;
const oneCreatorScreen = (pathname: string): (typeof ONE_CREATOR)[number] | undefined =>
  ONE_CREATOR.find((path) => path === pathname);

export function isScoped(pathname: string): boolean {
  return SCOPED.some((path) => path === pathname);
}

/** « 2 urgences » beside a creator whose queue holds grave lines, so that none hides behind the one chosen (DASH-03). */
function urgencies(count: number): string | undefined {
  return count === 0 ? undefined : count === 1 ? '1 urgence' : `${String(count)} urgences`;
}

/**
 * The creator selector (ADR 0134 § 3): at the head of the menu on a computer, at the head of the page on a phone. It
 * says which creator Messages, Fans, Diffusion › Sources, Lyah › À relire and Créatrices show, « Toutes » for the agency's views, and keeps the
 * choice on the device. On the Dashboard and on Créatrices
 * the choice opens her sheet. Nothing with no creator: there is nothing
 * to choose.
 */
export function CreatorScope({ place }: { place: 'rail' | 'page' }): JSX.Element | null {
  const id = useId();
  const read = useCreators();
  const creators = read.data ?? [];
  const { chosen, choose } = useCreatorScope();
  const pathname = useRouterState({ select: ({ location }) => location.pathname });
  const search: Record<string, unknown> = useRouterState({ select: ({ location }) => location.search });
  const navigate = useNavigate();
  const queue = useQuery({ ...todosAcrossQuery, enabled: creators.length >= 2 });
  if (creators.length === 0) return null;
  // The selector shows only where the choice changes the screen, the same rule on a computer and a phone (L07-01,
  // L07-02): never two filters of creator on one screen. The menu keeps its place, empty, so its tabs do not move.
  const acts = isScoped(pathname);
  if (place === 'page' && !acts) return null;

  // On Créatrices the address is the choice (ADR 0134 § 3): her sheet opened by its address says her name (L07-03).
  const single = oneCreatorScreen(pathname);
  const named =
    (single !== undefined || pathname === '/creatrices') && typeof search['creatrice'] === 'string'
      ? creators.find((creator) => creator.id === search['creatrice'])
      : undefined;
  // The Dashboard is the whole agency (ADR 0200): the selector says « Toutes » there, and a creator chosen opens her page.
  const agency = pathname === '/';
  const current = agency
    ? null
    : (named ?? scopedOf(creators, chosen) ?? (single === undefined ? null : (creators[0] ?? null)));
  const options: SelectOption<string>[] = [
    { value: ALL, label: 'Toutes', lead: <AllFaces /> },
    ...creators.map((creator) => {
      const hint = urgencies(
        queue.data?.creators.find((count) => count.creatorId === creator.id)?.grave ?? 0,
      );
      return {
        value: creator.id,
        label: creator.displayName,
        lead: <ChipFace creator={creator} />,
        ...(hint === undefined ? {} : { hint }),
      };
    }),
  ];

  const onChange = (value: string): void => {
    const next = creators.find((creator) => creator.id === value) ?? null;
    choose(next?.id ?? null);
    if (agency) {
      if (next !== null) void navigate({ to: '/creatrices', search: creatorsSearch('overview', next.id) });
    }
    // On Créatrices the address is the choice: her sheet, or the list for « Toutes », on the tab open.
    else if (pathname === '/creatrices')
      void navigate({
        to: '/creatrices',
        search: creatorsSearch(sheetOf(parseCreatorsSearch(search)), next?.id ?? null),
      });
    // Suivi's conversations name the one open in their address: another creator's would stay on screen, so it is closed.
    else if (pathname === '/suivi/conversations')
      void navigate({ to: '/suivi/conversations', search: {}, replace: true });
    // The address names her: it goes, or the choice (« Toutes » too) would not change the page.
    else if (named !== undefined && single !== undefined) {
      const rest = Object.fromEntries(Object.entries(search).filter(([key]) => key !== 'creatrice'));
      void navigate({ to: single, search: rest, replace: true });
    }
  };

  return (
    <div
      className="nv-scope"
      data-place={place}
      data-idle={acts ? undefined : ''}
      aria-hidden={acts ? undefined : true}
      inert={!acts}
    >
      <label className="nv-scope__label" htmlFor={`${id}-scope`}>
        Créatrice
      </label>
      <Select<string>
        id={`${id}-scope`}
        className="nv-scope__select"
        value={current?.id ?? ALL}
        options={options}
        onChange={onChange}
        listWidth="options"
      />
    </div>
  );
}

/** « Toutes »: three people, one in front (three bare discs did not read as faces; Charles, 21/11). */
function AllFaces(): JSX.Element {
  return (
    <svg className="nv-scope__all" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="5.2" cy="8.6" r="2.7" />
      <path d="M.8 18.4c0-3 1.9-5 4.4-5s4.4 2 4.4 5z" />
      <circle cx="16.8" cy="8.6" r="2.7" />
      <path d="M12.4 18.4c0-3 1.9-5 4.4-5s4.4 2 4.4 5z" />
      <circle cx="11" cy="7.4" r="3.5" />
      <path d="M4.6 19.8c0-3.9 2.8-6.6 6.4-6.6s6.4 2.7 6.4 6.6z" />
    </svg>
  );
}
