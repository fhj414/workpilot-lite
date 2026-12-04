import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service.js';
import { assertTestDatabaseUrl } from '../src/database/test-database.guard.js';

export async function resetDatabase(app: INestApplication): Promise<void> {
  assertTestDatabaseUrl(process.env.DATABASE_URL ?? '');
  const prisma = app.get(PrismaService);
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
}
