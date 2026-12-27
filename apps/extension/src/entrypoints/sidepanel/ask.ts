import {
  answersToTell,
  ConversationIdSchema,
  CreatorIdSchema,
  type ExtensionQuestionGesture,
  type HerFactGroup,
  type TeamQuestions,
} from '@impera/contracts';

import {
  notDoneWords,
  readCreator,
  readQuestions,
  readSheet,
  type AskedCreator,
  type QuestionFromPanel,
  type QuestionSent,
} from '../../lib/copilot/questions';

import {
  askDrawer,
  askFoot,
  askFound,
  answerBlock,
  type AskActions,
  type AskPart,
  type AskState,
  type AskView,
  type Copied,
} from './ask-view';

/**
 * « Demander » in the panel: its state, its reads and its gestures (ask-view.ts draws them). It follows the conversation
 * the panel shows; another one closes it. Nothing here touches Reveal's page.
 */

const TEAM_EVERY_MS = 30_000;
/** Her sheet hardly moves within a shift. */
const SHEET_EVERY_MS = 600_000;
const COPIED_SHOWN_MS = 3_000;

export interface AskDeps {
  readonly root: HTMLElement;
  readonly origin: () => string;
  readonly send: (message: QuestionFromPanel) => Promise<QuestionSent>;
  /** The panel draws itself again: her button, her answer, or the whole of it once the drawer closes. */
  readonly redraw: () => void;
  /** The drawer has just taken the panel's place: what the panel had drawn is gone. */
  readonly covers: () => void;
}

export interface Ask {
  readonly actions: AskActions;
  readonly isOpen: () => boolean;
  /** What the panel shows of it; `null` until her name is read. */
  readonly part: () => AskPart | null;
  /** The conversation the panel shows, at each of its rounds: reads what is due. */
  readonly follow: (creatorId: string, conversationId: string) => Promise<void>;
  /** Another conversation, or none. */
  readonly leave: () => void;
  /** Échap: a step back, then out. */
  readonly back: () => void;
}

interface Followed {
  readonly creatorId: string;
  readonly conversationId: string;
}

const HOME: AskView = { at: 'home' };

