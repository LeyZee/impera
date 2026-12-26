import {
  asQuestion,
  findHer,
  herSaidFacts,
  ofName,
  QUESTION_MAX,
  sameWord,
  sheetLineOf,
  subjectWords,
  type HerFact,
  type HerFactGroup,
  type QuestionStory,
  type TeamQuestion,
  type TeamQuestions,
} from '@impera/contracts';

import { agoWords, momentWords, whenRead, type AskedCreator } from '../../lib/copilot/questions';
import { h } from '../../lib/dom';
import { icon } from '../../lib/icons';
import { quote, unbroken } from '../../lib/words';

/**
 * « Demander » in the panel (ADR 0210; « ok maquette accès » de Charles le 24/12): the button of the header, her answer
 * over the draft, and the drawer that takes the panel's place. The same words and the same search as the CRM's drawer.
 * Pure: the same state draws the same nodes; ask.ts keeps the state, and finds by its `data-focus` where he was. Every word goes in as text, never as markup.
 */

/** What was copied, or could not be and is selected instead, by the name of its line. */
export interface Copied {
  readonly key: string;
  readonly selected: boolean;
}

/** What the panel itself shows of it: the button, and the oldest answer his fan was not told yet. */
export interface AskPart {
  readonly creator: AskedCreator;
  readonly answer: { readonly story: QuestionStory; readonly question: TeamQuestion } | null;
  readonly copied: Copied | null;
  readonly busy: boolean;
  readonly failed: string | null;
}

export type AskView =
  | { readonly at: 'home' }
  | { readonly at: 'ask'; readonly sheetSays: string | null }
  | { readonly at: 'question'; readonly id: string };

export interface AskState extends AskPart {
  /** `null`: not read yet, or the CRM does not answer (`down`). */
  readonly team: TeamQuestions | null;
  readonly down: boolean;
  readonly groups: readonly HerFactGroup[] | null;
  readonly sheetDown: boolean;
  readonly view: AskView;
  readonly query: string;
  /** The question as he writes it. */
  readonly text: string;
  readonly now: Date;
}

export interface AskActions {
  readonly open: () => void;
  readonly close: () => void;
  readonly home: () => void;
  readonly search: (query: string) => void;
  /** Her words to her fans go to the clipboard, and count as used. */
  readonly copyAnswer: (questionId: string, text: string) => void;
  readonly copyPhrase: (text: string) => void;
  /** « Je lui ai dit », « J’ai lu »: this fan is done with it. */
  readonly told: (questionId: string) => void;
  readonly write: (text: string, sheetSays: string | null) => void;
  readonly typed: (text: string) => void;
  readonly send: () => void;
  readonly show: (questionId: string) => void;
  readonly withdraw: (questionId: string) => void;
  readonly retry: () => void;
}

const nodes = (...parts: (HTMLElement | null)[]): HTMLElement[] =>
  parts.filter((part): part is HTMLElement => part !== null);

function button(
  look: string,
  run: () => void,
  attributes: Readonly<Record<string, string | boolean | undefined>>,
  ...words: (Node | string | null)[]
): HTMLButtonElement {
  const node = h('button', { type: 'button', class: look, ...attributes }, ...words);
  node.addEventListener('click', run);
  return node;
}

const muted = (...words: (Node | string | null)[]): HTMLElement =>
  h('p', { class: 'cp-ask__muted' }, ...words);
const title = (words: string): HTMLElement => h('h3', { class: 'cp-ask__title' }, words);
const section = (...parts: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'cp-ask__section' }, ...parts);
const failure = (words: string | null): HTMLElement | null =>
  words === null ? null : h('p', { class: 'cp-ask__failed', role: 'alert' }, words);
/** What stays inside the team: said each time next to the answer. */
const keepIt = (): HTMLElement =>
  h('p', { class: 'cp-ask__keep' }, icon('lock', 16), 'Pour l’équipe, ne le dis pas au fan');

/** Her initial on her tint, as her avatar in the CRM. */
const herAvatar = ({ name, tint }: AskedCreator): HTMLElement =>
  h(
    'span',
    { class: 'cp-ask__avatar', 'data-tint': tint ?? 'none', 'aria-hidden': 'true' },
    (/\p{L}/u.exec(name)?.[0] ?? '').toLocaleUpperCase('fr-FR'),
  );

