import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service.js';
import { HealthService } from './health.service.js';

function createPrismaService(query: ReturnType<typeof vi.fn>): PrismaService {
  return { $queryRaw: query } as unknown as PrismaService;
}

describe('HealthService', () => {
  it('reports the database as available after a successful query', async () => {
    const service = new HealthService(
      createPrismaService(vi.fn().mockResolvedValue([{ result: 1 }])),
    );

    await expect(service.check()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('reports service unavailable when the database query fails', async () => {
    const service = new HealthService(
      createPrismaService(vi.fn().mockRejectedValue(new Error('connection refused'))),
    );

    await expect(service.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
