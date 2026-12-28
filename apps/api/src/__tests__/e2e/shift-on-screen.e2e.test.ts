import { schema } from '@impera/db';
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { openWindow, watchFaults } from '../support/browser';
import { FIXED_BUBBLES } from '../support/composer';
import { startDashboardWorld, type DashboardWorld, type Role } from '../support/dashboard-world';
import { codeFor } from '../support/sign-in';

/** Long enough for a loaded runner; a screen that never says it fails here. */
const SOON = 20_000;

/**
 * A day of the agency played on its screens, button by button, on the real API and a real database: what a mocked
 * server cannot prove, that a page and the route it calls agree. One world for the file, each scene its own window.
 */
describe('a shift, played on the screens', () => {
  let world: DashboardWorld;

  beforeAll(async () => {
    world = await startDashboardWorld(inject('pgSuperuserUrl'));
  });

  afterAll(async () => {
    await world.close();
  });

  /** Plays a scene in a window of `role`, and fails when the page met an error on the way. */
  async function as(role: Role | null, address: string, scene: (page: Page) => Promise<void>): Promise<void> {
    const context = await openWindow(world.browser, role === null ? null : world.cookies[role]);
    context.setDefaultTimeout(SOON);
    try {
      const page = await context.newPage();
      const faults = watchFaults(page);
      await page.goto(address);
      await scene(page);
      expect(faults).toEqual([]);
    } finally {
      await context.close();
    }
  }

  const shows = (locator: Locator): Promise<void> => locator.first().waitFor({ timeout: SOON });

  it('signs the owner in with his password, then the code of his phone', async () => {
    await as(null, '/', async (page) => {
      await page.getByLabel('E-mail').fill('owner@example.test');
      await page.getByLabel('Mot de passe', { exact: true }).fill('correct horse battery');
      await page.keyboard.press('Enter');
      await page.getByLabel('Code à 6 chiffres').fill(codeFor('owner@example.test'));
      await page.keyboard.press('Enter');

      // Only a device with a platform authenticator offers a passkey after the second factor.
      const later = page.getByRole('button', { name: 'Plus tard', exact: true });
      const dashboard = page.getByRole('heading', { name: 'Dashboard', level: 1 });
      await shows(later.or(dashboard));
      if (await later.isVisible()) await later.click();
      await shows(dashboard);
    });
  });

  it('lets the chatter take his post, correct a draft of Lyah and send it once', async () => {
    await as('chatter', '/aujourdhui', async (page) => {
      await page.getByRole('button', { name: 'Je prends mon poste' }).click();
      await shows(page.getByText('En poste'));
      await page.getByRole('link', { name: /^Messages/u }).click();
      await page.getByRole('button', { name: /^Julien/u }).click();
      await shows(page.getByText(FIXED_BUBBLES[0]));
      await page.getByRole('button', { name: 'Retoucher' }).click();
      await page.getByLabel('Une bulle par ligne').fill('Coucou Julien');
      await page.getByRole('button', { name: 'Garder ce texte' }).click();
      await page.getByRole('button', { name: 'Envoyer la retouche' }).click();
      await shows(page.getByText('Coucou Julien'));
      await expect
        .poll(() => world.platform.sent.map((sent) => sent.text), { timeout: SOON })
        .toEqual(['Coucou Julien']);
    });
  });

  it('refuses a draft: nothing leaves', async () => {
    await as('chatter', '/suivi', async (page) => {
      await page.getByRole('button', { name: /^Marc/u }).click();
      await page.getByRole('button', { name: 'Refuser', exact: true }).click();
      await page.getByRole('radio', { name: 'Hors sujet' }).click();
      await page.getByRole('button', { name: 'Refuser le brouillon' }).click();
      await page.getByRole('region', { name: 'Brouillon à valider' }).waitFor({ state: 'detached' });
    });
    const drafts = await world.team.test.admin.db.select().from(schema.drafts);
    expect(drafts.map((draft) => draft.status).sort()).toEqual(['rejected', 'sent']);
    expect(world.platform.sent).toHaveLength(1);
  });

  it('has Lyah silent with a fan once the manager cut her there', async () => {
    const drafts = async (): Promise<number> =>
      (await world.team.test.admin.db.select().from(schema.drafts)).length;
    await world.fanWrites('Luc', 'Coucou');
    const before = await drafts();
    await as('manager', '/suivi', async (page) => {
      await page.getByRole('button', { name: /^Luc/u }).click();
      await page.getByRole('switch', { name: 'Lyah lui répond' }).click();
      await shows(page.getByRole('switch', { name: 'Lyah lui répond', checked: false }));
    });
    await world.fanWrites('Luc', 'Tu es là ?');
    expect(await drafts()).toBe(before);
  });

  it('carries the report of a shift from the chatter to the manager, then to his pay', async () => {
    await as('chatter', '/planning', async (page) => {
      await page.getByRole('button', { name: /^Faire mon rapport/u }).click();
      await page.getByLabel('Ce que tu as généré').fill('120');
      await page.getByRole('button', { name: 'Envoyer mon rapport' }).click();
      // At night in Paris, the whole shift was yesterday: its report sent, « Plus tôt cette semaine » folds it, a moment
      // after its line changed. Only a closed fold is clicked, and it is looked at again until the line shows.
      const sent = page.getByText('Rapport envoyé').first();
      const closed = page.locator('details:not([open]) > summary', { hasText: 'Plus tôt cette semaine' });
      await expect
        .poll(
          async () => {
            if (await closed.isVisible()) await closed.click();
            return sent.isVisible();
          },
          { timeout: SOON },
        )
        .toBe(true);
    });
    await as('manager', '/equipe/rapports', async (page) => {
      await shows(page.getByText('120,00 €'));
      await page.getByRole('button', { name: 'Valider', exact: true }).click();
      await shows(page.getByText('Un rapport arrive ici à la fin de chaque shift.'));
    });
    const [report] = await world.team.test.admin.db.select().from(schema.shiftReports);
    expect(report).toMatchObject({ amountMinor: 12_000, status: 'validated' });
  });

  it('keeps the task the creator adds to her day', async () => {
    await as('creator', '/semaine', async (page) => {
      await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
      await page.getByRole('textbox').first().fill('Filmer la story du soir');
      await page.getByRole('dialog').getByRole('button', { name: 'Ajouter' }).click();
      await shows(page.getByText('Filmer la story du soir'));
      await page.reload();
      await shows(page.getByText('Filmer la story du soir'));
    });
  });
});