/** « Demander », at the end of his name's line: it never moves nor changes its words; the dot says she answered. */
export function askButton({ creator, answer }: AskPart, actions: Pick<AskActions, 'open'>): HTMLElement {
  return button(
    'nv-btn nv-btn--soft nv-btn--sm cp-ask__open',
    actions.open,
    {
      'data-action': 'ask',
      'data-answered': answer !== null,
      title: `Demander à ${creator.name} · touche D`,
      'aria-label': `Demander à ${creator.name}${answer === null ? '' : ', elle a répondu'}`,
    },
    herAvatar(creator),
    'Demander',
    h('span', { class: 'nv-kbd', 'aria-hidden': 'true' }, 'D'),
    answer === null ? null : h('span', { class: 'cp-ask__dot', 'aria-hidden': 'true' }),
  );
}

/**
 * The dot of the button shows while she answered and her answer is out of sight: scrolled away, or kept aside for a fan
 * nobody writes to. Seen, it says so itself.
 */
export function markAnswer(root: HTMLElement): void {
  const open = root.querySelector<HTMLElement>('.cp-ask__open');
  if (open === null) return;
  const scroller = root.querySelector<HTMLElement>(':scope > .cp-scroll');
  const answer = scroller?.querySelector<HTMLElement>(':scope > .cp-ask__answer') ?? null;
  const seen =
    scroller !== null &&
    answer !== null &&
    answer.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top;
  open.dataset['away'] = String(!seen && open.querySelector('.cp-ask__dot') !== null);
}

const copyWords = (copied: Copied | null, key: string, words: string): string =>
  copied?.key !== key ? words : copied.selected ? 'Sélectionné : Ctrl+C' : 'Copié, colle-le dans Reveal';

/** Copies what she said to her fans, and tells the server it served. Never offered for what is for the team. */
const copyButton = (
  copied: Copied | null,
  question: TeamQuestion,
  actions: Pick<AskActions, 'copyAnswer'>,
  words: string,
): HTMLElement =>
  button(
    'nv-btn nv-btn--soft',
    () => {
      actions.copyAnswer(question.id, question.answer ?? '');
    },
    { 'data-action': 'copy-answer', 'data-focus': `copy:${question.id}`, 'aria-live': 'polite' },
    icon(copied?.key === question.id && !copied.selected ? 'check' : 'copy', 16),
    copyWords(copied, question.id, words),
  );

/** Her answer for this fan, with what happened before whoever holds him now. */
export function answerBlock(
  { creator, answer, copied, busy, failed }: AskPart,
  now: Date,
  actions: Pick<AskActions, 'copyAnswer' | 'told'>,
): HTMLElement | null {
  if (answer === null) return null;
  const { story, question } = answer;
  const words = question.state === 'refused' ? null : question.answer;
  const toFans = words !== null && question.audience === 'fans';
  const lines: readonly (readonly [string, string])[] = question.mine
    ? []
    : [
        ['Demandé par', `${story.askedBy}, ${agoWords(story.askedAt, now)}`],
        ...(story.fanSaid === null ? [] : [['Le fan disait', quote(story.fanSaid)] as const]),
        ...(story.toldSince === null ? [] : [['On lui a dit', quote(story.toldSince)] as const]),
      ];
  const heading = words === null ? `${creator.name} n’en parle pas` : `${creator.name} a répondu`;
  return h(
    'section',
    { class: 'cp-ask__answer', 'aria-label': heading },
    title(heading),
    muted(unbroken(question.question)),
    h('p', { class: 'cp-ask__value', 'data-line': question.id }, words ?? 'Change de sujet avec lui.'),
    words === null || toFans ? null : keepIt(),
    lines.length === 0
      ? null
      : h(
          'dl',
          { class: 'cp-ask__story' },
          ...lines.map(([label, text]) => h('div', {}, h('dt', {}, label), h('dd', {}, text))),
        ),
    failure(failed),
    h(
      'div',
      { class: 'cp-ask__acts' },
      toFans ? copyButton(copied, question, actions, 'Copier') : null,
      button(
        'nv-btn nv-btn--plain',
        () => {
          actions.told(question.id);
        },
        { 'data-action': 'told', 'data-focus': 'told', disabled: busy },
        toFans ? 'Je lui ai dit' : 'J’ai lu',
      ),
    ),
  );
}

/** The words of a line that answer his, underlined: he sees why it came up. */
function lit(text: string, query: string): (Node | string)[] {
  const wanted = subjectWords(query);
  return text.split(/([\p{L}\d]+)/u).map((part) => {
    const [word] = subjectWords(part);
    return word !== undefined && wanted.some((one) => sameWord(one, word)) ? h('mark', {}, part) : part;
  });
}

