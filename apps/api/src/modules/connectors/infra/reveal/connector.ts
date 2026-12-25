import type {
  ConnectorCapabilities,
  ConversationSeniority,
  ConversationSnapshot,
  CreatorNote,
  CreatorProfile,
  ExternalMessage,
  ExternalRef,
  ExternalTransaction,
  FanNote,
  FanPpvStats,
  FanProfile,
  FetchedMedia,
  Money,
  OutboundMedia,
  PlatformFanList,
  PlatformScript,
  SendResult,
  SentScriptStep,
  SessionState,
  VaultMedia,
  VerifyResult,
} from '@impera/contracts';
import { isOurScriptRef } from '@impera/contracts';
import type { z } from 'zod';

import {
  ConnectorError,
  ScriptStepAlreadySent,
  ScriptStepDiscounted,
  ScriptStepMediaMissing,
  ScriptStepPriceChanged,
  type PlatformConnector,
  type ReadIssues,
  type UnreadableConversation,
  type VaultPreview,
} from '../../domain/platform-connector';
import type { ConnectorRegistry, ConnectorSend, SendJournal } from '../../domain/ports';
import { SESSION_WARNING_BEFORE_MS } from '../../domain/session-life';
import {
  downloadVaultFile,
  VaultFileError,
  SYSTEM_FILE_TRANSPORT,
  type DownloadBounds,
  type FileTransport,
  type VaultFileFailure,
} from '../download/vault-file';

import {
  createRevealClient,
  readTolerant,
  REVEAL_API_BASE_URL,
  type RevealCallLog,
  type RevealClient,
  type RevealFetch,
} from './client';
import {
  automationPattern,
  messageOf,
  NO_AUTOMATIONS,
  ppvStatsOf,
  profileOf,
  scriptsOf,
  sentStepsOf,
  seniorityOf,
  snapshotOf,
  transactionOf,
  vaultMediaOf,
  type Automations,
  type OwnMessages,
} from './mapping';
import { withAgencyBlock } from './note';
import { previewBounds, previewLinkOf, readPreviewFile } from './preview';
import { fingerprintOf, isSendOf, type SendContent } from './sends';
import { parseRevealSession, revealTokenExpiry, type RevealSession } from './session';
import {
  REVEAL_ENDPOINTS,
  RevealConversationIdsSchema,
  RevealConversationListEnvelopeSchema,
  type RevealAnswer,
} from './wire';

/** Page sizes of the official client (reveal-api-observed.md § Pagination): no heavier than a chatter. */
const TAKE = {
  conversations: 20,
  messages: 10,
  ppv: 10,
  scripts: 20,
  vault: 10,
  transactions: 10,
  listMembers: 20,
} as const;
/**
 * How long the links of a folder's small pictures are kept in memory (ADR 0138 § 1): never written anywhere, and
 * shorter than a link's own life, so that a folder opened is listed once for all its pictures.
 */
const PREVIEW_LINKS_MS = 3 * 60_000;

/**
 * The hosts Reveal serves vault files from (ADR 0113 § 2), read on the real vault on 16/11 over 300 media of each kind,
 * each named whole, never its parent domain: the signed storage (photos, non-HLS videos, audios, their thumbnails),
 * the photo resizer (the smaller sizes), the HLS videos' CDN (playlists, segments, thumbnails). A host is added by a PR
 * Sécurité reads, never by a setting. The videos' CDN zone was seen on one account only and is not in the site's public
 * code: it may differ from one account to another, so a `host_refused` on a second creator's videos reads that way.
 */
const REVEAL_VIDEO_HOST = 'vz-90090929-421.b-cdn.net';
const REVEAL_FILE_HOSTS: readonly string[] = [
  'dem02.fra1.digitaloceanspaces.com',
  'resize.demoiselles.app',
  REVEAL_VIDEO_HOST,
];
/** The videos' host expects the dashboard's origin header (ADR 0113 § 2, amendment of 16/11): this value, to it alone. */
const REVEAL_VIDEO_REFERER = { host: REVEAL_VIDEO_HOST, value: 'https://dashboard.reveal.me/' } as const;
/** A vault file's bounds (ADR 0113 § 2): a 720-line video of an hour stays under it; past it, nothing is kept. */
const FILE_MAX_BYTES = 2 * 1024 ** 3;
const FILE_TIMEOUT_MS = 10 * 60_000;
/** An HLS video of the vault: an hour in 6-second segments is 600; one key for a file, a few at most. */
const FILE_MAX_SEGMENTS = 2_000;
const FILE_MAX_KEYS = 8;
/** What a failed download is, for the job: the link again later, the media gone, or a file we will never read. */
const FILE_FAILURES: Record<VaultFileFailure, ConnectorError['code']> = {
  expired: 'transient',
  failed: 'transient',
  gone: 'not_found',
  too_large: 'fatal',
  host_refused: 'fatal',
  unsupported: 'fatal',
};
/** A cursor that never ends is a bug or a changed API: stop rather than loop. */
const MAX_PAGES = 500;
/**
 * How many pages of the conversation list are read when it does not come most recent first (ADR 0191, amendment of
 * 21/12/2026): past the client's 200 last conversations, a read a minute would weigh on Reveal's window.
 */
const UNORDERED_PAGES = 10;
/** Two conversations moving during the read may cross: under this, the list still counts as in order. */
const ORDER_SLACK_MS = 60_000;
/** The place told when the list no longer comes most recent first. */
const LIST_ORDER_PLACE = 'conversations.list:(order)';
/** How far back a fan's file is looked for (ADR 0199): the messages since her last answer, never his whole history. */
const FAN_MEDIA_PAGES = 5;
/** Her automations are read again past this age (ADR 0110): two calls, not one per conversation read. */
const AUTOMATIONS_TTL_MS = 15 * 60_000;
/** After a failed read, none are marked for this long: Reveal's window is not spent on a route that answers badly. */
const AUTOMATIONS_FAILED_TTL_MS = 5 * 60_000;
/**
 * `verifySent` reads this many of the newest messages (spec § 5, point 3): two pages of the official client's ten.
 * A watch point (spec § 5): over 20 messages written in the conversation between the attempt and its check, the
 * message would be out of reach and sent again.
 */
const VERIFY_DEPTH = 20;
/**
 * How old a pending attempt must be before it is sent again when Reveal does not list it (spec § 5, point 4): Reveal
 * may list a message it just took late, so a retry sooner than this would send it twice. Until then the retry is
 * `rate_limited` and sends nothing.
 */
const PENDING_SETTLE_MS = 30_000;
/** Our own pace (spec § 5): 20 sends a minute per account, Reveal's 60 well out of reach… */
const SENDS_PER_MINUTE = 20;
const MINUTE_MS = 60_000;
/** …and never two sends in one conversation less than 2 s apart. */
const CONVERSATION_GAP_MS = 2_000;

