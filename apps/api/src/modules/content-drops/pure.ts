/**
 * The pure rules the drops lend the modules that depend on them (ADR 0051): re-exports of `domain/` only, no code
 * written here, no I/O. Everything else goes through `index.ts`.
 */
export { captionViolations, foldCaption } from './domain/reveal-caption';