/** What a line says; her limits read one by one, never as one sentence with capitals inside. */
const eachLine = (fact: HerFact, query = ''): HTMLElement[] =>
  (fact.each ?? [fact.value]).map((line) => h('span', { class: 'cp-ask__each' }, ...lit(line, query)));

function factLine(fact: HerFact, group: string | null, state: AskState, actions: AskActions): HTMLElement {
  const { said } = fact;
  return h(
    'div',
    { class: 'cp-ask__fact' },
    muted(group === null ? fact.label : `${group}, ${fact.label.toLocaleLowerCase('fr-FR')}`),
    h('p', { class: 'cp-ask__value', 'data-line': fact.key }, ...eachLine(fact, state.query)),
    said?.audience === 'team' ? keepIt() : null,
    h(
      'div',
      { class: 'cp-ask__source' },
      muted(
        said === undefined
          ? 'Dans sa fiche'
          : `Dit par ${state.creator.name}, ${agoWords(said.at, state.now)}`,
      ),
      said?.audience === 'fans'
        ? button(
            'nv-btn nv-btn--soft nv-btn--sm',
            () => {
              actions.copyAnswer(said.id, fact.value);
            },
            { 'data-focus': `fact:${said.id}`, 'aria-live': 'polite' },
            copyWords(state.copied, said.id, 'Copier'),
          )
        : null,
    ),
  );
}

/** « En attendant, dis-lui »: the agency's own words, each line copies itself. */
function meanwhile(state: AskState, team: TeamQuestions, actions: AskActions): HTMLElement | null {
  if (team.waitingPhrases.length === 0) return null;
  return section(
    title('En attendant, dis-lui'),
    ...team.waitingPhrases.map((phrase) =>
      button(
        'cp-ask__row',
        () => {
          actions.copyPhrase(phrase);
        },
        { 'data-focus': `say:${phrase}`, 'aria-label': `Copier : ${phrase}` },
        h(
          'span',
          { 'data-line': phrase },
          phrase,
          state.copied?.key === phrase
            ? h('small', { role: 'status' }, copyWords(state.copied, phrase, ''))
            : null,
        ),
        icon(state.copied?.key === phrase ? 'check' : 'copy', 16),
      ),
    ),
  );
}

function results(state: AskState, team: TeamQuestions, actions: AskActions): HTMLElement[] {
  const { creator, query, now } = state;
  const found = findHer(query, state.groups ?? [], team.questions);
  if (found.kind === 'closed')
    return [
      section(
        h('p', { class: 'cp-ask__value' }, found.subject),
        h('p', { class: 'cp-ask__keep' }, icon('ban', 16), 'Elle n’en parle pas'),
        muted('Change de sujet, on ne lui pose pas la question.'),
      ),
    ];
  const askLine = (text: string, sheetSays: string | null, words: string, soft: boolean): HTMLElement =>
    team.open
      ? button(
          `nv-btn ${soft ? 'nv-btn--soft' : 'nv-btn--neon'} cp-ask__wide`,
          () => {
            actions.write(text, sheetSays);
          },
          { 'data-action': 'write', 'data-focus': 'write' },
          words,
        )
      : muted('L’agence n’a pas encore ouvert les questions : on ne peut pas lui en poser pour l’instant.');
  if (found.kind === 'waiting') {
    const { question } = found;
    return nodes(
      section(
        title(question.mine ? 'Tu l’as déjà demandé' : `${question.askedBy ?? 'L’agence'} l’a déjà demandé`),
        h('p', {}, quote(question.question)),
        muted(`${whenRead(creator.name, question.readAt, now)}.`),
      ),
      question.mine ? null : askLine(question.question, null, 'Le demander aussi pour ce fan', false),
      meanwhile(state, team, actions),
    );
  }
  const sheetLine = found.facts.find(({ fact }) => fact.said === undefined)?.fact;
  const known = found.facts.length > 0;
  return [
    section(
      ...(known
        ? found.facts.map(({ fact, group }) => factLine(fact, group, state, actions))
        : [title('On ne le sait pas encore'), muted('Rien là-dessus dans sa fiche ni dans ses réponses.')]),
    ),
    section(
      known ? title('Ce n’est pas ça ?') : null,
      askLine(
        asQuestion(query),
        sheetLine === undefined ? null : sheetLineOf(sheetLine),
        `Poser la question à ${creator.name}`,
        known,
      ),
    ),
  ];
}