/**
 * What Reveal lets this adapter do (reveal-api-observed.md, Résumé): every reading (P2-02), and since P2-03 the
 * writes: text, script step, voice note (`sendMedia` takes one audio of the vault and nothing else: the bot never sends
 * a free media), client note, read mark, typing. Every write still goes through the account's write guard first.
 */
const CAPABILITIES: ConnectorCapabilities = {
  unreadWithoutOpen: true,
  sendMedia: true,
  transactions: true,
  markRead: true,
  typing: true,
  realtime: false,
  fanProfile: true,
  fanNoteRead: true,
  fanNoteWrite: true,
  creatorNotes: true,
  creatorProfile: true,
  ppvStats: true,
  scripts: true,
  scriptHistory: true,
  vault: true,
  mediaDownload: true,
  vaultPreview: true,
  fanLists: true,
};

export interface RevealApiConnectorOptions {
  /** The captured session (`null` when none, or not one of Reveal's): every call then fails `session_expired`. */
  readonly session: RevealSession | null;
  readonly fetch: RevealFetch;
  /** `https://api.reveal.me` by default; FakeReveal's in the tests. */
  readonly baseUrl?: string;
  readonly now?: () => Date;
  readonly sleep?: (ms: number) => Promise<void>;
  /** Each call's route, status and duration; never the token, a URL or a body. */
  readonly log?: (entry: RevealCallLog) => void;
  /** The « bot » member's display name, the fallback to know our own messages (spec § 4); `null` when unknown. */
  readonly botDisplayName?: string | null;
  /**
   * The account's `connector_sends` (spec § 5): the ids of our own messages, and the attempts a send records before
   * calling Reveal. Without it, every write is refused: a send nobody records could go twice.
   */
  readonly sends?: SendJournal;
  /** Her welcome's texts told to Impera (`fan-arrival`): Reveal gives the first message only. */
  readonly welcomeTexts?: () => Promise<readonly string[]>;
  /**
   * How file links are reached (ADR 0113 § 2): never the session's client, no header ever sent; resolved and checked by
   * the system by default. FakeReveal's in the tests.
   */
  readonly fileTransport?: FileTransport;
  /** The hosts a file link may name; `REVEAL_FILE_HOSTS` by default. */
  readonly fileHosts?: readonly string[];
  /** FakeReveal serves plain HTTP: the tests only, a real link is HTTPS. */
  readonly fileHttpForTests?: boolean;
}

/** What `prior` found of a key before a send. */
interface Prior {
  readonly key: string;
  readonly send: ConnectorSend | null;
  readonly done: SendResult | null;
}

/** The places of added fields kept between two reads (L09-07): enough for a real change of shape, bounded. */
const DRIFT_PLACES_MAX = 20;
/** A key named as a field, not as an identifier: a letter or `_` first, then letters, digits or `_`. */
const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/u;
/** Stands for an added key whose name may be an identifier. */
const UNNAMED_FIELD = '(unnamed field)';

const isAfter = (iso: string | null, since: Date | undefined): boolean =>
  since === undefined || (iso !== null && Date.parse(iso) > since.getTime());

/**
 * `RevealApiConnector` (reveal-connector-spec.md §§ 3 to 6): Reveal's private API with the « bot » member's captured
 * session. Reads (P2-02) and writes (P2-03); a write is called only behind the account's write guard
 * (`outbound-sender.ts`), and a send is recorded in `connector_sends` before Reveal is called, so it never goes twice.
 * One client per account, built by the registry from the stored session.
 */
export class RevealApiConnector implements PlatformConnector {
  readonly platform = 'reveal' as const;
  readonly capabilities = CAPABILITIES;

  private readonly client: RevealClient | null;
  private readonly modelId: string;
  private readonly expiresAt: number | null;
  private readonly now: () => Date;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly botDisplayName: string | null;
  private readonly sends: SendJournal | null;
  private readonly welcomeTexts: (() => Promise<readonly string[]>) | null;
  private readonly fileTransport: FileTransport;
  private readonly fileBounds: DownloadBounds;
  /** When the sends of the last minute left, for our own pace (spec § 5). */
  private sentAt: number[] = [];
  private readonly lastSendIn = new Map<string, number>();
  /** Fan → conversation, as `listConversations` read them: Reveal has one conversation per fan and model. */
  private readonly conversationOfFan = new Map<string, string>();
  /** The places of the fields Reveal added to an answer since the last `takeReadIssues` (L09-07). */
  private readonly unknownFields = new Set<string>();
  /** The list's items that no longer fit since the last `takeReadIssues`, by conversation (L09-07). */
  private readonly unreadable = new Map<string, UnreadableConversation>();
  /** Her automations as last read (ADR 0110), and when. */
  private automationsRead: { readonly until: number; readonly value: Automations } | null = null;
  /**
   * Folder (`''`: the vault's root) → the links of its small pictures by media, read once and shared by the pictures
   * asked together, until `until` (ADR 0138 § 1). In memory only.
   */
  private readonly previewLinks = new Map<
    string,
    { readonly until: number; readonly links: Promise<Map<string, string | null>> }
  >();

  constructor(options: RevealApiConnectorOptions) {
    const { session } = options;
    this.now = options.now ?? (() => new Date());
    this.modelId = session?.modelId ?? '';
    this.expiresAt = session === null ? null : (revealTokenExpiry(session.bearer)?.getTime() ?? null);
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.botDisplayName = options.botDisplayName ?? null;
    this.sends = options.sends ?? null;
    this.welcomeTexts = options.welcomeTexts ?? null;
    this.fileTransport = options.fileTransport ?? SYSTEM_FILE_TRANSPORT;
    this.fileBounds = {
      hosts: options.fileHosts ?? REVEAL_FILE_HOSTS,
      maxBytes: FILE_MAX_BYTES,
      timeoutMs: FILE_TIMEOUT_MS,
      maxSegments: FILE_MAX_SEGMENTS,
      maxKeys: FILE_MAX_KEYS,
      referer: REVEAL_VIDEO_REFERER,
      ...(options.fileHttpForTests === true ? { allowHttp: true } : {}),
    };
    this.client =
      session === null
        ? null
        : createRevealClient({
            baseUrl: options.baseUrl ?? REVEAL_API_BASE_URL,
            bearer: session.bearer,
            userAgent: session.userAgent,
            fetch: options.fetch,
            now: () => this.now().getTime(),
            sleep: this.sleep,
            log: options.log ?? (() => undefined),
            onUnknownFields: (route, fields) => {
              for (const field of fields) this.notePlace(route, field);
            },
          });
  }

