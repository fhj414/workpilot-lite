export function assertTestDatabaseUrl(databaseUrl: string): void {
  let databaseName = '';
  try {
    const parsed = new URL(databaseUrl);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  } catch {
    throw new Error('E2E requires a valid dedicated test database URL.');
  }

  if (!databaseName.endsWith('_test')) {
    throw new Error('E2E requires a dedicated test database whose name ends with "_test".');
  }
}
