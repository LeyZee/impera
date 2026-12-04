// @vitest-environment jsdom
import {
  CreateScriptStructureBodySchema,
  EXAMPLE_SCRIPT_STRUCTURE,
  ScriptCardPreviewBodySchema,
  ScriptStructureIdSchema,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Workshop } from './Workshop';

/* An invented structure id, and the repository's invented structure: no creator in it. */
const ID = ScriptStructureIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');

interface Calls {
  readonly previews: unknown[];
  readonly posts: unknown[];
  readonly marks: unknown[];
}

function serve(): Calls {
  const calls: Calls = { previews: [], posts: [], marks: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : 'null');
      if (url === '/v1/script-structures/cards/preview') {
        calls.previews.push(ScriptCardPreviewBodySchema.parse(body));
        return Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', { status: 200 }));
      }
      if (url === `/v1/script-structures/${ID}/starter`) {
        calls.marks.push(body);
        const starter =
          typeof body === 'object' && body !== null && 'starter' in body && body.starter === true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: ID,
              reservedCreatorId: null,
              starter,
              createdAt: '2026-11-03T10:00:00.000Z',
              current: {
                ...EXAMPLE_SCRIPT_STRUCTURE,
                id: '0192f3a0-0000-7000-8000-0000000000b1',
                version: 1,
                frozen: false,
                updatedAt: '2026-11-03T10:00:00.000Z',
              },
            }),
            { status: 200 },
          ),
        );
      }
      expect(url).toBe('/v1/script-structures');
      const sent = CreateScriptStructureBodySchema.parse(body);
      calls.posts.push(sent);
      const { id, reservedCreatorId, ...content } = sent;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id,
            reservedCreatorId,
            starter: false,
            createdAt: '2026-11-03T10:00:00.000Z',
            current: {
              ...content,
              id: '0192f3a0-0000-7000-8000-0000000000b1',
              version: 1,
              frozen: false,
              updatedAt: '2026-11-03T10:00:00.000Z',
            },
          }),
          { status: 201 },
        ),
      );
    }),
  );
  return calls;
}

function renderWorkshop(basedOnVersion: number | null = null): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Workshop
        start={{
          id: ID,
          basedOnVersion,
          frozen: false,
          starter: false,
          draft: { ...EXAMPLE_SCRIPT_STRUCTURE, reservedCreatorId: null },
        }}
        onClose={() => undefined}
        onDirty={() => undefined}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the workshop of a structure', () => {
  it('draws the card of the stage picked, and of its series', async () => {
    const calls = serve();
    renderWorkshop();
    await waitFor(() => {
      expect(calls.previews).toContainEqual(
        expect.objectContaining({ segmentKey: 'premiere', format: 'card' }),
      );
    });
    expect(await screen.findByAltText('Carton de Étape 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir le carton de la série B' }));
    await waitFor(() => {
      expect(calls.previews).toContainEqual(
        expect.objectContaining({ segmentKey: 'premiere', variant: 'B' }),
      );
    });
  });

  it('grows a sentence with its text and names the card’s arrows, no control of the system (ADM-16)', async () => {
    serve();
    renderWorkshop();
    expect(await screen.findByLabelText('Intention')).toHaveProperty(
      'className',
      expect.stringContaining('grow-area'),
    );
    expect(screen.getByRole('button', { name: 'Carton précédent' }).getAttribute('title')).toBe(
      'Carton précédent',
    );
    expect(screen.getByRole('button', { name: 'Carton suivant' }).getAttribute('title')).toBe(
      'Carton suivant',
    );
  });

  it('names the empty field, and leads « Enregistrer » to it rather than shut (recette COUV-10)', () => {
    const calls = serve();
    renderWorkshop();
    const name = screen.getByLabelText('Nom de la structure');
    fireEvent.change(name, { target: { value: '' } });
    expect(screen.getByText('Donne un nom à la structure.')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    expect(save).toHaveProperty('disabled', false);
    fireEvent.click(save);
    expect(document.activeElement).toBe(name);
    expect(calls.posts).toHaveLength(0);
  });

  it('writes a new structure under its id, with the stage added', async () => {
    const calls = serve();
    renderWorkshop();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une étape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Enregistrée, version 1.');
    expect(calls.posts).toHaveLength(1);
    expect(calls.posts[0]).toMatchObject({ id: ID });
    const sent = CreateScriptStructureBodySchema.parse(calls.posts[0]);
    expect(sent.segments.at(-1)).toMatchObject({ kind: 'stage', name: 'Nouvelle étape' });
  });

  it('marks a saved structure as a structure de départ at once, never a structure not yet written (ADR 0179)', async () => {
    serve();
    renderWorkshop();
    expect(screen.queryByRole('switch', { name: /Structure de départ/u })).toBeNull();
    cleanup();
    const calls = serve();
    renderWorkshop(1);
    const toggle = screen.getByRole('switch', { name: 'Structure de départ : non proposée' });
    fireEvent.click(toggle);
    await screen.findByText('Proposée pour démarrer une structure');
    expect(calls.marks).toEqual([{ starter: true }]);
    expect(
      screen.getByRole('switch', { name: 'Structure de départ : proposée pour démarrer' }),
    ).toHaveProperty('checked', true);
    expect(calls.posts).toHaveLength(0);
  });

  it('moves a stage with Alt and the arrows, and drops the bridge it leaves', () => {
    serve();
    renderWorkshop();
    const bridges = (): number => screen.getAllByRole('button', { name: /^Pont vers l’étape \d :/ }).length;
    const before = bridges();
    const second = screen.getByRole('button', { name: /^Étape 2/ });
    fireEvent.keyDown(second, { key: 'ArrowUp', altKey: true });
    expect(bridges()).toBe(before - 1);
  });
});