  /**
   * Keeps the place of a field Reveal added (L09-07, suite Sécurité du 10/12). Only plain key names are kept by name: a
   * key that looks like an identifier (an object indexed by id) is told as an unnamed field, so no identifier reaches the
   * alert or the logs; and at most `DRIFT_PLACES_MAX` places between two reads, so keys that change each time cannot
   * grow the set without bound.
   */
  private notePlace(route: string, field: string): void {
    if (this.unknownFields.size >= DRIFT_PLACES_MAX) return;
    const plain = field.split('.').every((segment) => segment === '*' || PLAIN_KEY.test(segment));
    this.unknownFields.add(plain ? `${route}:${field}` : `${route}:${UNNAMED_FIELD}`);
  }

  /** What the reads since the last call could not take whole, then forgotten (L09-07). */
  takeReadIssues(): ReadIssues {
    const issues = {
      unknownFields: [...this.unknownFields].sort(),
      unreadable: [...this.unreadable.values()],
    };
    this.unknownFields.clear();
    this.unreadable.clear();
    return issues;
  }

  /** `GET /models/:modelId` (spec § 2): refused → `expired`; a readable expiry less than 2 h away → `warning`. */
  async health(): Promise<SessionState> {
    if (this.client === null) return 'none';
    try {
      await this.client.get('models.get', REVEAL_ENDPOINTS['models.get'].shape, this.modelId);
    } catch (error) {
      if (error instanceof ConnectorError && error.code === 'session_expired') return 'expired';
      throw error;
    }
    if (this.expiresAt !== null && this.expiresAt - this.now().getTime() < SESSION_WARNING_BEFORE_MS)
      return 'warning';
    return 'valid';
  }

  /**
   * The conversations that moved after `since` (spec § 4). Reveal lists them most recent first, so the read ends with the
   * page that holds the first older one; but the order is checked, never trusted: once a conversation comes after an
   * older one, the read goes on for `UNORDERED_PAGES` pages, whatever they hold, and the owners are told.
   */
  async listConversations(opts: { since?: Date; limit?: number }): Promise<ConversationSnapshot[]> {
    const snapshots: ConversationSnapshot[] = [];
    let previous: number | null = null;
    const list = { inOrder: true, reachedOlder: false };
    await this.conversationPages(
      (item) => {
        const snapshot = snapshotOf(item);
        // A conversation with no message yet (a new subscriber, `lastMessageAt: null`) has nothing to read, wherever
        // Reveal sorts it: passed over, never taken for the end of what moved (grande recette 04/12, where one at the top
        // ended the read and the poll still moved on).
        if (snapshot.lastMessageAt === null && opts.since !== undefined) return true;
        if (snapshot.lastMessageAt !== null) {
          const at = Date.parse(snapshot.lastMessageAt);
          if (previous !== null && at > previous + ORDER_SLACK_MS) list.inOrder = false;
          previous = at;
        }
        if (!isAfter(snapshot.lastMessageAt, opts.since)) {
          list.reachedOlder = true;
          return true;
        }
        snapshots.push(snapshot);
        return opts.limit === undefined || snapshots.length < opts.limit;
      },
      (pagesRead) =>
        list.inOrder ? !list.reachedOlder : opts.since === undefined || pagesRead < UNORDERED_PAGES,
    );
    if (!list.inOrder) this.unknownFields.add(LIST_ORDER_PLACE);
    return snapshots;
  }

  /** `GET /conversations/:id` (spec § 4): the same item as the list's; another model's answers `not_found`. */
  async getConversation(conversationRef: ExternalRef): Promise<ConversationSnapshot> {
    const item = await this.session().get(
      'conversations.get',
      REVEAL_ENDPOINTS['conversations.get'].shape,
      conversationRef.id,
    );
    this.conversationOfFan.set(item.member.id, item.conversation.id);
    return snapshotOf(item);
  }

  /** Oldest first; pages read toward the past until `since`, `limit` or the first message (spec § 4). */
  async fetchMessages(
    conversationRef: ExternalRef,
    opts: { since?: Date; limit?: number },
  ): Promise<ExternalMessage[]> {
    const client = this.session();
    const messages: ExternalMessage[] = [];
    let cursor: string | null = null;
    for (let pages = 0; ; pages++) {
      if (pages === MAX_PAGES) throw runaway('messages.list');
      const page: RevealAnswer<'messages.list'> = await client.get(
        'messages.list',
        REVEAL_ENDPOINTS['messages.list'].shape,
        conversationRef.id,
        [['take', String(TAKE.messages)], ...(cursor === null ? [] : [['cursor', cursor] as const])],
      );
      const own = await this.ownOf(conversationRef.id, page.data);
      const automations = await this.automations();
      for (const item of page.data) {
        if (!isAfter(item.message.createdAt, opts.since)) return messages.reverse();
        // Deleted on Reveal: never read, never answered, never shown to the agent.
        if (item.message.deletedAt !== undefined) continue;
        messages.push(messageOf(item, conversationRef, own, automations));
        if (opts.limit !== undefined && messages.length >= opts.limit) return messages.reverse();
      }
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return messages.reverse();
      cursor = page.pageInfo.endCursor;
    }
  }

  /** `POST /conversations/:id/messages` with the text only (spec § 5), recorded first, never sent twice. */
  async sendText(conversationRef: ExternalRef, text: string, idempotencyKey: string): Promise<SendResult> {
    const prior = await this.prior(conversationRef, idempotencyKey);
    if (prior.done !== null) return prior.done;
    return this.send(conversationRef, prior, { text, scriptRef: null, mediaIds: [] }, () => ({
      message: { content: text, isUnread: true },
      mediaIds: [],
      files: [],
    }));
  }

  /**
   * A voice note only (spec § 5): one audio of the creator's vault, free, which Reveal shows the fan as a voice note
   * with its player (reveal-api-observed.md, E7). Any other media is refused before anything is called: the bot never
   * sends a free media (inventory, 17/10), it sells through the platform's scripts.
   */
  async sendMedia(
    conversationRef: ExternalRef,
    media: OutboundMedia,
    idempotencyKey: string,
  ): Promise<SendResult> {
    const [voice, ...others] = media.mediaRefs;
    if (voice === undefined || others.length > 0 || (media.priceMinor ?? 0) > 0) {
      throw new ConnectorError('fatal', 'reveal sends one free voice note only');
    }
    const prior = await this.prior(conversationRef, idempotencyKey);
    if (prior.done !== null) return prior.done;
    const audio = await this.vaultPages(null, [['mediaType', 'Audio']]);
    if (!audio.some((item) => item.id === voice.id && item.type === 'audio')) {
      throw new ConnectorError('fatal', 'reveal sends voice notes of the vault only');
    }
    return this.send(
      conversationRef,
      prior,
      { text: media.text, scriptRef: null, mediaIds: [voice.id] },
      () => ({ message: { content: media.text, isUnread: true }, mediaIds: [voice.id], files: [] }),
    );
  }

