import { MEDIA_VOCABULARY_VERSION, type MediaDescription } from '@impera/contracts';
import type { ConversationTurn } from '@impera/llm';

import type { SimSession } from '../../modules/playground/index';

/**
 * Training mode (`pnpm fan-sim --human`, fil Manuel des chatteurs, Charles 04/12/2026): a chatter in training writes
 * in the creator's place, line by line, and the simulated fan answers. No model writes her side, so no voice model is
 * paid. The demo persona only: the chatter plays an invented creator, never a real one.
 */
export interface HumanIo {
  /** Reads one line typed by the chatter. */
  ask(prompt: string): Promise<string>;
  /** Shows a line to the chatter: his messages, the purchases, the help. */
  show(line: string): void;
}

export interface HumanSession extends SimSession {
  /** True once the chatter typed `/fin`: the run stops at the next message. */
  readonly isOver: boolean;
}

export const HUMAN_HELP = [
  'Écris ta réponse, une ligne par message. Une ligne vide envoie.',
  'Ligne vide sans rien écrit : tu ne réponds pas (il attend).',
  '/media <prix en €> <ce que montre le média> : un média payant, flouté jusqu’à l’achat.',
  '/gratuit <ce que montre le média> : un média offert (un teaser).',
  '/fin : arrêter la séance ; le compte rendu suit.',
  '/aide : ce rappel.',
] as const;

interface Step {
  readonly priceCents: number;
  readonly description: string;
  state: 'waiting' | 'bought';
}

const MEDIA_COMMAND = /^\/media\s+(\d+(?:[.,]\d{1,2})?)\s*€?\s+(.+)$/u;
const FREE_COMMAND = /^\/gratuit\s+(.+)$/u;

/** The media a chatter announces, described as the fan will read it: what it shows, nothing more. */
function mediaOf(description: string): MediaDescription {
  return {
    vocabularyVersion: MEDIA_VOCABULARY_VERSION,
    kind: 'image',
    factualDescription: description,
    durationS: null,
    segments: [],
    intensity: 'suggestive',
    anatomyVisible: [],
    castMode: 'solo',
    mood: [],
    setting: null,
    audio: null,
    textVisible: null,
    quality: 'acceptable',
    confidenceLow: false,
    notVisible: false,
    flags: [],
  };
}

/** A session where a person writes her side: what `runSimulation` needs, read from the keyboard. */
export function createHumanSession(io: HumanIo): HumanSession {
  const history: ConversationTurn[] = [];
  const steps = new Map<ConversationTurn, Step>();
  let over = false;
  // One follow-up offered per silence of his, not one every three simulated hours.
  let followUpOffered = false;
  const pendingNews: string[] = [];
  // Bought media, shown unlocked after his next message: the run only reads her turns after his.
  const unlocked: string[] = [];

  /** Reads her turn until an empty line; true when she wrote or sent something. */
  const readTurn = async (): Promise<boolean> => {
    const before = history.length;
    for (;;) {
      const line = (await io.ask('Toi > ')).trim();
      if (line === '') return history.length > before;
      if (line === '/fin') {
        over = true;
        return history.length > before;
      }
      if (line === '/aide') {
        HUMAN_HELP.forEach((help) => {
          io.show(`  ${help}`);
        });
        continue;
      }
      const paid = MEDIA_COMMAND.exec(line);
      if (paid !== null) {
        const turn: ConversationTurn = {
          from: 'creator',
          text: '',
          media: [{ description: mediaOf(paid[2] ?? ''), isLocked: true }],
        };
        history.push(turn);
        steps.set(turn, {
          priceCents: Math.round(Number((paid[1] ?? '0').replace(',', '.')) * 100),
          description: paid[2] ?? '',
          state: 'waiting',
        });
        io.show('  (média payant envoyé, flouté)');
        continue;
      }
      const free = FREE_COMMAND.exec(line);
      if (free !== null) {
        history.push({ from: 'creator', text: '', media: [{ description: mediaOf(free[1] ?? '') }] });
        io.show('  (média offert envoyé)');
        continue;
      }
      if (line.startsWith('/')) {
        io.show('  Commande inconnue : /aide pour la liste.');
        continue;
      }
      history.push({ from: 'creator', text: line });
    }
  };

  const session: HumanSession = {
    get isOver() {
      return over;
    },
    history,
    fanNotes: [],
    get fictiveSpentCents() {
      return [...steps.values()].reduce(
        (sum, step) => sum + (step.state === 'bought' ? step.priceCents : 0),
        0,
      );
    },
    salesFrozen: false,
    async handleFanMessage(text, media) {
      history.push({
        from: 'fan',
        text,
        ...(media !== undefined && { media: media.map((m) => ({ description: m })) }),
      });
      followUpOffered = false;
      for (const description of unlocked.splice(0))
        history.push({ from: 'creator', text: '', media: [{ description: mediaOf(description) }] });
      pendingNews.splice(0).forEach((news) => {
        io.show(news);
      });
      io.show('');
      for (const line of text.split('\n')) io.show(`Lui : ${line}`);
      for (const item of media ?? [])
        io.show(`Lui : [${item.kind === 'image' ? 'photo' : 'vidéo'} : ${item.factualDescription}]`);
      const before = history.length;
      if (!over) await readTurn();
      const bubbles = history.slice(before).flatMap((turn) => (turn.text === '' ? [] : [turn.text]));
      return { bubbles, isBlocked: false, costUsd: 0 };
    },
    advance() {
      // The run keeps the clock; nothing of hers depends on it.
    },
    async followUp() {
      if (over || followUpOffered) return { kind: 'not_due' };
      followUpOffered = true;
      io.show('');
      io.show('(Il ne répond plus depuis un moment. Une relance ? Ligne vide : rien.)');
      return (await readTurn()) ? { kind: 'written' } : { kind: 'not_due' };
    },
    buyStep() {
      const waiting = [...steps.entries()].reverse().find(([, step]) => step.state === 'waiting');
      if (waiting === undefined) return 'nothing_waiting';
      waiting[1].state = 'bought';
      unlocked.push(waiting[1].description);
      pendingNews.push(`  (il a acheté ton média à ${String(waiting[1].priceCents / 100)} €)`);
      return 'done';
    },
    trialStepOf(turn) {
      const step = steps.get(turn);
      return step === undefined
        ? undefined
        : { kind: 'media', priceCents: step.priceCents, state: step.state };
    },
  };
  return session;
}
