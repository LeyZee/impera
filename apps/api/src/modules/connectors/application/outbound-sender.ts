import type { ConnectorCapabilities, ExternalRef, Money, SendResult } from '@impera/contracts';

import { SendRefused, type OutboundSender } from '../../conversations';
import { ConnectorFailed, ConnectorUnavailable, PlatformAccountNotFound, SendUnsure } from '../domain/errors';
import {
  ConnectorError,
  KeySendsCeilingReached,
  MessageTextRefused,
  RequestRefused,
  SendOutcomeUnknown,
  ScriptStepAlreadySent,
  ScriptStepByHand,
  ScriptStepDiscounted,
  ScriptStepMediaMissing,
  ScriptStepPriceChanged,
  type PlatformConnector,
} from '../domain/platform-connector';
import type { AccountStore, Clock, ConnectorAccount } from '../domain/ports';

import type { KeySendCheck } from './key-send-check';
import type { ConnectorResolver } from './resolver';
import type { SendByKey } from './send-by-key';

type ConversationKey = Parameters<OutboundSender['sendText']>[0];

/**
 * The writes of ADR 0018 beside the sends of `OutboundSender`, through the same guarded entry point (`run`, writes:
 * true). Each is called only when the connector declares it (`capable`).
 */
export interface ConnectorWrites {
  /**
   * `scripts`: one step of a platform script, priced by the platform; a step already sent, or whose price the platform
   * no longer lists as `expectedPrice` (the one validated), is `SendRefused`.
   */
  sendScriptStep(
    conversation: ConversationKey,
    scriptRef: ExternalRef,
    stepRef: ExternalRef,
    expectedPrice: Money,
    idempotencyKey: string,
  ): Promise<SendResult>;
  /** `fanNoteWrite`: the agency's block of the fan's client note (`platformFanId`: the fan as the platform names him). */
  setFanNote(
    conversation: ConversationKey,
    platformFanId: string,
    text: string,
    idempotencyKey: string,
  ): Promise<void>;
  /** `markRead`. */
  markRead(conversation: ConversationKey): Promise<void>;
  /** `typing`. */
  setTyping(conversation: ConversationKey, on: boolean): Promise<void>;
}

/**
 * The one check of a declared capability (ADR 0018 § 4): the flag, never the method's existence alone. A connector
 * that does not declare it, or lacks the method, is `ConnectorUnavailable`.
 */
function capable<T>(
  connector: PlatformConnector,
  flag: keyof ConnectorCapabilities,
  call: (declared: PlatformConnector) => Promise<T> | undefined,
): Promise<T> {
  if (!connector.capabilities[flag]) throw new ConnectorUnavailable();
  const result = call(connector);
  if (result === undefined) throw new ConnectorUnavailable();
  return result;
}

const isSessionExpired = (error: unknown): boolean =>
  error instanceof ConnectorFailed &&
  error.cause instanceof ConnectorError &&
  error.cause.code === 'session_expired';

/**
 * The `OutboundSender` port of `conversations` (modules.md, inversion), and the other writes of ADR 0018: resolves the
 * conversation's account and connector, and turns a `ConnectorError` into a `DomainError` (`connector_rate_limited`…)
 * the send job records. An expired session also stops the account, as a poll would. Every write goes through the
 * account's write guard (`config.writes`, off by default) before the connector is even built; reading what was sent
 * does not. A script step the platform already lists as sent is refused for good (`SendRefused`, ADR 0018 § 5), and
 * so is one whose price changed on the platform since it was validated (`script_price_changed`), or that carries a
 * reduced price there (`script_step_discounted`, recette 16/11) or has no media left to sell
 * (`script_step_media_missing`).
 */
