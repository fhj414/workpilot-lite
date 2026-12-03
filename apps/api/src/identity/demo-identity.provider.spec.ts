import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { DemoIdentityProvider } from './demo-identity.provider.js';

describe('DemoIdentityProvider', () => {
  it('returns the server-configured development identity', () => {
    const config = new ConfigService({
      DEMO_TENANT_ID: 'demo-tenant',
      DEMO_USER_ID: 'demo-user',
    });
    const provider = new DemoIdentityProvider(config);

    expect(provider.getIdentity()).toEqual({
      tenantId: 'demo-tenant',
      userId: 'demo-user',
    });
  });
});
