// ESLint flat config. Module boundaries (ADR 0002) are enforced here.
// Never disable a `boundaries/*` rule: see CLAUDE.md.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import prettier from 'eslint-config-prettier';

/**
 * Business modules of apps/api and the modules each one may import (through their index.ts only).
 * Single source of truth, mirrored in docs/architecture/modules.md. No cycles allowed. A planned module (sales:
 * phase 6) enters here with its first code.
 */
const MODULE_DEPENDENCIES = {
  // INS-04: `FakeInstagram` implements the comments port of `instagram-comments`, read through its index.
  connectors: ['conversations', 'instagram-comments'],
  // ADR 0159: the turn on his custom order goes from the composer to the custom-orders store, typed by its pure.ts.
  conversations: ['fans', 'persona', 'agent', 'media', 'custom-orders'],
  fans: [],
  persona: [],
  // ADR 0159: her turn on a custom order is the custom-orders module's (`customOrderTurn`), read through its index.
  agent: ['fans', 'persona', 'media', 'custom-orders'],
  media: [],
  supervision: ['conversations', 'fans'],
  playground: ['agent'],
  providers: [],
  // ADR 0162: her channel's week is planned on her calendar and wall-clock time (`scheduling/pure.ts`).
  telegram: ['scheduling'],
  team: [],
  backups: [],
  // EQ-18: the owner's journal reads `audit_log` and the names it shows; it imports no module.
  audit: [],
  // ADR 0091: reads the gateway's journal and keeps the credits ledger; imports no module.
  'ai-usage': [],
  // Choix de Charles 12/11: the owner's caps the gateway reads (`ai_budget_settings`); imports no module.
  'ai-budget': [],
  scheduling: [],
  scripts: [],
  alerts: [],
  // ADR 0047 § 1: pay is four modules; contractors imports none of the others.
  contractors: [],
  payroll: ['contractors'],
  invoicing: ['payroll', 'contractors'],
  accounting: ['payroll', 'invoicing', 'contractors'],
  // ADR 0042 § 7: what a creator hears of at once reads her share and the due day of an order with the custom-orders
  // rules, and counts days with the scheduling helpers.
  notifications: ['custom-orders', 'scheduling'],
  // ADR 0060: the trend watch reads her limits as the agent's guards do (`touchesTerm`), and a validated idea enters her
  // agenda through the agenda's own door (`suggestShoot`, VEI-01 d1), and the shoot she accepts asks its content
  // through the drops' door (`requestFromIdea`, d2), never by writing their tables.
  trends: ['agent', 'content-drops', 'creator-tasks'],
  // INS-03, ADR 0121 § 1: her redirect links, out of the Telegram channel's setting; a leaf, read through its index.
  'redirect-links': [],
  // ADR 0159: custom orders, first lot her grid of custom prices; a leaf.
  'custom-orders': [],
  // INS-04, ADR 0122: the comments under her Instagram posts. Lot a: pure rules and its port; imports no module.
  'instagram-comments': [],
  // CR-05: her agenda reads her days and her wall-clock time with the scheduling helpers (`scheduling/pure.ts`).
  'creator-tasks': ['scheduling'],
  // ADR 0140: her week, computed out of her agenda and written in it through its own door (`week`, § 22); her stock
  // and drops are read through what the composition root plugs, never their tables.
  'creator-week': ['scheduling', 'creator-tasks'],
  // Charles, 21/11: her absences and what she no longer does, told by her; reads her day with the scheduling helpers.
  'creator-limits': ['scheduling'],
  // Charles, 24/12: what a new subscriber receives and how many write back; days counted with the scheduling helpers.
  'fan-arrival': ['scheduling'],
  // Charles, 26/12: how many of her fans are online, by day and hour; days counted with the scheduling helpers.
  'fans-online': ['scheduling'],
  'creator-messages': [],
  // ADR 0210: her team asks her at the moments of her day, read with the scheduling helpers (`scheduling/pure.ts`).
  'creator-questions': ['scheduling'],
  // ADR 0164: « À décider », hers. It asks and keeps the answer; the code that asked reads it through its door.
  'creator-decisions': [],
  // INS-05 lot b: the captions proposed for a Reel she dropped ask her through a decision (ADR 0164 § 9).
  'instagram-captions': [],
  // CR-06: her drops and the agency's requests (ADR 0044, ADR 0055).
  'content-drops': [],
  // ADR 0104 § 12 to § 20: the game reads a member's pay and planning through the reads the composition root plugs
  // (`payGameFactsUnscoped`, `shiftsForGameUnscoped`), and never writes them; it imports no module.
  rewards: [],
  // ADR 0026, 0105: a second door on the modules' commands. Lot a so far: its pure rules and its own accesses
  // (`mcp_grants`); the modules it reads join this list with the tools' wiring.
  mcp: [],
  // ADR 0181: one screen for what leaves in public on every network; each network is a source the composition root
  // plugs (`PublicationsSource`), so it imports no module.
  publications: [],
  // ADR 0205: her releases (story, post, Mass DM). Whether a media may go out is plugged by the composition root; its
  // texts pass the drops' caption rules and its days are read with the scheduling helpers (their `pure.ts`).
  releases: ['content-drops', 'scheduling'],
  // ADR 0194: the owner's weekly review; its settings and priorities are its own, the parts it reads are plugged by
  // the composition root, so it imports no module.
  'weekly-review': [],
  // ADR 0202: « Ton point du matin »; the figures it reads are plugged by the composition root.
  'morning-brief': [],
  // ADR 0206: « D'où viennent les fans »; her tracking links and days are plugged by the composition root.
  'fan-sources': [],
  // ADR 0188: « À toi », the one inbox. Lot 1 keeps the lines each account put aside; a leaf.
  inbox: [],
  // ADR 0201: what the owner opens, counted by screen and day; a leaf.
  'screen-usage': [],
};