  /**
   * One step of a platform script (spec §§ 5, 6; ADR 0018 § 5): its text, its media and its price as `scripts.list`
   * gives them, never a price of ours. The fan's history is read again just before: a step already sent in this
   * conversation is refused for good (`ScriptStepAlreadySent`), and a history that cannot be read sends nothing. The
   * price `scripts.list` gives must be the one validated (`expectedPrice`), or nothing is sent (`ScriptStepPriceChanged`);
   * a step with a « Tarif réduit » on it sends nothing either (`ScriptStepDiscounted`, recette 16/11), nor does a
   * priced step Reveal lists without any media (`ScriptStepMediaMissing`). The step is found
   * by its own id in the script (`stepRef`): a branch is never found by its place (ADR 0112 § 1). A script of ours
   * created with the key (ADR 0161 § 12) goes by the same checks, its branches being alone on Reveal.
   */
  async sendScriptStep(
    conversationRef: ExternalRef,
    scriptRef: ExternalRef,
    stepRef: ExternalRef,
    expectedPrice: Money,
    idempotencyKey: string,
  ): Promise<SendResult> {
    const prior = await this.prior(conversationRef, idempotencyKey);
    if (prior.done !== null) return prior.done;
    const client = this.session();
    const sequences = await client.get(
      'scriptSequences.list',
      REVEAL_ENDPOINTS['scriptSequences.list'].shape,
      this.modelId,
    );
    const steps = await this.scriptPages([['withConversations', 'false']]);
    // A script of ours created with the key is in no sequence: each of its branches is listed as a script by itself.
    const listedAs = isOurScriptRef(scriptRef.id) ? stepRef.id : scriptRef.id;
    const script = scriptsOf(sequences, steps, () => null).find((item) => item.ref.id === listedAs);
    const step = script?.steps.find((each) => each.ref.id === stepRef.id);
    if (step === undefined) throw new ConnectorError('not_found', 'scripts.list: no such script step');
    const history = sentStepsOf(await this.scriptPages([['conversationId', conversationRef.id]]));
    if (history.some((sent) => sent.stepRef.id === step.ref.id)) throw new ScriptStepAlreadySent();
    if (step.priceMinor !== expectedPrice.amountMinor || step.currency !== expectedPrice.currency) {
      throw new ScriptStepPriceChanged();
    }
    // Never sold at a discount, whatever its full price: the fan would pay what nobody chose.
    if (step.discount !== null) throw new ScriptStepDiscounted();
    const mediaIds = step.media.map((item) => item.ref.id);
    // Its price goes with its media: without one left, the text alone would go for free.
    if (step.priceMinor > 0 && mediaIds.length === 0) throw new ScriptStepMediaMissing();
    return this.send(conversationRef, prior, { text: step.text, scriptRef: step.ref.id, mediaIds }, () => ({
      scriptId: step.ref.id,
      message: { content: step.text, isUnread: true },
      ...(mediaIds.length === 0
        ? { mediaIds: [], files: [] }
        : {
            bundle: {
              type: 'media',
              price: step.priceMinor,
              mediaIds,
              files: [],
              teasingMediaIds: step.previewMedia.map((item) => item.ref.id),
              teasingFiles: [],
            },
          }),
    }));
  }

  /**
   * After a send whose outcome is unknown (spec § 5, point 3): a key never recorded was never sent; one with Reveal's
   * id is sent; one still pending is looked for among the 20 newest messages, and recorded once found.
   */
  async verifySent(conversationRef: ExternalRef, idempotencyKey: string): Promise<VerifyResult> {
    const journal = this.journal();
    const send = await journal.find(idempotencyKey);
    if (send?.platformConversationId !== conversationRef.id) return { status: 'not_found' };
    if (send.platformMessageId !== null) {
      return { status: 'sent', messageRef: { platform: 'reveal', id: send.platformMessageId } };
    }
    const found = await this.lookFor(send);
    return found === null ? { status: 'not_found' } : { status: 'sent', messageRef: found.messageRef };
  }

  /** `PATCH /conversations/:id/read`. */
  async markRead(conversationRef: ExternalRef): Promise<void> {
    await this.session().write(
      'conversations.read',
      REVEAL_ENDPOINTS['conversations.read'].shape,
      conversationRef.id,
    );
  }

  /**
   * `POST /conversations/:id/typing` while `on`; Reveal has no route to stop, the mark fades by itself. The caller
   * repeats it every 3 s during the typing delay, as the official client does (spec § 5).
   */
  async setTyping(conversationRef: ExternalRef, on: boolean): Promise<void> {
    if (!on) return;
    await this.session().write(
      'conversations.typing',
      REVEAL_ENDPOINTS['conversations.typing'].shape,
      conversationRef.id,
    );
  }

  /**
   * The agency's block of the client note (spec § 5): Reveal replaces the note whole, so it is read again just before
   * and only the canvas lines change, on the note as read now, never on an older read (a chatter may have written in
   * between). The same block twice writes once: nothing is sent when the note already says it. Never kept, never
   * logged (ADR 0018 § 1).
   */
  async setFanNote(fanRef: ExternalRef, text: string): Promise<void> {
    const client = this.session();
    const conversationId = await this.conversationOf(fanRef);
    const item = await client.get(
      'conversations.get',
      REVEAL_ENDPOINTS['conversations.get'].shape,
      conversationId,
    );
    const current = item.conversation.note ?? '';
    const note = withAgencyBlock(current, text);
    if (note === null) throw new ConnectorError('fatal', 'the note block holds a line out of the canvas');
    if (note === current) return;
    await client.write('conversations.note', REVEAL_ENDPOINTS['conversations.note'].shape, conversationId, {
      note,
    });
  }

  /** Paid and refunded sales, newest first, until `since` (spec § 4). */
  async listTransactions(opts: { since?: Date }): Promise<ExternalTransaction[]> {
    const client = this.session();
    const transactions: ExternalTransaction[] = [];
    let cursor: string | null = null;
    for (let pages = 0; ; pages++) {
      if (pages === MAX_PAGES) throw runaway('transactions.list');
      const page: RevealAnswer<'transactions.list'> = await client.get(
        'transactions.list',
        REVEAL_ENDPOINTS['transactions.list'].shape,
        this.modelId,
        [
          ['take', String(TAKE.transactions)],
          ['status[]', 'paid'],
          ['status[]', 'refunded'],
          ...(cursor === null ? [] : [['cursor', cursor] as const]),
        ],
      );
      for (const transaction of page.data) {
        if (!isAfter(transaction.createdAt, opts.since)) return transactions;
        transactions.push(transactionOf(transaction));
      }
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return transactions;
      cursor = page.pageInfo.endCursor;
    }
  }