const groupFold = (group: HerFactGroup, open: boolean): HTMLElement =>
  h(
    'details',
    { class: 'cp-ask__group', 'data-key': group.key, open },
    h(
      'summary',
      { 'data-focus': `group:${group.key}` },
      group.key === 'limits' ? icon('ban', 16) : null,
      h('span', {}, group.title),
      icon('chevronRight', 16),
    ),
    h(
      'dl',
      {},
      ...group.facts.map((fact) =>
        h(
          'div',
          {},
          h('dt', {}, fact.label),
          h('dd', {}, ...eachLine(fact)),
          fact.said?.audience === 'team' ? keepIt() : null,
        ),
      ),
    ),
  );

/** One question of this fan, and where it stands. */
function askedRow(question: TeamQuestion, state: AskState, actions: AskActions): HTMLElement {
  const name = state.creator.name;
  const where =
    question.state === 'waiting'
      ? whenRead(name, question.readAt, state.now)
      : question.state === 'refused'
        ? 'Elle préfère ne pas répondre'
        : `${name} a répondu`;
  return button(
    'cp-ask__row',
    () => {
      actions.show(question.id);
    },
    { 'data-focus': `show:${question.id}` },
    h('span', {}, question.question, h('small', { 'data-state': question.state }, where)),
    icon('chevronRight', 16),
  );
}

/** Under the search: what he looks for, or what is known of her. Drawn again alone, so the field keeps his caret. */
export function askFound(state: AskState, actions: AskActions): HTMLElement[] {
  const { team, groups, creator } = state;
  if (team === null)
    return state.down
      ? [
          section(
            title('Le CRM ne répond pas'),
            muted('Ce qu’on sait d’elle ne s’ouvre pas pour l’instant.'),
            button(
              'nv-btn nv-btn--soft',
              actions.retry,
              { 'data-action': 'retry', 'data-focus': 'retry' },
              'Réessayer',
            ),
          ),
        ]
      : [h('p', { class: 'cp-ask__muted', 'aria-busy': 'true' }, 'Un instant…')];
  if (state.query.trim() !== '') return results(state, team, actions);
  const here = team.stories.flatMap(({ questionId }) => {
    const question = team.questions.find((one) => one.id === questionId);
    return question === undefined || questionId === state.answer?.question.id ? [] : [question];
  });
  const said = herSaidFacts(team.questions);
  const all: readonly HerFactGroup[] = [
    ...(groups ?? []),
    ...(said.length === 0 ? [] : [{ key: 'said', title: 'Ce qu’elle a répondu', facts: said }]),
  ];
  return nodes(
    here.length === 0
      ? null
      : section(title('Pour ce fan'), ...here.map((one) => askedRow(one, state, actions))),
    all.length === 0 && !state.sheetDown
      ? muted(
          groups === null
            ? 'Un instant…'
            : 'Rien n’est encore écrit sur elle. Cherche quand même, puis demande-lui.',
        )
      : section(
          title(`Ce qu’on sait ${ofName(creator.name)}`),
          state.sheetDown ? muted('Sa fiche ne s’ouvre pas pour l’instant.') : null,
          ...all.map((group) => groupFold(group, group.key === 'limits')),
        ),
  );
}

function head(words: string, back: boolean, actions: AskActions): HTMLElement {
  return h(
    'header',
    { class: 'cp-ask__head' },
    back
      ? button(
          'cp-ask__icon',
          actions.home,
          { 'aria-label': 'Revenir', 'data-focus': 'back', 'data-turn': true },
          icon('chevronRight', 18),
        )
      : null,
    h('h1', { tabindex: -1, 'data-focus': 'title' }, words),
    button(
      'cp-ask__icon',
      actions.close,
      { 'aria-label': 'Fermer', 'data-focus': 'close', title: 'Échap' },
      icon('close', 18),
    ),
  );
}

function searchField(state: AskState, actions: AskActions): HTMLElement {
  const input = h('input', {
    type: 'text',
    placeholder: 'Son chat, sa ville, ses goûts',
    'aria-label': `Chercher dans ce qu’on sait ${ofName(state.creator.name)}`,
    autocomplete: 'off',
    maxlength: QUESTION_MAX,
  });
  input.value = state.query;
  input.addEventListener('input', () => {
    actions.search(input.value);
  });
  return h('label', { class: 'nv-field__control cp-ask__search' }, icon('search', 18), input);
}