const moduleNames = Object.keys(MODULE_DEPENDENCIES);

/** Element selector helpers for `boundaries/dependencies` policies. */
const el = (type, captured) => ({ element: captured ? { type, captured } : { type } });
const pkg = (name) => el('package', { package: name });
const anyOf = (...selectors) => selectors;

/**
 * Module layers, told apart by the file's path inside the module folder. `pure.ts` is the second entry point of
 * ADR 0051: re-exports of the module's own pure domain rules, which the modules depending on it may import anywhere.
 */
const LAYERS = {
  domain: 'domain/**',
  application: 'application/**',
  infra: 'infra/**',
  index: 'index.ts',
  pure: 'pure.ts',
};
const layer = (name, module) => ({
  element: {
    type: 'module',
    fileInternalPath: LAYERS[name],
    ...(module === undefined ? {} : { captured: { module } }),
  },
});

/**
 * For each module: its own layers, plus the index.ts of the modules it may depend on (outside its domain) and their
 * pure.ts (everywhere, ADR 0051). Any other file of another module stays out of reach.
 */
const moduleRules = moduleNames.flatMap((name) => {
  const own = (layerName) => layer(layerName, name);
  const dependencies = MODULE_DEPENDENCIES[name];
  const allowedIndexes = dependencies.length > 0 ? [layer('index', dependencies)] : [];
  const allowedPures = dependencies.length > 0 ? [layer('pure', dependencies)] : [];
  return [
    { from: own('pure'), allow: { to: anyOf(own('domain'), pkg('contracts')) } },
    { from: own('domain'), allow: { to: anyOf(own('domain'), pkg('contracts'), ...allowedPures) } },
    {
      from: own('application'),
      allow: {
        to: anyOf(own('domain'), own('application'), pkg('contracts'), ...allowedIndexes, ...allowedPures),
      },
    },
    {
      from: own('infra'),
      allow: {
        to: anyOf(
          own('domain'),
          own('application'),
          own('infra'),
          own('pure'),
          el('package'),
          ...allowedIndexes,
          ...allowedPures,
        ),
      },
    },
    {
      from: own('index'),
      allow: {
        to: anyOf(
          own('domain'),
          own('application'),
          own('infra'),
          own('pure'),
          el('package'),
          ...allowedIndexes,
          ...allowedPures,
        ),
      },
    },
  ];
});