export function createAsk({ root, origin, send, redraw, covers }: AskDeps): Ask {
  let followed: Followed | null = null;
  let creator: AskedCreator | null = null;
  let team: TeamQuestions | null = null;
  let teamReadAt = 0;
  let down = false;
  let sheet: {
    readonly creatorId: string;
    readonly at: number;
    readonly groups: readonly HerFactGroup[];
  } | null = null;
  let sheetDown = false;
  let open = false;
  let view: AskView = HOME;
  let query = '';
  let text = '';
  let busy = false;
  let failed: string | null = null;
  let copied: Copied | null = null;
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  /** One id for a question being written: sent again after a lost answer, it is written once. */
  let writing = '';
  /** The button he was on while it sleeps under a gesture: the focus comes back to it. */
  let held: string | null = null;
  /** What the drawer shows, so that a read that brought nothing new leaves it as it is. */
  let drawnView: AskView | null = null;
  let drawn = '';

  const part = (): AskPart | null =>
    creator === null
      ? null
      : {
          creator,
          answer: (team === null ? undefined : answersToTell(team)[0]) ?? null,
          copied,
          busy,
          failed: open ? null : failed,
        };

  const state = (): AskState | null => {
    const shown = part();
    if (shown === null) return null;
    const groups = sheet !== null && sheet.creatorId === followed?.creatorId ? sheet.groups : null;
    return { ...shown, team, down, groups, sheetDown, view, query, text, failed, now: new Date() };
  };

  /** The words of a line, selected when the browser refuses to copy them. */
  const select = (key: string): void => {
    for (const line of root.querySelectorAll<HTMLElement>('[data-line]'))
      if (line.dataset['line'] === key) {
        root.ownerDocument.defaultView?.getSelection()?.selectAllChildren(line);
        return;
      }
  };

  const named = (name: string): HTMLElement | undefined =>
    [...root.querySelectorAll<HTMLElement>('[data-focus]')].find((one) => one.dataset['focus'] === name);

  /** Draws the same view again: the focus and the scroll stay where he left them. */
  const keeping = (paint: () => void): void => {
    const { activeElement: active } = root.ownerDocument;
    const name = active instanceof HTMLElement && root.contains(active) ? active.dataset['focus'] : held;
    const top = root.querySelector('.cp-ask__body')?.scrollTop ?? 0;
    paint();
    const body = root.querySelector('.cp-ask__body');
    if (body !== null) body.scrollTop = top;
    held = null;
    if (name == null) return;
    const target = named(name);
    if (target instanceof HTMLButtonElement && target.disabled) held = name;
    // A line that is done and gone leaves him at the head of the drawer, never out of it.
    else (target ?? named('title'))?.focus({ preventScroll: true });
  };

  /** Only what a read or a gesture moved, never the field he types in. */
  const drawAgain = (now: AskState): void => {
    const found = root.querySelector<HTMLElement>('.cp-ask__found');
    const told = root.querySelector<HTMLElement>('.cp-ask__told');
    if (view.at === 'home' && found !== null && told !== null) {
      const unfolded = new Map(
        [...found.querySelectorAll<HTMLDetailsElement>('.cp-ask__group')].map((one) => [
          one.dataset['key'],
          one.open,
        ]),
      );
      found.replaceChildren(...askFound(now, actions));
      for (const one of found.querySelectorAll<HTMLDetailsElement>('.cp-ask__group'))
        one.open = unfolded.get(one.dataset['key']) ?? one.open;
      const answer = answerBlock(now, now.now, actions);
      told.replaceChildren(...(answer === null ? [] : [answer]));
      return;
    }
    // His words are under his fingers: only what is said under them changes.
    if (view.at === 'ask') root.querySelector('.cp-ask__foot')?.replaceWith(askFoot(now, actions));
    else root.replaceChildren(...askDrawer(now, actions));
  };

  /** The drawer: whole when the view changes, else what moved in it. */
  const draw = (): void => {
    if (!open) {
      redraw();
      return;
    }
    const now = state();
    if (now === null) return;
    const key = JSON.stringify({ ...now, now: null });
    if (drawnView === view && key === drawn) return;
    const same = drawnView === view;
    drawn = key;
    drawnView = view;
    if (same) {
      keeping(() => {
        drawAgain(now);
      });
      return;
    }
    held = null;
    root.replaceChildren(...askDrawer(now, actions));
    root
      .querySelector<HTMLElement>(
        view.at === 'home'
          ? '.cp-ask__search input'
          : view.at === 'ask'
            ? '.cp-ask__area'
            : '.cp-ask__head h1',
      )
      ?.focus({ preventScroll: true });
  };

  const go = (next: AskView): void => {
    view = next;
    failed = null;
    draw();
  };

  const readTeam = async (): Promise<void> => {
    const at = followed;
    if (at === null) return;
    teamReadAt = Date.now();
    const answer = await readQuestions(origin(), at.creatorId, at.conversationId);
    if (followed !== at) return;
    down = answer === null;
    // What was read stays under his eyes while the CRM does not answer.
    team = answer ?? team;
    draw();
  };

  const readHer = async (): Promise<void> => {
    const at = followed;
    if (at === null) return;
    if (sheet !== null && sheet.creatorId === at.creatorId && Date.now() - sheet.at < SHEET_EVERY_MS) return;
    const groups = await readSheet(origin(), at.creatorId);
    if (followed !== at) return;
    sheetDown = groups === null;
    if (groups !== null) sheet = { creatorId: at.creatorId, at: Date.now(), groups };
    draw();
  };

  const say = (key: string, words: string): void => {
    void navigator.clipboard
      .writeText(words)
      .then(
        () => false,
        () => true,
      )
      .then((selected) => {
        copied = { key, selected };
        draw();
        if (selected) select(key);
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => {
          copied = null;
          draw();
        }, COPIED_SHOWN_MS);
      });
  };

  /** A gesture, then what it changed is read again. `true` when it counted. */
  const gesture = async (body: ExtensionQuestionGesture): Promise<boolean> => {
    const at = followed;
    if (at === null || busy) return false;
    busy = true;
    failed = null;
    draw();
    const sent = await send({
      type: 'panel/question-gesture',
      creatorId: CreatorIdSchema.parse(at.creatorId),
      body,
    });
    busy = false;
    if (followed !== at) return false;
    failed = sent.kind === 'done' ? null : notDoneWords(sent);
    await readTeam();
    draw();
    return sent.kind === 'done';
  };

  const ask = async (): Promise<void> => {
    const at = followed;
    const question = text.trim();
    if (at === null || busy || view.at !== 'ask' || question === '') return;
    const { sheetSays } = view;
    busy = true;
    failed = null;
    draw();
    const sent = await send({
      type: 'panel/ask',
      creatorId: CreatorIdSchema.parse(at.creatorId),
      body: {
        id: writing,
        question,
        conversationId: ConversationIdSchema.parse(at.conversationId),
        ...(sheetSays === null ? {} : { sheetSays }),
      },
    });
    busy = false;
    if (followed !== at) return;
    if (sent.kind !== 'done') {
      failed = notDoneWords(sent);
      draw();
      return;
    }
    query = '';
    text = '';
    await readTeam();
    if (followed === at) go({ at: 'question', id: sent.id });
  };

  const close = (): void => {
    open = false;
    view = HOME;
    query = '';
    failed = null;
    drawnView = null;
    redraw();
    root.querySelector<HTMLElement>('.cp-ask__open')?.focus({ preventScroll: true });
  };

  const actions: AskActions = {
    open: () => {
      if (creator === null || open) return;
      open = true;
      covers();
      failed = null;
      drawnView = null;
      view = HOME;
      draw();
      void readTeam();
      void readHer();
    },
    close,
    home: () => {
      go({ at: 'home' });
    },
    search: (next) => {
      query = next;
      draw();
    },
    copyAnswer: (questionId, words) => {
      say(questionId, words);
      const at = followed;
      // Counted, so that she reads how often her words served; it never holds the copy back.
      if (at !== null)
        void send({
          type: 'panel/question-gesture',
          creatorId: CreatorIdSchema.parse(at.creatorId),
          body: { kind: 'used', id: questionId, copyId: crypto.randomUUID() },
        });
    },
    copyPhrase: (words) => {
      say(words, words);
    },
    told: (questionId) => {
      const at = followed;
      if (at === null) return;
      void gesture({
        kind: 'said',
        id: questionId,
        conversationId: ConversationIdSchema.parse(at.conversationId),
      });
    },
    write: (words, sheetSays) => {
      writing = crypto.randomUUID();
      text = words;
      go({ at: 'ask', sheetSays });
    },
    typed: (words) => {
      text = words;
      // Kept without a redraw: the button alone follows what he types.
      const sendButton = root.querySelector<HTMLButtonElement>('[data-action="send-question"]');
      if (sendButton !== null) sendButton.disabled = busy || words.trim() === '';
    },
    send: () => void ask(),
    show: (questionId) => {
      go({ at: 'question', id: questionId });
    },
    withdraw: (questionId) => {
      void gesture({ kind: 'withdraw', id: questionId }).then((done) => {
        if (done && open) go({ at: 'home' });
      });
    },
    retry: () => {
      void readTeam();
      void readHer();
    },
  };

  const leave = (): void => {
    followed = null;
    team = null;
    teamReadAt = 0;
    down = false;
    open = false;
    view = HOME;
    query = '';
    text = '';
    busy = false;
    failed = null;
    copied = null;
    drawnView = null;
  };

  return {
    actions,
    isOpen: () => open,
    part,
    follow: async (creatorId, conversationId) => {
      if (followed?.conversationId !== conversationId || followed.creatorId !== creatorId) {
        leave();
        followed = { creatorId, conversationId };
        if (creator?.id !== creatorId) creator = null;
      }
      const at = followed;
      if (creator === null) {
        const her = await readCreator(origin(), creatorId);
        if (followed !== at) return;
        creator = her;
      }
      if (creator !== null && Date.now() - teamReadAt >= TEAM_EVERY_MS) await readTeam();
    },
    leave,
    back: () => {
      if (view.at === 'home') close();
      else go({ at: 'home' });
    },
  };
}
