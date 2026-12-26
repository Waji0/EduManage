import { describe, expect, it, vi } from 'vitest';
import { AppController } from './app.controller.js';
import type { PrismaService } from './prisma/prisma.service.js';
import type { RedisService } from './redis/redis.service.js';

describe('AppController', () => {
  it('returns ok when both PostgreSQL and Redis respond', async () => {
    const prismaMock = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const redisMock = {
      ping: vi.fn().mockResolvedValue(true),
    } as unknown as RedisService;

    const controller = new AppController(prismaMock, redisMock);
    const result = await controller.health();

    expect(result.status).toBe('ok');
    expect(result.db).toBe(true);
    expect(result.redis).toBe(true);
    expect(typeof result.timestamp).toBe('string');
  });

  it('returns degraded when Redis is unavailable', async () => {
    const prismaMock = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const redisMock = {
      ping: vi.fn().mockResolvedValue(false),
    } as unknown as RedisService;

    const controller = new AppController(prismaMock, redisMock);
    const result = await controller.health();

    expect(result.status).toBe('degraded');
    expect(result.db).toBe(true);
    expect(result.redis).toBe(false);
  });
});