  async getFanProfile(fanRef: ExternalRef): Promise<FanProfile> {
    const client = this.session();
    const conversationId = await this.conversationOf(fanRef);
    const item = await client.get(
      'conversations.get',
      REVEAL_ENDPOINTS['conversations.get'].shape,
      conversationId,
    );
    return profileOf(
      item,
      await client.get('conversations.stats', REVEAL_ENDPOINTS['conversations.stats'].shape, conversationId),
    );
  }

  /**
   * `GET /conversations/:id/stats` alone (« fan repris », 03/12/2026): one call per fan, at his first read, then kept by
   * the caller; never `conversations.get` as well.
   */
  async getConversationSeniority(conversationRef: ExternalRef): Promise<ConversationSeniority> {
    return seniorityOf(
      await this.session().get(
        'conversations.stats',
        REVEAL_ENDPOINTS['conversations.stats'].shape,
        conversationRef.id,
      ),
    );
  }

  /** Read live and handed over: never kept, never logged (ADR 0018 § 1). */
  async getFanNote(fanRef: ExternalRef): Promise<FanNote> {
    const item = await this.session().get(
      'conversations.get',
      REVEAL_ENDPOINTS['conversations.get'].shape,
      await this.conversationOf(fanRef),
    );
    return { text: item.conversation.note ?? '' };
  }

  /** One note per model on Reveal, the same beside every conversation (spec § 4). */
  async getCreatorNotes(): Promise<CreatorNote[]> {
    const model = await this.session().get('models.get', REVEAL_ENDPOINTS['models.get'].shape, this.modelId);
    return model.creatorNote.trim() === '' ? [] : [{ text: model.creatorNote }];
  }

  /**
   * Her bio as every subscriber reads it on her profile (ADR 0154), and what Reveal sends a new one by itself: read
   * only, never written. Openers that do not read leave the bio read all the same; an expired session stops all.
   */
  async getCreatorProfile(): Promise<CreatorProfile> {
    const model = await this.session().get('models.get', REVEAL_ENDPOINTS['models.get'].shape, this.modelId);
    const bio = model.description.trim();
    try {
      const hello = await this.session().get(
        'models.sayHello',
        REVEAL_ENDPOINTS['models.sayHello'].shape,
        this.modelId,
      );
      // Reveal answers 0 where its own default applies: the delay is then not known.
      const delay = model.welcomeMessageDelaySeconds ?? 0;
      return {
        bio,
        arrival: {
          welcome: model.welcomeMessage.trim(),
          welcomeDelaySeconds: delay > 0 ? delay : null,
          openers: hello.enabled ? hello.openers.map((opener) => opener.fanText) : [],
        },
      };
    } catch (error) {
      if (error instanceof ConnectorError && error.code === 'session_expired') throw error;
      return { bio };
    }
  }

  /**
   * Her lists with who is in each (ADR 0209), read only: one call for the lists, then each list's members page by page.
   * A fan who moves between two pages is counted once; one missed is read at the next hour.
   */
  async listFanLists(): Promise<PlatformFanList[]> {
    const client = this.session();
    const lists = await client.get('fanLists.list', REVEAL_ENDPOINTS['fanLists.list'].shape, this.modelId, [
      ['modelId', this.modelId],
    ]);
    const read: PlatformFanList[] = [];
    for (const list of lists) {
      const fanIds = new Set<string>();
      for (let pages = 0, skip = 0; ; pages++) {
        if (pages === MAX_PAGES) throw runaway('fanLists.members');
        const page: RevealAnswer<'fanLists.members'> = await client.get(
          'fanLists.members',
          REVEAL_ENDPOINTS['fanLists.members'].shape,
          list.id,
          [
            ['take', String(TAKE.listMembers)],
            ['skip', String(skip)],
          ],
        );
        for (const member of page.data) fanIds.add(member.id);
        skip += page.data.length;
        if (page.data.length === 0 || skip >= page.total) break;
      }
      read.push({
        id: list.id,
        name: list.name,
        kind: list.type === 'dynamic' ? 'automatic' : 'manual',
        fanIds: [...fanIds],
      });
    }
    return read;
  }

  async getFanPpvStats(fanRef: ExternalRef): Promise<FanPpvStats> {
    const client = this.session();
    const conversationId = await this.conversationOf(fanRef);
    const history = async (kind: 'paid' | 'free') => {
      const pages: RevealAnswer<'conversations.ppvHistory'>[] = [];
      let cursor: string | null = null;
      for (;;) {
        if (pages.length === MAX_PAGES) throw runaway('conversations.ppvHistory');
        const page: RevealAnswer<'conversations.ppvHistory'> = await client.get(
          'conversations.ppvHistory',
          REVEAL_ENDPOINTS['conversations.ppvHistory'].shape,
          conversationId,
          [
            ['take', String(TAKE.ppv)],
            ['kind', kind],
            ...(cursor === null ? [] : [['cursor', cursor] as const]),
          ],
        );
        pages.push(page);
        if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return pages;
        cursor = page.pageInfo.endCursor;
      }
    };
    const paid = await history('paid');
    const free = await history('free');
    const [first] = paid;
    if (first === undefined) throw runaway('conversations.ppvHistory');
    return ppvStatsOf(
      { first, bundles: paid.flatMap((page) => page.bundles) },
      free.flatMap((page) => page.bundles),
    );
  }

  /** Sequences and loose steps (spec § 6); the vault is read only when a name says no moment. */
  async listPlatformScripts(): Promise<PlatformScript[]> {
    const client = this.session();
    const sequences = await client.get(
      'scriptSequences.list',
      REVEAL_ENDPOINTS['scriptSequences.list'].shape,
      this.modelId,
    );
    const steps = await this.scriptPages([['withConversations', 'false']]);
    const named = scriptsOf(sequences, steps, () => null);
    if (named.every((script) => script.moment !== null)) return named;
    const folders = new Map<string, string>();
    for (const media of await this.listVaultMedia({})) {
      if (media.folder !== null) folders.set(media.ref.id, media.folder.name);
    }
    return scriptsOf(sequences, steps, (mediaId) => folders.get(mediaId) ?? null);
  }

  /** The steps already sent in the fan's conversation: Reveal is the only source (ADR 0018 § 5). */
  async getScriptHistory(fanRef: ExternalRef): Promise<SentScriptStep[]> {
    const conversationId = await this.conversationOf(fanRef);
    return sentStepsOf(await this.scriptPages([['conversationId', conversationId]]));
  }

