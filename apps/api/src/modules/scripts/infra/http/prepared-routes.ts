import {
  CreatePreparedScriptBodySchema,
  CreatorIdSchema,
  DomainError,
  PreparedScriptIdSchema,
  PreparedScriptListSchema,
  PreparedScriptStateBodySchema,
  PreparedScriptViewSchema,
  SavePreparedScriptBodySchema,
  BranchTextsSchema,
  WriteBranchTextsBodySchema,
  limitKeyOf,
  type CreatorId,
  type PreparedScriptErrorCode,
  type PreparedScriptId,
  type PreparedScriptView as PreparedScriptDto,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { writeBranchTexts, type BranchTextsDeps } from '../../application/branch-texts';
import { askCreation, moveCreation, undoChange, type CreationDeps } from '../../application/creations';
import {
  changePreparedState,
  createPreparedScript,
  listPreparedScripts,
  preparedScript,
  savePreparedScript,
  type ChangePreparedOutcome,
  type PreparedScriptView,
} from '../../application/prepared-scripts';

import type { RequireRole } from './routes';

const CreatorParamsSchema = z.object({ creatorId: CreatorIdSchema });
const ScriptParamsSchema = z.object({ creatorId: CreatorIdSchema, scriptId: PreparedScriptIdSchema });

/** A refusal of these routes, its code one of `PREPARED_SCRIPT_ERROR_CODES`. */
const refusal = (code: PreparedScriptErrorCode, message: string) => new DomainError(code, message);

const notFound = () => refusal('prepared_script_not_found', 'Script introuvable');

/**
 * « Écrire les textes » per person: far above a person writing a script branch by branch, low enough that clicks in a
 * loop never empty the day's AI budget (Sécurité, Charles « ok 5 » 11/12). A bound of the API, not of the method.
 */
const TEXTS_PER_PERSON = 40;
const TEXTS_WINDOW = '1 hour';

function refusalOf(outcome: Exclude<ChangePreparedOutcome, 'updated'>): DomainError {
  switch (outcome) {
    case 'not_found':
      return notFound();
    case 'stale':
      return refusal(
        'prepared_script_stale_conflict',
        'Ce script a été enregistré par quelqu’un d’autre depuis ta lecture : recharge-le',
      );
    case 'closed':
      return refusal(
        'prepared_script_closed_conflict',
        'Ce script a été reconnu dans Reveal : il se modifie maintenant depuis le script importé',
      );
    case 'gaps':
      return refusal(
        'prepared_script_gaps_unprocessable',
        'Il manque encore quelque chose : le bandeau dit quoi et où',
      );
  }
}

/** What « Créer dans Reveal » and its gestures refuse, besides what a change of the script refuses. */
function creationRefusalOf(outcome: Exclude<Awaited<ReturnType<typeof askCreation>>, 'done'>): DomainError {
  if (outcome === 'closed_at_platform')
    return refusal(
      'prepared_script_creation_closed_conflict',
      'La création dans Reveal n’est pas encore ouverte : recopie ce script à la main en attendant',
    );
  if (outcome === 'conflict')
    return refusal(
      'prepared_script_creation_conflict',
      'Ce script a changé d’état dans Reveal entre-temps : regarde où il en est',
    );
  if (outcome === 'not_linked')
    return refusal(
      'prepared_script_not_linked_unprocessable',
      'Son compte n’est relié à aucune modèle de ta clé Reveal : relie-le dans Réglages',
    );
  return refusalOf(outcome);
}

function userIdOf(user: { readonly id: string } | null): string {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

/** A script in preparation as the wire carries it: dates in ISO. */
function dtoOf(view: PreparedScriptView, creationOpen: boolean): PreparedScriptDto {
  return {
    id: view.id,
    creatorId: view.creatorId,
    platformAccountId: view.platformAccountId,
    state: view.state,
    revision: view.revision,
    content: view.content,
    gaps: [...view.gaps],
    warnings: [...view.warnings],
    matchedPlatformScriptId: view.matchedPlatformScriptId,
    copyDifferences: view.copyDifferences === null ? null : [...view.copyDifferences],
    matchedAt: view.matchedAt?.toISOString() ?? null,
    lastImportAt: view.lastImportAt?.toISOString() ?? null,
    creation: view.creation,
    creationOpen,
    createdAt: view.createdAt.toISOString(),
    updatedAt: view.updatedAt.toISOString(),
  };
}

/**
 * `/v1/creators/:creatorId/prepared-scripts` (ADR 0112 §§ 20-22): her scripts in preparation, read and written by the
 * owner and the active managers of her list. Anyone else gets the same 404 for a creator or a script that exists and
 * one that does not. Only `…/creation` writes at Reveal: scripts, never a message (ADR 0161 § 13).
 */
export function createPreparedScriptRoutes(
  deps: CreationDeps,
  requireRole: RequireRole,
  texts: Omit<BranchTextsDeps, 'store'>,
): FastifyPluginAsyncZod {
  const { store } = deps;
  const one = async (userId: string, creatorId: CreatorId, id: PreparedScriptId) => {
    const view = await preparedScript(deps, userId, creatorId, id);
    if (view === null) throw notFound();
    return dtoOf(view, deps.open);
  };

  return (app) => {
    app.get(
      '/creators/:creatorId/prepared-scripts',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { params: CreatorParamsSchema, response: { 200: PreparedScriptListSchema } },
      },
      async (request) => {
        const views = await listPreparedScripts(deps, userIdOf(request.user), request.params.creatorId);
        if (views === null) throw notFound();
        return views.map((view) => dtoOf(view, deps.open));
      },
    );

    app.get(
      '/creators/:creatorId/prepared-scripts/:scriptId',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { params: ScriptParamsSchema, response: { 200: PreparedScriptViewSchema } },
      },
      (request) => one(userIdOf(request.user), request.params.creatorId, request.params.scriptId),
    );

    // Under the client's id: the same send replays (200), a new one is created (201).
    app.post(
      '/creators/:creatorId/prepared-scripts',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CreatorParamsSchema,
          body: CreatePreparedScriptBodySchema,
          response: { 200: PreparedScriptViewSchema, 201: PreparedScriptViewSchema },
        },
      },
      async (request, reply) => {
        const userId = userIdOf(request.user);
        const { creatorId } = request.params;
        const outcome = await createPreparedScript({ store }, userId, creatorId, request.body);
        if (outcome === 'not_found') throw notFound();
        if (outcome === 'conflict')
          throw refusal('prepared_script_conflict', 'Cet identifiant est déjà pris par un autre script');
        if (outcome === 'account_invalid')
          throw refusal('prepared_script_account_invalid', 'Ce compte n’est pas un des siens');
        const view = await one(userId, creatorId, request.body.id);
        return reply.code(outcome === 'created' ? 201 : 200).send(view);
      },
    );

    app.put(
      '/creators/:creatorId/prepared-scripts/:scriptId',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: ScriptParamsSchema,
          body: SavePreparedScriptBodySchema,
          response: { 200: PreparedScriptViewSchema },
        },
      },
      async (request) => {
        const userId = userIdOf(request.user);
        const { creatorId, scriptId } = request.params;
        const outcome = await savePreparedScript(
          deps,
          userId,
          creatorId,
          scriptId,
          request.body.basedOnRevision,
          request.body.content,
        );
        if (outcome !== 'updated') throw refusalOf(outcome);
        return one(userId, creatorId, scriptId);
      },
    );

    for (const [path, to] of [
      ['ready', 'ready'],
      ['editing', 'editing'],
    ] as const)
      app.post(
        `/creators/:creatorId/prepared-scripts/:scriptId/${path}`,
        {
          preValidation: requireRole('owner', 'operator'),
          schema: {
            params: ScriptParamsSchema,
            body: PreparedScriptStateBodySchema,
            response: { 200: PreparedScriptViewSchema },
          },
        },
        async (request) => {
          const userId = userIdOf(request.user);
          const { creatorId, scriptId } = request.params;
          const outcome = await changePreparedState(
            deps,
            userId,
            creatorId,
            scriptId,
            request.body.basedOnRevision,
            to,
          );
          if (outcome !== 'updated') throw refusalOf(outcome);
          return one(userId, creatorId, scriptId);
        },
      );
    // « Créer dans Reveal », « Remplacer » and « Annuler ma modification », on the revision the person saw.
    for (const [path, run] of [
      ['creation', askCreation],
      ['creation/undo', undoChange],
    ] as const)
      app.post(
        `/creators/:creatorId/prepared-scripts/:scriptId/${path}`,
        {
          preValidation: requireRole('owner', 'operator'),
          schema: {
            params: ScriptParamsSchema,
            body: PreparedScriptStateBodySchema,
            response: { 200: PreparedScriptViewSchema },
          },
        },
        async (request) => {
          const userId = userIdOf(request.user);
          const { creatorId, scriptId } = request.params;
          const outcome = await run(deps, userId, creatorId, scriptId, request.body.basedOnRevision);
          if (outcome !== 'done') throw creationRefusalOf(outcome);
          return one(userId, creatorId, scriptId);
        },
      );
    for (const to of ['activate', 'retire', 'stop', 'retry'] as const)
      app.post(
        `/creators/:creatorId/prepared-scripts/:scriptId/creation/${to}`,
        {
          preValidation: requireRole('owner', 'operator'),
          schema: { params: ScriptParamsSchema, response: { 200: PreparedScriptViewSchema } },
        },
        async (request) => {
          const userId = userIdOf(request.user);
          const { creatorId, scriptId } = request.params;
          const outcome = await moveCreation(deps, userId, creatorId, scriptId, to);
          if (outcome !== 'done') throw creationRefusalOf(outcome);
          return one(userId, creatorId, scriptId);
        },
      );
    // « Écrire les textes » (ADR 0100): the texts of one branch, written by Lyah and never saved here.
    const textsPerPerson = app.createRateLimit({
      max: TEXTS_PER_PERSON,
      timeWindow: TEXTS_WINDOW,
      keyGenerator: (request) => `branch-texts:${request.user?.id ?? limitKeyOf(request.ip)}`,
      // Fail-closed: when the counter cannot be read, no paid call goes out.
      skipOnError: false,
    });
    app.post(
      '/creators/:creatorId/prepared-scripts/:scriptId/branch-texts',
      {
        preValidation: [
          requireRole('owner', 'operator'),
          async (request, reply) => {
            const attempt = await textsPerPerson(request);
            if (attempt.isAllowed || !attempt.isExceeded) return;
            void reply.header('retry-after', attempt.ttlInSeconds);
            throw refusal(
              'branch_texts_limited',
              'Beaucoup de textes demandés cette heure-ci : Lyah reprend dans un moment',
            );
          },
        ],
        schema: {
          params: ScriptParamsSchema,
          body: WriteBranchTextsBodySchema,
          response: { 200: BranchTextsSchema },
        },
      },
      async (request) => {
        const { creatorId, scriptId } = request.params;
        const outcome = await writeBranchTexts(
          { store, ...texts },
          userIdOf(request.user),
          creatorId,
          scriptId,
          request.body,
        );
        switch (outcome.kind) {
          case 'written':
            return outcome.texts;
          case 'not_found':
            throw notFound();
          case 'closed':
            throw refusalOf('closed');
          case 'media':
            throw refusal(
              'branch_texts_media_unprocessable',
              'Décris d’abord ses médias dans le coffre : Lyah n’écrit que ce qu’ils montrent',
            );
          case 'persona':
            throw refusal(
              'branch_texts_persona_unprocessable',
              'Sa fiche n’a pas de version active : Lyah ne connaît pas encore sa voix',
            );
          case 'unavailable':
            throw refusal(
              'branch_texts_unavailable',
              'Lyah n’a pas pu écrire maintenant (IA indisponible ou plafond du jour atteint) : réessaie plus tard',
            );
          case 'refused':
            throw refusal(
              'branch_texts_refused_unprocessable',
              'Les textes proposés enfreignaient une règle : réessaie, ou écris-les toi-même',
            );
        }
      },
    );
    return Promise.resolve();
  };
}
