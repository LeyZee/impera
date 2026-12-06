import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDbClient } from './client';
import { ensureServiceLogin } from './migrate';

const projectRef = 'abcdefghijklmnopqrst';
const poolerHost = 'aws-0-test-1.pooler.supabase.com';

describe('ensureServiceLogin', () => {
  // The pool opens connections lazily, and execute is stubbed before every call.
  const admin = createDbClient('postgresql://test:fixture@database.invalid:5432/postgres');
  const execute = vi.spyOn(admin.db, 'execute');

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({
      command: 'SELECT',
      rowCount: 1,
      oid: 0,
      rows: [{ canLogin: true }],
      fields: [],
    });
  });

  afterAll(() => admin.close());

  it.each([
    'postgresql://impera_service:fixture@postgres:5432/postgres',
    `postgresql://impera_service.${projectRef}:fixture@${poolerHost}:5432/postgres`,
  ])('leaves a login-enabled service role alone for %s', async (url) => {
    await expect(ensureServiceLogin(admin, url)).resolves.toBe(false);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([
    `postgresql://nirvana_app.${projectRef}:fixture@${poolerHost}:5432/postgres`,
    `postgresql://impera_service.${projectRef}:fixture@${poolerHost}:6543/postgres`,
    `postgresql://impera_service.${projectRef}:fixture@${poolerHost}.invalid:5432/postgres`,
    `postgresql://impera_service.not_a_project_ref:fixture@${poolerHost}:5432/postgres`,
  ])('rejects a username outside the service role formats for %s', async (url) => {
    await expect(ensureServiceLogin(admin, url)).rejects.toThrow(
      'DATABASE_SERVICE_URL must connect as impera_service',
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('still requires a password for the pooled service role', async () => {
    const url = `postgresql://impera_service.${projectRef}@${poolerHost}:5432/postgres`;
    await expect(ensureServiceLogin(admin, url)).rejects.toThrow(
      'DATABASE_SERVICE_URL must carry a password',
    );
    expect(execute).not.toHaveBeenCalled();
  });
});
