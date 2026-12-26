import { HttpException, HttpStatus, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { RedisService } from '../../redis/redis.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { AuthService } from './auth.service.js';
import type { OtpDeliveryAdapter } from './otp-delivery.adapter.js';
import type { TotpService } from './totp.service.js';

describe('AuthService security controls', () => {
  function createService(overrides?: {
    prisma?: unknown;
    redis?: unknown;
    audit?: unknown;
  }) {
    const prismaMock = (overrides?.prisma ?? {}) as PrismaService;
    const redisMock = (overrides?.redis ?? {
      getClient: () => ({}),
    }) as RedisService;
    const jwtMock = {
      signAsync: vi.fn().mockResolvedValue('signed-token'),
      verifyAsync: vi.fn(),
    } as unknown as JwtService;
    const configMock = {
      get: vi.fn().mockReturnValue('test_secret_32_characters_minimum'),
    } as unknown as ConfigService;
    const totpMock = {} as unknown as TotpService;
    const auditMock = (overrides?.audit ?? {
      record: vi.fn().mockResolvedValue(undefined),
    }) as AuditService;
    const otpAdapterMock = {
      sendOtp: vi.fn().mockResolvedValue(undefined),
    } as OtpDeliveryAdapter;

    return {
      service: new AuthService(
        prismaMock,
        redisMock,
        jwtMock,
        configMock,
        totpMock,
        auditMock,
        otpAdapterMock,
      ),
      auditMock,
    };
  }

  it('rate-limits parent OTP requests after 3 attempts per hour (HTTP 429)', async () => {
    const prismaMock = {
      school: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'school-1', name: 'Demo', code: 'DEMO-PK' }),
      },
    };
    const redisClientMock = {
      incr: vi.fn().mockResolvedValue(4),
      expire: vi.fn(),
    };
    const redisMock = { getClient: () => redisClientMock };

    const { service } = createService({ prisma: prismaMock, redis: redisMock });

    await expect(
      service.requestParentOtp(
        { schoolCode: 'DEMO-PK', phone: '+923001112222' },
        { ipAddress: '127.0.0.1', userAgent: 'vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof HttpException &&
        err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it('revokes entire token family and writes audit log on refresh token replay', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const prismaMock = {
      refreshSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sess-old',
          schoolId: 'school-1',
          userId: 'user-1',
          familyId: 'fam-99',
          revokedAt: new Date(Date.now() - 10_000),
          expiresAt: new Date(Date.now() + 60_000),
        }),
        updateMany,
      },
    };

    const { service, auditMock } = createService({ prisma: prismaMock });

    await expect(
      service.refreshSession('replayed-raw-token', {
        ipAddress: '127.0.0.1',
        userAgent: 'vitest',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { familyId: 'fam-99', revokedAt: null },
      }),
    );
    expect(auditMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_REFRESH_REPLAY_DETECTED',
        entityId: 'sess-old',
      }),
    );
  });
});