  /** The folders, then each folder's media; without a folder, the media at the vault's root too. */
  async listVaultMedia(opts: { folderRef?: ExternalRef }): Promise<VaultMedia[]> {
    const client = this.session();
    const folders = await client.get('vault.folders', REVEAL_ENDPOINTS['vault.folders'].shape, this.modelId);
    const asked = opts.folderRef;
    const wanted = asked === undefined ? folders : folders.filter((folder) => folder.id === asked.id);
    if (asked !== undefined && wanted.length === 0) {
      throw new ConnectorError('not_found', 'vault.folders: no such folder');
    }
    const media: VaultMedia[] = [];
    const seen = new Set<string>();
    for (const folder of wanted) {
      for (const [position, item] of (await this.vaultPages(folder.id)).entries()) {
        seen.add(item.id);
        media.push(vaultMediaOf(item, folder, position));
      }
    }
    if (asked === undefined) {
      let position = 0;
      for (const item of await this.vaultPages(null)) {
        if (seen.has(item.id)) continue;
        media.push(vaultMediaOf(item, null, position));
        position += 1;
      }
    }
    return media;
  }

  /**
   * One vault file to `path` (ADR 0113): its link read from its folder's page, then downloaded without anything of the
   * session. A link Reveal no longer signs is read again once; the media no longer in its folder is `not_found`.
   */
  async fetchMedia(
    mediaRef: ExternalRef,
    opts: { folderRef: ExternalRef | null; path: string },
  ): Promise<FetchedMedia> {
    for (let attempt = 0; ; attempt++) {
      const item = (await this.vaultPages(opts.folderRef?.id ?? null)).find(
        (media) => media.id === mediaRef.id,
      );
      if (item === undefined)
        throw new ConnectorError('not_found', 'vault.medias: no such media in its folder');
      try {
        return await downloadVaultFile(
          this.fileTransport,
          { url: item.url, isHls: item.isHls ?? false },
          opts.path,
          this.fileBounds,
        );
      } catch (error) {
        if (!(error instanceof VaultFileError)) throw error;
        if (error.reason === 'expired' && attempt === 0) continue;
        throw new ConnectorError(FILE_FAILURES[error.reason], `vault file: ${error.reason}`, {
          cause: error,
        });
      }
    }
  }

  /**
   * One file the fan sent (ADR 0199): its link read from the recent pages of the conversation, then downloaded without
   * anything of the session. Only a media his message carries as his (`incomingMessageMemberId`); a link Reveal no
   * longer signs is read again once.
   */
  async fetchFanMedia(
    conversationRef: ExternalRef,
    messageRef: ExternalRef,
    mediaRef: ExternalRef,
    opts: { path: string },
  ): Promise<FetchedMedia> {
    for (let attempt = 0; ; attempt++) {
      const media = await this.fanMediaOf(conversationRef.id, messageRef.id, mediaRef.id);
      try {
        return await downloadVaultFile(
          this.fileTransport,
          { url: media.url, isHls: media.isHls ?? false },
          opts.path,
          this.fileBounds,
        );
      } catch (error) {
        if (!(error instanceof VaultFileError)) throw error;
        if (error.reason === 'expired' && attempt === 0) continue;
        throw new ConnectorError(FILE_FAILURES[error.reason], `fan file: ${error.reason}`, { cause: error });
      }
    }
  }

