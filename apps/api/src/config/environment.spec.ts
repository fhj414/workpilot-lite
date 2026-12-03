import { describe, expect, it } from 'vitest';
import { parseEnvironment } from './environment.js';

const validEnvironment = {
  DATABASE_URL: 'postgresql://workpilot:secret@localhost:5432/workpilot',
  API_PORT: '4000',
  WEB_ORIGIN: 'http://localhost:3000',
  DEMO_TENANT_ID: 'demo-tenant',
  DEMO_USER_ID: 'demo-user',
};

describe('parseEnvironment', () => {
  it('normalizes a valid API environment', () => {
    expect(parseEnvironment(validEnvironment)).toEqual({
      DATABASE_URL: validEnvironment.DATABASE_URL,
      API_PORT: 4000,
      WEB_ORIGIN: validEnvironment.WEB_ORIGIN,
      DEMO_TENANT_ID: validEnvironment.DEMO_TENANT_ID,
      DEMO_USER_ID: validEnvironment.DEMO_USER_ID,
    });
  });

  it('rejects a missing database connection', () => {
    expect(() => parseEnvironment({ ...validEnvironment, DATABASE_URL: undefined })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects a malformed frontend origin', () => {
    expect(() => parseEnvironment({ ...validEnvironment, WEB_ORIGIN: 'localhost:3000' })).toThrow(
      /WEB_ORIGIN/,
    );
  });

  it('rejects a non-local frontend origin', () => {
    expect(() =>
      parseEnvironment({ ...validEnvironment, WEB_ORIGIN: 'https://workpilot.example.com' }),
    ).toThrow(/WEB_ORIGIN/);
  });
});
