import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface DemoIdentity {
  tenantId: string;
  userId: string;
}

/**
 * Day 1 development identity only. This is not authentication and must be
 * replaced by real authentication and authorization on Day 4.
 */
@Injectable()
export class DemoIdentityProvider {
  constructor(private readonly configService: ConfigService) {}

  getIdentity(): DemoIdentity {
    return {
      tenantId: this.configService.getOrThrow<string>('DEMO_TENANT_ID'),
      userId: this.configService.getOrThrow<string>('DEMO_USER_ID'),
    };
  }
}