  private async fanMediaOf(
    conversationId: string,
    messageId: string,
    mediaId: string,
  ): Promise<{ readonly url: string; readonly isHls?: boolean | undefined }> {
    const client = this.session();
    let cursor: string | null = null;
    for (let pages = 0; pages < FAN_MEDIA_PAGES; pages++) {
      const page: RevealAnswer<'messages.list'> = await client.get(
        'messages.list',
        REVEAL_ENDPOINTS['messages.list'].shape,
        conversationId,
        [['take', String(TAKE.messages)], ...(cursor === null ? [] : [['cursor', cursor] as const])],
      );
      const item = page.data.find((candidate) => candidate.message.id === messageId);
      if (item !== undefined) {
        const media = item.medias.find(
          (candidate) => candidate.id === mediaId && candidate.incomingMessageMemberId !== undefined,
        );
        if (media === undefined || item.authorMessage.memberId === undefined) {
          throw new ConnectorError('not_found', 'messages.list: no file of the fan with this id');
        }
        return media;
      }
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) break;
      cursor = page.pageInfo.endCursor;
    }
    throw new ConnectorError('not_found', 'messages.list: no such message in the recent pages');
  }

  /**
   * ADR 0138: one small picture, by a link fresh from its folder's listing (shared by the pictures asked within a few
   * minutes). A link the platform refuses is listed again once; then `not_found`.
   */
  async readVaultPreview(input: {
    mediaRef: ExternalRef;
    folderRef: ExternalRef | null;
  }): Promise<VaultPreview> {
    const folder = input.folderRef?.id ?? '';
    for (const fresh of [false, true]) {
      const link = (await this.previewLinksOf(folder, fresh)).get(input.mediaRef.id);
      if (link === undefined)
        throw new ConnectorError('not_found', 'vault preview: no such media in the folder');
      if (link === null) throw new ConnectorError('not_found', 'vault preview: no picture for this media');
      const read = await readPreviewFile(this.fileTransport, link, previewBounds(this.fileBounds));
      if (read !== 'expired') return read;
    }
    throw new ConnectorError('not_found', 'vault preview: link refused after a fresh listing');
  }

  private previewLinksOf(folder: string, fresh: boolean): Promise<Map<string, string | null>> {
    const now = this.now().getTime();
    for (const [key, kept] of this.previewLinks) if (kept.until <= now) this.previewLinks.delete(key);
    const kept = this.previewLinks.get(folder);
    if (!fresh && kept !== undefined) return kept.links;
    const links = this.vaultPages(folder === '' ? null : folder).then(
      (items) => new Map(items.map((item) => [item.id, previewLinkOf(item)])),
    );
    this.previewLinks.set(folder, { until: now + PREVIEW_LINKS_MS, links });
    // A failed listing is not kept: the next picture lists again.
    links.catch(() => {
      if (this.previewLinks.get(folder)?.links === links) this.previewLinks.delete(folder);
    });
    return links;
  }

  private session(): RevealClient {
    if (this.client === null) throw new ConnectorError('session_expired', 'no Reveal session captured');
    return this.client;
  }

  private journal(): SendJournal {
    if (this.sends === null) throw new ConnectorError('fatal', 'no send journal: reveal writes refused');
    return this.sends;
  }

  /**
   * Her openers, welcome and reminder before expiry, read on Reveal at most every 15 minutes (ADR 0110). A read that
   * fails marks nothing for 5 minutes and never stops the messages from being read; only an expired session stops
   * everything.
   */
  private async automations(): Promise<Automations> {
    const now = this.now().getTime();
    if (this.automationsRead !== null && now < this.automationsRead.until) {
      return this.automationsRead.value;
    }
    const client = this.session();
    try {
      const hello = await client.get(
        'models.sayHello',
        REVEAL_ENDPOINTS['models.sayHello'].shape,
        this.modelId,
      );
      const model = await client.get('models.get', REVEAL_ENDPOINTS['models.get'].shape, this.modelId);
      const told = (await this.welcomeTexts?.()) ?? [];
      const value: Automations = {
        hooks: hello.enabled
          ? hello.openers
              .map((opener) => automationPattern(opener.fanText))
              .filter((pattern) => pattern !== null)
          : [],
        // The automatic reply to an opener greets a new fan as the welcome does: nobody wrote it either.
        welcomes: [
          model.welcomeMessage,
          ...told,
          ...(hello.enabled && hello.autoReplyEnabled
            ? hello.openers.flatMap((opener) => opener.replyText ?? [])
            : []),
        ]
          .map(automationPattern)
          .filter((pattern) => pattern !== null),
        expirationReminder: automationPattern(model.expirationReminderMessage),
      };
      this.automationsRead = { until: now + AUTOMATIONS_TTL_MS, value };
      return value;
    } catch (error) {
      if (error instanceof ConnectorError && error.code === 'session_expired') throw error;
      this.automationsRead = { until: now + AUTOMATIONS_FAILED_TTL_MS, value: NO_AUTOMATIONS };
      return NO_AUTOMATIONS;
    }
  }

  /** Our own messages of a page: those whose id `connector_sends` holds, the « bot » member's name as a fallback. */
  private async ownOf(
    conversationId: string,
    items: RevealAnswer<'messages.list'>['data'],
  ): Promise<OwnMessages> {
    const outbound = items.filter((item) => item.authorMessage.memberId === undefined);
    const ids =
      this.sends === null || outbound.length === 0
        ? new Set<string>()
        : await this.sends.ownIds(
            conversationId,
            outbound.map((item) => item.message.id),
          );
    return { ids, botDisplayName: this.botDisplayName };
  }

  /**
   * What a send of `key` finds before calling anything (spec § 5, points 3 and 4): the recorded send once Reveal's id
   * is known (`done`); a pending attempt is first looked for in the thread, so a process killed between Reveal's answer
   * and our record never sends twice. Not found, an attempt younger than `PENDING_SETTLE_MS` is `rate_limited` until
   * then: Reveal may not list it yet. `done` is `null` when nothing of this key reached Reveal.
   */
  private async prior(conversationRef: ExternalRef, key: string): Promise<Prior> {
    const send = await this.journal().find(key);
    if (send === null) return { key, send: null, done: null };
    if (send.platformConversationId !== conversationRef.id) {
      throw new ConnectorError('fatal', 'idempotency key already used in another conversation');
    }
    if (send.platformMessageId !== null) {
      const done = {
        messageRef: { platform: 'reveal' as const, id: send.platformMessageId },
        sentAt: (send.sentAt ?? send.startedAt).toISOString(),
      };
      return { key, send, done };
    }
    const done = await this.lookFor(send);
    const age = this.now().getTime() - send.startedAt.getTime();
    if (done === null && age < PENDING_SETTLE_MS) {
      throw new ConnectorError('rate_limited', 'reveal: a pending send may not be listed yet', {
        retryAfterSeconds: Math.max(1, Math.ceil((PENDING_SETTLE_MS - age) / 1_000)),
      });
    }
    return { key, send, done };
  }

  /** A pending attempt among the 20 newest messages of its conversation; recorded when found. */
  private async lookFor(send: ConnectorSend): Promise<SendResult | null> {
    const client = this.session();
    const journal = this.journal();
    const items: RevealAnswer<'messages.list'>['data'] = [];
    let cursor: string | null = null;
    while (items.length < VERIFY_DEPTH) {
      const page: RevealAnswer<'messages.list'> = await client.get(
        'messages.list',
        REVEAL_ENDPOINTS['messages.list'].shape,
        send.platformConversationId,
        [['take', String(TAKE.messages)], ...(cursor === null ? [] : [['cursor', cursor] as const])],
      );
      items.push(...page.data);
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) break;
      cursor = page.pageInfo.endCursor;
    }
    const claimed = (await this.ownOf(send.platformConversationId, items)).ids;
    // The oldest match first: of two identical texts, the earlier is the one this attempt made.
    const found = items
      .slice(0, VERIFY_DEPTH)
      .reverse()
      .find((item) => isSendOf(item, send, { claimed, botDisplayName: this.botDisplayName }));
    if (found === undefined) return null;
    const sentAt = new Date(found.message.createdAt);
    await journal.settle(send.idempotencyKey, found.message.id, sentAt);
    return { messageRef: { platform: 'reveal', id: found.message.id }, sentAt: found.message.createdAt };
  }

  /**
   * One send through `POST …/messages` (spec § 5), once `prior` found nothing of this key at Reveal: our own pace is
   * kept, the attempt is recorded (or kept, with its first start, on a retry), then Reveal is called and its id
   * recorded. An error leaves the attempt pending: the next try looks for it before sending again.
   */
  private async send(
    conversationRef: ExternalRef,
    prior: Prior,
    content: SendContent,
    body: () => object,
  ): Promise<SendResult> {
    const client = this.session();
    const journal = this.journal();
    const { key } = prior;
    const fingerprint = fingerprintOf(content);
    if (prior.send !== null && prior.send.fingerprint !== fingerprint) {
      throw new ConnectorError('fatal', 'idempotency key already used for another content');
    }
    await this.pace(conversationRef.id);
    await journal.begin({
      idempotencyKey: key,
      platformConversationId: conversationRef.id,
      fingerprint,
      scriptRef: content.scriptRef,
      startedAt: this.now(),
    });
    const answer = await client.write(
      'messages.send',
      REVEAL_ENDPOINTS['messages.send'].shape,
      conversationRef.id,
      body(),
    );
    await journal.settle(key, answer.id, new Date(answer.createdAt));
    return { messageRef: { platform: 'reveal', id: answer.id }, sentAt: answer.createdAt };
  }

  /**
   * Our own pace (spec § 5): over 20 sends in the last minute, `rate_limited` before anything is recorded or sent;
   * within 2 s of the last send in this conversation, a wait.
   */
  private async pace(conversationId: string): Promise<void> {
    const now = this.now().getTime();
    this.sentAt = this.sentAt.filter((at) => at > now - MINUTE_MS);
    const [oldest] = this.sentAt;
    if (oldest !== undefined && this.sentAt.length >= SENDS_PER_MINUTE) {
      throw new ConnectorError('rate_limited', 'reveal: our own pace of 20 sends a minute', {
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + MINUTE_MS - now) / 1_000)),
      });
    }
    const last = this.lastSendIn.get(conversationId);
    if (last !== undefined && now - last < CONVERSATION_GAP_MS) {
      await this.sleep(CONVERSATION_GAP_MS - (now - last));
    }
    const at = this.now().getTime();
    this.sentAt.push(at);
    this.lastSendIn.set(conversationId, at);
  }

  /**
   * Walks the conversation list while `keep` says so and, at the end of each page, `goOn`; remembers each fan's
   * conversation. The list read page by page, each item on its own (L09-07): an item that no longer fits is passed over and kept for
   * `takeReadIssues`, the others read. A page where most items no longer fit is `shape_changed`: then the shape of the
   * list itself changed, and the breaker stops the read.
   */
  private async conversationPages(
    keep: (item: RevealAnswer<'conversations.list'>['data'][number]) => boolean,
    goOn: (pagesRead: number) => boolean = () => true,
  ): Promise<void> {
    const client = this.session();
    const itemShape = REVEAL_ENDPOINTS['conversations.get'].shape;
    let cursor: string | null = null;
    for (let pages = 0; ; pages++) {
      if (pages === MAX_PAGES) throw runaway('conversations.list');
      const page: z.output<typeof RevealConversationListEnvelopeSchema> = await client.get(
        'conversations.list',
        RevealConversationListEnvelopeSchema,
        '',
        [
          ['take', String(TAKE.conversations)],
          ['modelId', this.modelId],
          ['filter', 'all'],
          ...(cursor === null ? [] : [['cursor', cursor] as const]),
        ],
      );
      const items = page.data.map((raw) => ({ raw, read: readTolerant(itemShape, raw) }));
      const unfit = items.filter((item) => !item.read.ok);
      if (unfit.length * 2 > items.length) {
        throw new ConnectorError('fatal', 'shape_changed: conversations.list (most items)');
      }
      for (const { raw, read } of items) {
        if (!read.ok) {
          this.passOver(raw);
          continue;
        }
        for (const field of read.unknownFields) this.notePlace('conversations.list', `data.*.${field}`);
        this.conversationOfFan.set(read.data.member.id, read.data.conversation.id);
        if (!keep(read.data)) return;
      }
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return;
      if (!goOn(pages + 1)) return;
      cursor = page.pageInfo.endCursor;
    }
  }

  /** An item of the list that no longer fits: whose conversation it is, when that much reads, for a human (L09-07). */
  private passOver(raw: unknown): void {
    const ids = RevealConversationIdsSchema.safeParse(raw);
    if (!ids.success) {
      this.unreadable.set(`unknown:${String(this.unreadable.size)}`, {
        ref: null,
        fanRef: null,
        fanDisplayName: null,
      });
      return;
    }
    const { conversation, member } = ids.data;
    this.unreadable.set(conversation.id, {
      ref: { platform: 'reveal', id: conversation.id },
      fanRef: member === undefined ? null : { platform: 'reveal', id: member.id },
      fanDisplayName:
        [conversation.memberFirstname, member?.userName].find((name) => typeof name === 'string') ?? null,
    });
  }

  /** The fan's conversation: from the last listing, else the whole list read again, else `not_found` (spec § 4). */
  private async conversationOf(fanRef: ExternalRef): Promise<string> {
    const known = this.conversationOfFan.get(fanRef.id);
    if (known !== undefined) return known;
    await this.conversationPages((item) => item.member.id !== fanRef.id);
    const found = this.conversationOfFan.get(fanRef.id);
    if (found === undefined) throw new ConnectorError('not_found', 'conversations.list: unknown fan');
    return found;
  }

  private async scriptPages(query: readonly (readonly [string, string])[]) {
    const client = this.session();
    const items: RevealAnswer<'scripts.list'>['data'] = [];
    let cursor: string | null = null;
    for (let pages = 0; ; pages++) {
      if (pages === MAX_PAGES) throw runaway('scripts.list');
      const page: RevealAnswer<'scripts.list'> = await client.get(
        'scripts.list',
        REVEAL_ENDPOINTS['scripts.list'].shape,
        this.modelId,
        [['take', String(TAKE.scripts)], ...query, ...(cursor === null ? [] : [['cursor', cursor] as const])],
      );
      items.push(...page.data);
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return items;
      cursor = page.pageInfo.endCursor;
    }
  }

  private async vaultPages(folderId: string | null, query: readonly (readonly [string, string])[] = []) {
    const client = this.session();
    const items: RevealAnswer<'vault.medias'>['data'] = [];
    let cursor: string | null = null;
    for (let pages = 0; ; pages++) {
      if (pages === MAX_PAGES) throw runaway('vault.medias');
      const page: RevealAnswer<'vault.medias'> = await client.get(
        'vault.medias',
        REVEAL_ENDPOINTS['vault.medias'].shape,
        this.modelId,
        [
          ['take', String(TAKE.vault)],
          ...(folderId === null ? [] : [['vaultFolderId', folderId] as const]),
          // Required since 2026-11-15: `All`, `Photo`, `Video` or `Audio`.
          ...(query.some(([key]) => key === 'mediaType') ? [] : [['mediaType', 'All'] as const]),
          ...query,
          ...(cursor === null ? [] : [['cursor', cursor] as const]),
        ],
      );
      items.push(...page.data);
      if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) return items;
      cursor = page.pageInfo.endCursor;
    }
  }
}

