import type { PushState } from '@/pwa/push';

export type WelcomeStep = 'install' | 'key' | 'push';

/**
 * What her first launch asks, one screen each (maquette du 24/12): in the browser, Impera on her home screen first, as
 * an iPhone gives the notifications to the installed app alone; then what is not done yet.
 */
export function welcomeSteps({
  standalone,
  installed,
  hasKey,
  push,
}: {
  readonly standalone: boolean;
  readonly installed: boolean;
  readonly hasKey: boolean;
  readonly push: PushState;
}): readonly WelcomeStep[] {
  return [
    ...(standalone || installed ? [] : (['install'] as const)),
    ...(hasKey ? [] : (['key'] as const)),
    ...(push === 'off' ? (['push'] as const) : []),
  ];
}
