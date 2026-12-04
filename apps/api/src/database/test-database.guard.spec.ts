import { describe, expect, it } from 'vitest';
import { assertTestDatabaseUrl } from './test-database.guard.js';

describe('assertTestDatabaseUrl', () => {
  it('accepts a dedicated PostgreSQL test database', () => {
    expect(() =>
      assertTestDatabaseUrl('postgresql://workpilot:secret@localhost:5433/workpilot_test'),
    ).not.toThrow();
  });

  it.each(['postgresql://workpilot:secret@localhost:5433/workpilot', 'not-a-database-url'])(
    'rejects a destructive E2E target: %s',
    (databaseUrl) => {
      expect(() => assertTestDatabaseUrl(databaseUrl)).toThrow(/test database/i);
    },
  );
});
