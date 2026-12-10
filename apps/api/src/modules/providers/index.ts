/** Public entry point of the `providers` module (ADR 0002, ADR 0016). Other modules import this file only. */
import type { AiProvider, ConnectionService, ConnectionSignal } from '@impera/contracts';
import { parseEncryptionKeys, type Database, type EncryptionKey } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import {
  connectProvider,
  disconnectProvider,
  listProviderStatuses,
  createRefusalReporter,
  probeProvider,
  reverifyAll,
  reverifyProvider,
  updateProviderSettings,
  type ConnectionsDeps,
} from './application/connections';
import { createKeyCache } from './application/key-cache';
import type { ProvidersApi } from './application/providers-api';
import { connectionServiceOf } from './domain/connection-signal';
import type { Clock, CredentialStore } from './domain/ports';
import type { ActivityReader } from './domain/probe';
import { createPostgresActivityReader } from './infra/activity.reader';
import { createElevenLabsProbe } from './infra/elevenlabs.probe';
import { createElevenLabsVerifier } from './infra/elevenlabs.verifier';
import { createGoogleVerifier } from './infra/google.verifier';
import type { FetchLike } from './infra/http';
import { createLlmProbe, type GatewayTest } from './infra/llm.probe';
import { createMemoryCredentialStore } from './infra/memory.store';
import { createMistralVerifier } from './infra/mistral.verifier';
import { createPostgresCredentialStore } from './infra/postgres.store';
import { createProvidersRoutes, type ProvidersRoutesOptions } from './infra/routes';
import { createXaiVerifier } from './infra/xai.verifier';

export { ProviderNotConnected } from './application/connections';
export { resealProviderCredentials } from './infra/postgres.store';
export { nextAction } from './domain/next-action';
export { createMemoryCredentialStore };
export type { GatewayTest } from './infra/llm.probe';

/** The verified services' base addresses, each optional. */
type VerifierBaseUrls = Partial<Record<'xai' | 'google' | 'elevenlabs' | 'mistral', string>>;

/** Spreads `{ baseUrl }` only when one is given: the verifiers keep their real address otherwise. */
const at = (baseUrl: string | undefined): { baseUrl?: string } => (baseUrl === undefined ? {} : { baseUrl });

export interface ProvidersDeps {
  readonly store: CredentialStore;
  readonly fetch: FetchLike;
  /** Where each service is reached; its real address when absent. The recette sandbox's fake world (ADR 0075). */
  readonly baseUrls?: VerifierBaseUrls;
  readonly clock?: Clock;
  /** Null in production: there the dashboard is the only source of keys (ADR 0016). */
  readonly environmentKeys: ((provider: AiProvider) => string | undefined) | null;
  /** Called after each change, for the live stream of the Services section (SSE, fiche P3-03 point 5). */
  readonly onChange?: (provider: AiProvider) => void;
  /**
   * The API and the worker are separate processes in production: each reloads the saved keys this often, so a key
   * pasted in the dashboard or turned red by the job reaches the other one. Off when absent (tests).
   */
  readonly reloadEveryMs?: number;
  readonly onReloadError?: (error: unknown) => void;
  /**
   * `connection_state_changed` (Telegram P3-12), wired by the composition root: what the module saw of a service, the
   * outbox keeping the transitions only.
   */
  readonly publishConnectionState?: (
    service: ConnectionService,
    signal: ConnectionSignal,
    correlationId: string,
  ) => Promise<unknown>;
  /**
   * The gateway's tiny real call (ADR 0091 § 7), late-bound: the gateway is built after this module, on its keys.
   * Absent, Grok, Gemini and Mistral have no « Essai réel ».
   */
  readonly testConnection?: GatewayTest;
  /** Each service's calls of the last 24 hours (`llm_calls`); absent, the lines say nothing of them. */
  readonly activity?: ActivityReader;
  readonly onActivityError?: (error: unknown) => void;
}

/** ElevenLabs' month as its last check read it, for Consommation IA (ADR 0091 § 7). */
interface VoiceQuota {
  readonly used: number;
  readonly limit: number;
  readonly resetsAt: Date | null;
  readonly plan: 'free' | 'paid' | null;
  readonly readAt: Date;
}