/** External (npm) and core (node:) modules a given element may not import. */
const external = (...sources) => ({ module: { origin: ['external', 'core'], source: sources } });

/**
 * The rule `react/jsx-no-comment-textnodes`, without its plugin: a line comment or a block comment written as JSX
 * text is shown on the screen, not read as a comment (seen on #486). `scripts/eslint-config.test.mjs` checks it.
 */
const JSX_COMMENT_TEXT = {
  selector: 'JSXText[value=/(^|\\n)\\s*\\/[\\/*]/]',
  message: 'A comment written as JSX text is displayed: wrap it in braces, {/* … */}.',
};

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.output/**',
      '**/node_modules/**',
      '.scratch/**',
      '**/coverage/**',
      '**/*.config.*',
      'scripts/**',
      // Boundary fixtures break the rules on purpose; apps/api/src/__tests__/boundaries.test.ts lints them.
      'apps/api/src/__tests__/fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { boundaries, 'import-x': importX },
    settings: {
      // Paths in `boundaries/elements` are relative to the repository root, whatever directory ESLint runs from
      // (turbo runs `eslint` inside each package).
      'boundaries/root-path': import.meta.dirname,
      // boundaries resolves imports through the eslint-plugin-import setting, import-x through its own.
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: ['apps/*/tsconfig.json', 'packages/*/tsconfig.json'] },
      },
      // import-x parses the imported files itself (needed by no-cycle): TypeScript sources need the TS parser.
      'import-x/parsers': { '@typescript-eslint/parser': ['.ts', '.tsx'] },
      'import-x/extensions': ['.ts', '.tsx', '.js', '.mjs'],
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: ['apps/*/tsconfig.json', 'packages/*/tsconfig.json'],
        }),
      ],
      // Elements are folders. A business module is one element; its layers (domain, application, infra) and its
      // public entry point (index.ts) are told apart by the file's path inside the module (`fileInternalPath`).
      'boundaries/elements': [
        { type: 'module', pattern: 'apps/api/src/modules/*', capture: ['module'], partialMatch: false },
        { type: 'api-tests', pattern: 'apps/api/src/__tests__', partialMatch: false },
        { type: 'api-scripts', pattern: 'apps/api/src/scripts', partialMatch: false },
        // ADR 0047 § 3: each module's wiring, imported by `composition-root.ts` alone.
        { type: 'api-wiring', pattern: 'apps/api/src/wiring', partialMatch: false },
        { type: 'api-root', pattern: 'apps/api/src', partialMatch: false },
        { type: 'api-test', pattern: 'apps/api/test', partialMatch: false },
        { type: 'package', pattern: 'packages/*/src', capture: ['package'], partialMatch: false },
        { type: 'web', pattern: 'apps/web/src', partialMatch: false },
        { type: 'extension', pattern: 'apps/extension/src', partialMatch: false },
        { type: 'evals', pattern: 'evals', partialMatch: false },
      ],
      // Test files next to the code may import anything inside their own package.
      'boundaries/ignore': ['**/*.test.ts', '**/*.spec.ts'],
    },
    rules: {
      // Layer purity inside a module, the dependency graph between modules (ADR 0002) and the external
      // packages each layer may use. Another module is reachable through its index.ts only: importing
      // `modules/fans/infra/...` from another module is an error. Policies are evaluated in order; the last match wins.
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          policies: [
            // npm packages and node: builtins are allowed by default; the policies at the end restrict them.
            { allow: { to: { module: { origin: ['external', 'core'] } } } },
            ...moduleRules,
            {
              from: el('api-root'),
              allow: { to: anyOf(layer('index'), el('package'), el('api-root')) },
            },
            // The one place where the wiring files are imported, and the order they are built in.
            {
              from: { element: { type: 'api-root', fileInternalPath: 'composition-root.ts' } },
              allow: { to: anyOf(layer('index'), el('package'), el('api-root'), el('api-wiring')) },
            },
            // A wiring file builds its module from the shared dependencies: modules by their index.ts only.
            {
              from: el('api-wiring'),
              allow: { to: anyOf(layer('index'), el('package'), el('api-root'), el('api-wiring')) },
            },
            {
              from: el('api-scripts'),
              allow: { to: anyOf(layer('index'), el('package'), el('api-root')) },
            },
            {
              from: el('api-tests'),
              allow: {
                to: anyOf(layer('index'), el('package'), el('api-root'), el('api-test'), el('api-tests')),
              },
            },
            {
              from: el('api-test'),
              allow: {
                to: anyOf(layer('index'), el('package'), el('api-root'), el('api-test')),
              },
            },
            { from: el('package'), allow: { to: el('package') } },
            // design-system: ADR 0015. Apps may import it next to contracts.
            { from: el('web'), allow: { to: anyOf(pkg('contracts'), pkg('design-system'), el('web')) } },
            {
              from: el('extension'),
              allow: { to: anyOf(pkg('contracts'), pkg('design-system'), el('extension')) },
            },
            { from: el('evals'), allow: { to: anyOf(pkg('contracts'), pkg('llm'), el('evals')) } },
            // The domain does no I/O.
            {
              from: layer('domain'),
              disallow: {
                to: [
                  external('drizzle-orm', 'fastify', 'graphile-worker', 'pg', 'undici', 'ai', '@ai-sdk/*'),
                  { module: { origin: 'core', source: '!node:crypto' } },
                ],
              },
            },
            // pure.ts has the domain's bans, and no npm package at all (ADR 0051).
            {
              from: layer('pure'),
              disallow: {
                to: [
                  { module: { origin: 'external' } },
                  { module: { origin: 'core', source: '!node:crypto' } },
                ],
              },
            },
            // LLM SDKs never leave packages/llm (ADR 0009).
            {
              from: anyOf(
                pkg('contracts'),
                pkg('db'),
                pkg('design-system'),
                layer('domain'),
                layer('application'),
                layer('infra'),
                layer('index'),
                layer('pure'),
                el('web'),
                el('extension'),
                el('api-root'),
                el('api-wiring'),
                el('api-scripts'),
                el('evals'),
              ),
              disallow: {
                to: external('ai', '@ai-sdk/*', 'openai', '@anthropic-ai/sdk', '@mistralai/mistralai'),
              },
            },
          ],
        },
      ],
      'import-x/order': ['error', { 'newlines-between': 'always', alphabetize: { order: 'asc' } }],
      'import-x/no-cycle': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message: 'Use literal unions and Zod schemas instead of enums (coding.md).',
        },
        JSX_COMMENT_TEXT,
      ],
    },
  },
  {
    // Tests and ops scripts may log to the console.
    files: ['**/*.test.ts', '**/scripts/**', 'evals/**'],
    rules: { 'no-console': 'off', '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // ADR 0051: a module's pure.ts only re-exports from its own domain; it writes nothing itself.
    files: ['apps/api/src/modules/*/pure.ts', 'apps/api/src/__tests__/fixtures/boundaries/modules/*/pure.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Program > :not(ExportNamedDeclaration[source.value=/^\\.\\/domain\\//], ExportAllDeclaration[source.value=/^\\.\\/domain\\//])',
          message: 'pure.ts only re-exports from its own domain/ (ADR 0051).',
        },
      ],
    },
  },
  {
    // ADR 0026 § 1: the MCP server reads nothing in the base by itself; its tools go through the modules' index.ts. Only
    // its own store (`mcp_grants`, infra/db) and the index that hands it the pools touch @impera/db.
    files: ['apps/api/src/modules/mcp/**/*.ts'],
    ignores: ['apps/api/src/modules/mcp/infra/db/**', 'apps/api/src/modules/mcp/index.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@impera/db',
              message: 'The MCP server reads through the modules, never the base (ADR 0026).',
            },
          ],
        },
      ],
    },
  },
  prettier,
);

export { JSX_COMMENT_TEXT, MODULE_DEPENDENCIES, moduleNames };
