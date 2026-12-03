import { Global, Module } from '@nestjs/common';
import { DemoIdentityProvider } from './demo-identity.provider.js';

@Global()
@Module({
  providers: [DemoIdentityProvider],
  exports: [DemoIdentityProvider],
})
export class IdentityModule {}