function runaway(route: string): ConnectorError {
  return new ConnectorError('fatal', `${route}: pagination did not end`);
}

/**
 * The registry's factory for Reveal: one `RevealApiConnector` per account, from its stored session. A session that
 * is missing or not Reveal's gives a connector whose `health` says `none` and whose calls fail `session_expired`.
 */
export function revealApiConnectors(options: {
  readonly fetch: RevealFetch;
  readonly baseUrl?: string;
  readonly log?: (platformAccountId: string, entry: RevealCallLog) => void;
  /** Tests only: FakeReveal's clock, so an attempt and the message it made are dated alike. */
  readonly now?: () => Date;
  /** Tests only: FakeReveal's file server, its host and its plain HTTP, in place of the system's (ADR 0113 § 2). */
  readonly files?: {
    readonly transport: FileTransport;
    readonly hosts: readonly string[];
    readonly httpForTests: boolean;
  };
}): NonNullable<ConnectorRegistry['reveal']> {
  return (account, session, context) =>
    new RevealApiConnector({
      session: session === null ? null : parseRevealSession(session),
      sends: context.sends,
      welcomeTexts: context.welcomeTexts,
      fetch: options.fetch,
      ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.log === undefined ? {} : { log: (entry) => options.log?.(account.id, entry) }),
      ...(options.files === undefined
        ? {}
        : {
            fileTransport: options.files.transport,
            fileHosts: options.files.hosts,
            fileHttpForTests: options.files.httpForTests,
          }),
    });
}