export interface ProvidersModule extends ProvidersApi {
  readonly name: 'providers';
  /** The `ApiKeySource` handed to the LLM gateway and the speech client. */
  readonly apiKeySource: (provider: AiProvider) => string | undefined;
  /** The `SavedModelSource` handed to the LLM gateway: the vision model saved with Google's key. */
  readonly savedModelSource: (provider: AiProvider) => string | undefined;
  /** Loads the saved keys into memory, then keeps reloading them; call once at start-up. */
  readonly start: () => Promise<void>;
  /** Stops the periodic reload, before the database closes. */
  readonly stop: () => void;
  /** `/v1/settings/providers`, behind the guard given here. */
  readonly routes: (options: ProvidersRoutesOptions) => FastifyPluginAsyncZod;
  /** ElevenLabs' characters of the month, null while it is not connected or its account was never read. */
  readonly voiceQuota: () => Promise<VoiceQuota | null>;
}

export function createProvidersModule(deps: ProvidersDeps): ProvidersModule {
  const cache = createKeyCache(deps.store, deps.environmentKeys);
  const connections: ConnectionsDeps = {
    store: deps.store,
    clock: deps.clock ?? { now: () => new Date() },
    verifiers: [
      createXaiVerifier({ fetch: deps.fetch, ...at(deps.baseUrls?.xai) }),
      createGoogleVerifier({
        fetch: deps.fetch,
        compareWith: 'gemini-4-argon',
        ...at(deps.baseUrls?.google),
      }),
      createElevenLabsVerifier({ fetch: deps.fetch, ...at(deps.baseUrls?.elevenlabs) }),
      createMistralVerifier({ fetch: deps.fetch, ...at(deps.baseUrls?.mistral) }),
    ],
    probes: [
      createElevenLabsProbe({ fetch: deps.fetch, ...at(deps.baseUrls?.elevenlabs) }),
      ...(deps.testConnection === undefined
        ? []
        : (['xai', 'google', 'mistral'] as const).map((provider) =>
            createLlmProbe(provider, deps.testConnection ?? noGateway),
          )),
    ],
    ...(deps.activity !== undefined && { activity: deps.activity }),
    ...(deps.onActivityError !== undefined && { onActivityError: deps.onActivityError }),
    onChange: async (provider) => {
      await cache.reload();
      deps.onChange?.(provider);
    },
    hasEnvironmentKey: (provider) => deps.environmentKeys?.(provider) !== undefined,
    onSignal: async (provider, signal) => {
      const service = connectionServiceOf(provider);
      if (service === null || deps.publishConnectionState === undefined) return;
      await deps.publishConnectionState(service, signal, `providers:${provider}`);
    },
  };
  const reportRefusedKey = createRefusalReporter(connections, cache);
  const api: ProvidersApi = {
    list: () => listProviderStatuses(connections),
    connect: (provider, key, by) => connectProvider(connections, provider, key, by),
    reverify: (provider) => reverifyProvider(connections, provider),
    reverifyAll: () => reverifyAll(connections),
    reportRefusedKey,
    updateSettings: (provider, settings) => updateProviderSettings(connections, provider, settings),
    disconnect: (provider, by) => disconnectProvider(connections, provider, by),
    probe: (provider) => probeProvider(connections, provider),
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    ...api,
    name: 'providers',
    apiKeySource: (provider) => cache.lookup(provider),
    savedModelSource: (provider) => cache.savedModel(provider),
    async start() {
      const { reloadEveryMs } = deps;
      if (reloadEveryMs !== undefined && timer === undefined) {
        timer = setInterval(() => {
          cache.reload().catch((error: unknown) => deps.onReloadError?.(error));
        }, reloadEveryMs);
        timer.unref();
      }
      await cache.reload();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    routes: (options) => createProvidersRoutes(api, options),
    async voiceQuota() {
      const stored = await deps.store.find('elevenlabs');
      if (stored?.quota == null || stored.charactersLeft === null) return null;
      return {
        used: Math.max(0, stored.quota.limit - stored.charactersLeft),
        limit: stored.quota.limit,
        resetsAt: stored.quota.resetsAt,
        plan: stored.quota.plan,
        readAt: stored.verifiedAt,
      };
    },
  };
}

const noGateway: GatewayTest = () => Promise.reject(new Error('gateway not bound'));

export interface ProvidersStartOptions {
  /** The admin connection (`provider_credentials` is revoked from the application role). */
  readonly adminDb: Database;
  /**
   * CREDENTIALS_ENCRYPTION_KEYS. Required in production (config.ts); without it, in development, keys are kept in
   * memory and lost at restart.
   */
  readonly encryptionKeys: string | undefined;
  /** Development keys from the environment, null in production (ADR 0016). */
  readonly environmentKeys: Partial<Record<AiProvider, string | undefined>> | null;
  /**
   * The saved keys could not be loaded (the environment keys still apply, the next reload tries again), one of them
   * no longer decrypts (`UnreadableProviderKey`), or they are kept in memory only (`ProviderKeysInMemory`).
   */
  readonly onLoadError: (error: unknown) => void;
  readonly publishConnectionState?: ProvidersDeps['publishConnectionState'];
  /** The recette sandbox's fake world (ADR 0075); the real services when absent. */
  readonly baseUrls?: VerifierBaseUrls;
  /** The gateway's « Essai réel », late-bound (`ProvidersDeps.testConnection`). */
  readonly testConnection?: GatewayTest;
}

const KEY_RELOAD_MS = 30_000;

/** A saved key none of CREDENTIALS_ENCRYPTION_KEYS opens: an encryption key was dropped before the re-encryption. */
class UnreadableProviderKey extends Error {
  constructor(provider: AiProvider) {
    super(
      `la clé ${provider} enregistrée ne se déchiffre plus avec CREDENTIALS_ENCRYPTION_KEYS : remets l'ancienne clé de chiffrement (runbooks/rotate-secrets.md) ou recolle la clé`,
    );
    this.name = 'UnreadableProviderKey';
  }
}

/** Development without CREDENTIALS_ENCRYPTION_KEYS: said once at start-up, as keys pasted then vanish at restart. */
class ProviderKeysInMemory extends Error {
  constructor() {
    super(
      'CREDENTIALS_ENCRYPTION_KEYS absente : les clés collées dans Réglages restent en mémoire et disparaissent au redémarrage',
    );
    this.name = 'ProviderKeysInMemory';
  }
}

/** The module as the composition root builds it: Postgres store when there is an encryption key, keys loaded. */
export async function startProvidersModule(options: ProvidersStartOptions): Promise<ProvidersModule> {
  const environment = options.environmentKeys;
  if (options.encryptionKeys === undefined) options.onLoadError(new ProviderKeysInMemory());
  const module = createProvidersModule({
    store:
      options.encryptionKeys === undefined
        ? createMemoryCredentialStore()
        : createPostgresCredentialStore({
            adminDb: options.adminDb,
            keys: parseEncryptionKeys(options.encryptionKeys, 'CREDENTIALS_ENCRYPTION_KEYS'),
            onUnreadable: (provider) => {
              options.onLoadError(new UnreadableProviderKey(provider));
            },
          }),
    fetch,
    ...(options.baseUrls !== undefined && { baseUrls: options.baseUrls }),
    environmentKeys: environment === null ? null : (provider) => environment[provider],
    reloadEveryMs: KEY_RELOAD_MS,
    onReloadError: options.onLoadError,
    ...(options.publishConnectionState !== undefined && {
      publishConnectionState: options.publishConnectionState,
    }),
    ...(options.testConnection !== undefined && { testConnection: options.testConnection }),
    activity: createPostgresActivityReader(options.adminDb),
    onActivityError: options.onLoadError,
  });
  await module.start().catch(options.onLoadError);
  return module;
}

/**
 * `pnpm ops:check-keys` (ADR 0028 § 7): how many saved AI service keys the given encryption keys open, read only,
 * no call to any provider.
 */
export async function checkProviderKeys(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<{ readonly total: number; readonly unreadable: readonly AiProvider[] }> {
  const saved = await createPostgresCredentialStore({ adminDb, keys }).list();
  return {
    total: saved.length,
    unreadable: saved
      .filter((credential) => credential.key === null)
      .map((credential) => credential.provider),
  };
}

/**
 * The saved keys this copy of CREDENTIALS_ENCRYPTION_KEYS opens, by service, for `pnpm evals --key-from-crm`: the owner
 * pastes a key in Réglages › Modèles IA and never in a file (ADR 0016), so a run on his own computer reads it where
 * he put it. Read only; a key that does not open is left out. The caller keeps the values in memory and never shows,
 * logs or writes one.
 */
export async function readSavedProviderKeys(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<Partial<Record<AiProvider, string>>> {
  const saved = await createPostgresCredentialStore({ adminDb, keys }).list();
  return Object.fromEntries(
    saved.flatMap((credential) => (credential.key === null ? [] : [[credential.provider, credential.key]])),
  );
}
