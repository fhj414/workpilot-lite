import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service.js';

export async function resetDatabase(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
}
