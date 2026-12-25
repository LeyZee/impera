import { PushTestResultSchema } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import {
  PUSH_KEY_URL,
  pushState,
  readServerKey,
  turnOffPush,
  turnOnPush,
  type PushState,
  type TurnOnOutcome,
} from './push';

export const STATE_WORDS: Readonly<Record<PushState, string>> = {
  on: 'Cet appareil reçoit les notifications d’Impera.',
  off: 'Les notifications sont coupées sur cet appareil.',
  denied:
    'Les notifications d’Impera sont refusées sur cet appareil. Pour les rouvrir : réglages du téléphone ou du navigateur, puis Impera, puis Notifications.',
  needs_install: 'Sur iPhone, les notifications n’arrivent que dans Impera installée sur l’écran d’accueil.',
  unsupported: 'Ce navigateur ne reçoit pas de notifications.',
};

const FAILURE_WORDS: Readonly<Record<Exclude<TurnOnOutcome, 'on'>, string>> = {
  denied: 'Refusé : rien ne sonnera sur cet appareil.',
  failed: 'L’activation n’a pas abouti. Réessaie dans un instant.',
  needs_install: STATE_WORDS.needs_install,
  unsupported: STATE_WORDS.unsupported,
};

/** « Envoyée » only when a push service took it for one device at least. */
async function sendTest(): Promise<string> {
  const failed = 'L’envoi n’a pas abouti.';
  const response = await fetch('/v1/notifications/test', { method: 'POST', credentials: 'include' }).catch(
    () => null,
  );
  if (response?.status === 404) return 'Aucun appareil abonné sur ce compte : active d’abord.';
  if (response?.ok !== true) return failed;
  const read = PushTestResultSchema.safeParse(await response.json().catch(() => null));
  return read.success && read.data.sent > 0 ? 'Envoyée : elle arrive dans quelques secondes.' : failed;
}

export interface ThisDevice {
  /** Null until the browser says. */
  readonly state: PushState | null;
  readonly busy: boolean;
  /** What the last gesture gave. */
  readonly note: string | null;
  /** The server's key is read: « Activer » may ask the question from the touch itself (iOS, see push.ts). */
  readonly ready: boolean;
  readonly keyFailed: boolean;
  readonly turnOn: () => void;
  readonly turnOff: () => void;
  readonly test: () => void;
  /** Reads the browser again, after its settings were changed outside of Impera. */
  readonly check: () => void;
}

/** This device's notifications: what it receives now, and the gestures that change it. */
export function useThisDevice(): ThisDevice {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const serverKey = useQuery({
    queryKey: [PUSH_KEY_URL],
    queryFn: readServerKey,
    enabled: state === 'off',
    staleTime: Infinity,
  });
  const key = serverKey.data;

  useEffect(() => {
    let live = true;
    void pushState().then((read) => {
      if (live) setState(read);
    });
    return () => {
      live = false;
    };
  }, []);

  const act = async (work: () => Promise<string | null>): Promise<void> => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await work());
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  };

  return {
    state,
    busy,
    note,
    ready: key !== undefined,
    keyFailed: serverKey.isError,
    turnOn: () => {
      if (key === undefined) return;
      void act(async () => {
        const outcome = await turnOnPush(key);
        return outcome === 'on' ? null : FAILURE_WORDS[outcome];
      });
    },
    turnOff: () => {
      void act(async () => {
        await turnOffPush();
        return null;
      });
    },
    test: () => {
      void act(sendTest);
    },
    check: () => {
      void act(async () =>
        (await pushState()) === 'denied' ? 'Toujours bloqué par les réglages de cet appareil.' : null,
      );
    },
  };
}