/** What the form says before he sends, and its one button. */
export function askFoot(state: AskState, actions: AskActions): HTMLElement {
  const { creator, team } = state;
  const at = team?.nextReadAt ?? null;
  return h(
    'footer',
    { class: 'cp-ask__foot' },
    failure(state.failed) ??
      muted(
        ...(at === null
          ? ['Elle la trouvera en ouvrant Impera.']
          : ['Elle la reçoit ', h('b', {}, momentWords(at, state.now)), '.']),
        ' Le pseudo du fan n’y est pas.',
      ),
    button(
      'nv-btn nv-btn--neon cp-ask__wide',
      actions.send,
      {
        'data-action': 'send-question',
        'data-focus': 'send',
        disabled: state.busy || state.text.trim() === '',
      },
      `Envoyer à ${creator.name}`,
    ),
  );
}

function questionBody(question: TeamQuestion, state: AskState, actions: AskActions): HTMLElement[] {
  const { creator, team, now } = state;
  const big = (words: string): HTMLElement => h('p', { class: 'cp-ask__big' }, words);
  if (question.state === 'answered')
    return [
      section(
        muted(unbroken(question.question)),
        h('p', { class: 'cp-ask__big', 'data-line': question.id }, question.answer ?? ''),
        question.audience === 'team'
          ? keepIt()
          : h(
              'div',
              { class: 'cp-ask__acts' },
              copyButton(state.copied, question, actions, 'Copier sa réponse'),
            ),
      ),
      muted(
        question.lasts === 'week'
          ? 'Vrai cette semaine. Ensuite, on pourra lui redemander.'
          : 'Gardé avec sa fiche. Personne ne le lui redemandera.',
      ),
    ];
  if (question.state === 'refused')
    return [
      section(
        big(question.question),
        muted('Elle préfère ne pas répondre. On ne le lui redemande pas, change de sujet avec lui.'),
      ),
    ];
  return nodes(
    section(
      big(question.question),
      muted(
        `${whenRead(creator.name, question.readAt, now)}. Sa réponse s’affichera ici, au-dessus du brouillon.`,
      ),
      question.mine
        ? null
        : muted(`Demandé par ${question.askedBy ?? 'l’agence'}, ${agoWords(question.askedAt, now)}`),
    ),
    team === null ? null : meanwhile(state, team, actions),
    section(
      title('Si tu as fini ton shift'),
      muted('Celui qui reprend le fan reçoit sa réponse avec toute l’histoire.'),
    ),
  );
}

/** The question he opened, while it is still there. */
const openedQuestion = (state: AskState): TeamQuestion | undefined => {
  const { view } = state;
  return view.at === 'question' ? state.team?.questions.find((one) => one.id === view.id) : undefined;
};

/** The drawer, in the panel's place. */
export function askDrawer(state: AskState, actions: AskActions): HTMLElement[] {
  const { creator, view } = state;
  const body = (...parts: (HTMLElement | null)[]): HTMLElement =>
    h('div', { class: 'cp-scroll cp-ask__body' }, ...parts);
  if (view.at === 'ask') {
    const area = h('textarea', {
      class: 'nv-field__control cp-ask__area',
      id: 'cp-ask-area',
      rows: 3,
      maxlength: QUESTION_MAX,
    });
    area.value = state.text;
    area.addEventListener('input', () => {
      actions.typed(area.value);
    });
    return [
      head('Ta question', true, actions),
      body(
        h('label', { class: 'cp-ask__title', for: 'cp-ask-area' }, `Ce que ${creator.name} va lire`),
        area,
        view.sheetSays === null ? null : muted(`Elle verra aussi ce que dit sa fiche. ${view.sheetSays}`),
      ),
      askFoot(state, actions),
    ];
  }
  const question = openedQuestion(state);
  if (question !== undefined)
    return nodes(
      head(
        question.state === 'waiting'
          ? 'C’est demandé'
          : question.state === 'refused'
            ? 'Elle n’en parle pas'
            : `${creator.name} a répondu`,
        true,
        actions,
      ),
      body(...questionBody(question, state, actions)),
      question.mine && question.state === 'waiting'
        ? h(
            'footer',
            { class: 'cp-ask__foot' },
            failure(state.failed),
            button(
              'nv-btn nv-btn--soft cp-ask__wide',
              () => {
                actions.withdraw(question.id);
              },
              { 'data-action': 'withdraw', 'data-focus': 'withdraw', disabled: state.busy },
              'Retirer ma question',
            ),
          )
        : null,
    );
  return [
    head(`Demander à ${creator.name}`, false, actions),
    body(
      h('div', { class: 'cp-ask__told' }, answerBlock(state, state.now, actions)),
      searchField(state, actions),
      h('div', { class: 'cp-ask__found' }, ...askFound(state, actions)),
    ),
  ];
}