export function createOutboundSender(deps: {
  readonly accounts: Pick<AccountStore, 'get' | 'setSessionState'>;
  readonly resolver: ConnectorResolver;
  readonly clock: Clock;
  /** Asked once the session is dead and cannot say what became of a send. */
  readonly checkByKey?: KeySendCheck;
  /** Her messages with the agency key once the session is dead (ADR 0213 § 7); absent, nothing leaves without it. */
  readonly sendByKey?: SendByKey;
}): OutboundSender & ConnectorWrites {
  async function run<T>(
    conversation: ConversationKey,
    action: (connector: PlatformConnector, ref: ExternalRef) => Promise<T>,
    writes: boolean,
    byKey?: (account: ConnectorAccount) => Promise<T | null>,
  ): Promise<T> {
    const account = await deps.accounts.get(conversation.creatorId, conversation.platformAccountId);
    if (account === null) throw new PlatformAccountNotFound();
    if (writes && !account.config.writes) {
      throw new SendRefused('connector_writes_disabled', 'Envoi désactivé pour ce compte (garde d’écriture)');
    }
    try {
      if (account.sessionState === 'expired' && byKey !== undefined) {
        const sent = await byKey(account);
        if (sent !== null) return sent;
      }
      const connector = await deps.resolver.forAccount(account);
      if (connector === null) throw new ConnectorUnavailable();
      return await action(connector, { platform: account.platform, id: conversation.platformConversationId });
    } catch (error) {
      if (error instanceof ScriptStepAlreadySent) {
        throw new SendRefused(
          'script_step_already_sent',
          'Étape déjà envoyée à ce fan (historique de la plateforme)',
        );
      }
      if (error instanceof ScriptStepPriceChanged) {
        throw new SendRefused(
          'script_price_changed',
          'Le prix de l’étape a changé sur la plateforme depuis sa validation',
        );
      }
      if (error instanceof ScriptStepDiscounted) {
        throw new SendRefused(
          'script_step_discounted',
          'L’étape a un tarif réduit sur la plateforme : Impera ne vend jamais en remise',
        );
      }
      if (error instanceof ScriptStepMediaMissing) {
        throw new SendRefused(
          'script_step_media_missing',
          'L’étape payante n’a plus de média sur la plateforme : rien n’est parti',
        );
      }
      if (error instanceof ScriptStepByHand) {
        throw new SendRefused('script_step_by_hand', 'L’étape a un GIF : elle s’envoie depuis la plateforme');
      }
      if (error instanceof KeySendsCeilingReached) {
        throw new SendRefused('key_sends_ceiling', 'Plafond d’envois par la clé atteint sur 24 heures');
      }
      if (error instanceof MessageTextRefused) {
        throw new SendRefused(
          'platform_text_refused',
          'La plateforme refuse ce texte (lien, réseau ou paiement externe)',
        );
      }
      if (error instanceof SendOutcomeUnknown) throw new SendUnsure({ cause: error });
      // Said no: the same message would be refused again. A person rewrites it (ADR 0213 § 18).
      if (writes && error instanceof RequestRefused)
        throw new SendRefused('connector_fatal', 'La plateforme a refusé le message');
      if (!(error instanceof ConnectorError)) throw error;
      if (error.code === 'session_expired') {
        await deps.accounts.setSessionState(account.creatorId, account.id, 'expired', {
          correlationId: `send:${conversation.id}`,
          at: deps.clock.now(),
        });
      }
      throw new ConnectorFailed(error.code, { cause: error });
    }
  }

  return {
    sendText: (conversation, text, key) =>
      run(
        conversation,
        (c, ref) => c.sendText(ref, text, key),
        true,
        (account) =>
          deps.sendByKey?.text(account, conversation.platformConversationId, text, key) ??
          Promise.resolve(null),
      ),
    sendMedia: (conversation, media, key) =>
      run(conversation, (c, ref) => c.sendMedia(ref, media, key), true),
    async verifySent(conversation, key) {
      try {
        return await run(conversation, (c, ref) => c.verifySent(ref, key), false);
      } catch (error) {
        if (!isSessionExpired(error)) throw error;
        const byKey = await deps
          .checkByKey?.(
            { id: conversation.platformAccountId, creatorId: conversation.creatorId },
            conversation.platformConversationId,
            key,
          )
          // The key's own trouble says nothing of the send: the session's refusal stands.
          .catch(() => null);
        if (byKey == null) throw error;
        return byKey;
      }
    },
    // The send job's step (ADR 0098): the refs it keeps are the platform's, on the conversation's account.
    sendStep: (conversation, step, expectedPrice, key) =>
      run(
        conversation,
        (c, ref) =>
          capable(c, 'scripts', (d) =>
            d.sendScriptStep?.(
              ref,
              { platform: ref.platform, id: step.scriptRef },
              { platform: ref.platform, id: step.stepRef },
              expectedPrice,
              key,
            ),
          ),
        true,
        (account) =>
          deps.sendByKey?.step(
            account,
            conversation.platformConversationId,
            step.stepRef,
            expectedPrice,
            key,
          ) ?? Promise.resolve(null),
      ),
    sendScriptStep: (conversation, scriptRef, stepRef, expectedPrice, key) =>
      run(
        conversation,
        (c, ref) =>
          capable(c, 'scripts', (d) => d.sendScriptStep?.(ref, scriptRef, stepRef, expectedPrice, key)),
        true,
      ),
    setFanNote: (conversation, platformFanId, text, key) =>
      run(
        conversation,
        (c, ref) =>
          capable(c, 'fanNoteWrite', (d) =>
            d.setFanNote?.({ platform: ref.platform, id: platformFanId }, text, key),
          ),
        true,
      ),
    markRead: (conversation) =>
      run(conversation, (c, ref) => capable(c, 'markRead', (d) => d.markRead?.(ref)), true),
    setTyping: (conversation, on) =>
      run(
        conversation,
        (c, ref) => capable(c, 'typing', (d) => d.setTyping?.(ref, on)),
        true,
        async (account) => {
          // Shown or not, the dead session is not asked: it could only say so again.
          if (deps.sendByKey === undefined) return null;
          if (on) await deps.sendByKey.typing(account, conversation.platformConversationId);
          return undefined;
        },
      ),
  };
}
