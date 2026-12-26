import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type {
  AuthTokenResponse,
  AuthUser,
  MfaSetupResponse,
  MfaVerifyInput,
  ParentOtpRequestInput,
  ParentOtpVerifyInput,
  StaffLoginInput,
  StaffLoginResponse,
} from '@edumanage/shared';
import type {
  JwtAccessPayload,
  JwtMfaChallengePayload,
} from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  OTP_DELIVERY_ADAPTER,
  type OtpDeliveryAdapter,
} from './otp-delivery.adapter.js';
import { TotpService } from './totp.service.js';

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface IssuedSessionResult {
  tokenResponse: AuthTokenResponse;
  refreshToken: string;
}

const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MINUTES = 15;
const OTP_TTL_SECONDS = 300;
const OTP_RATE_LIMIT_MAX = 3;
const OTP_RATE_LIMIT_WINDOW_SECONDS = 3600;
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const REFRESH_TTL_DAYS = 7;

@Injectable()
export class AuthService {
  private readonly mfaSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly totpService: TotpService,
    private readonly auditService: AuditService,
    @Inject(OTP_DELIVERY_ADAPTER)
    private readonly otpAdapter: OtpDeliveryAdapter,
  ) {
    this.mfaSecret =
      this.configService.get<string>('JWT_MFA_SECRET') ??
      'edumanage_dev_mfa_secret_change_in_production_32chars_min';
  }

  private sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  async staffLogin(
    input: StaffLoginInput,
    meta: RequestMeta,
  ): Promise<{ response: StaffLoginResponse; refreshToken?: string }> {
    const school = await this.prisma.school.findUnique({
      where: { code: input.schoolCode.toUpperCase() },
    });
    if (!school) {
      throw new UnauthorizedException('Invalid school code or credentials');
    }

    const user = await this.prisma.forSchool(school.id).user.findFirst({
      where: {
        email: input.email.toLowerCase(),
        role: { in: ['ADMIN', 'TEACHER', 'ACCOUNTANT'] },
      },
    });

    if (!user || !user.isActive || !user.passwordHash) {
      throw new UnauthorizedException('Invalid school code or credentials');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException(
        'Account is temporarily locked due to repeated failed attempts. Try again later.',
      );
    }

    const validPassword = await argon2.verify(user.passwordHash, input.password);
    if (!validPassword) {
      const nextFailures = user.failedLoginAttempts + 1;
      const shouldLock = nextFailures >= MAX_LOGIN_FAILURES;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextFailures,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
            : null,
        },
      });

      await this.auditService.record({
        schoolId: school.id,
        actorUserId: user.id,
        actorRole: user.role,
        action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        after: { failedLoginAttempts: nextFailures },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      throw new UnauthorizedException('Invalid school code or credentials');
    }

    // Reset failure counter on valid password
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    // Admin and Accountant require TOTP MFA
    if (user.role === 'ADMIN' || user.role === 'ACCOUNTANT') {
      const challengePayload: JwtMfaChallengePayload = {
        sub: user.id,
        schoolId: school.id,
        role: user.role,
        type: 'mfa_challenge',
      };
      const mfaChallengeToken = await this.jwtService.signAsync(
        challengePayload,
        {
          secret: this.mfaSecret,
          expiresIn: '5m',
        },
      );

      return {
        response: user.totpEnabled
          ? { mfaRequired: true, mfaChallengeToken }
          : { mfaSetupRequired: true, mfaChallengeToken },
      };
    }

    // Teacher logs in directly after Argon2id verification
    const issued = await this.issueSession(user.id, school.id, meta);
    await this.auditService.record({
      schoolId: school.id,
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      response: issued.tokenResponse,
      refreshToken: issued.refreshToken,
    };
  }

  async setupMfa(mfaChallengeToken: string): Promise<MfaSetupResponse> {
    const challenge = await this.verifyMfaChallenge(mfaChallengeToken);
    const user = await this.prisma
      .forSchool(challenge.schoolId)
      .user.findFirst({ where: { id: challenge.sub } });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const setup = await this.totpService.generateSetup(
      user.email ?? user.fullName,
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpSecret: setup.secret },
    });

    return setup;
  }

  async verifyMfa(
    input: MfaVerifyInput,
    meta: RequestMeta,
  ): Promise<IssuedSessionResult> {
    const challenge = await this.verifyMfaChallenge(input.mfaChallengeToken);
    const user = await this.prisma
      .forSchool(challenge.schoolId)
      .user.findFirst({ where: { id: challenge.sub } });

    if (!user || !user.totpSecret) {
      throw new BadRequestException('TOTP MFA setup has not been initialized');
    }

    const valid = this.totpService.verifyCode(input.code, user.totpSecret);
    if (!valid) {
      await this.auditService.record({
        schoolId: challenge.schoolId,
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_MFA_FAILED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid TOTP code');
    }

    const wasEnabled = user.totpEnabled;
    if (!wasEnabled) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { totpEnabled: true },
      });
    }

    const issued = await this.issueSession(user.id, challenge.schoolId, meta);
    await this.auditService.record({
      schoolId: challenge.schoolId,
      actorUserId: user.id,
      actorRole: user.role,
      action: wasEnabled ? 'AUTH_MFA_VERIFIED' : 'AUTH_MFA_ENROLLED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return issued;
  }

  async requestParentOtp(
    input: ParentOtpRequestInput,
    meta: RequestMeta,
  ): Promise<{ message: string; expiresInSeconds: number }> {
    const school = await this.prisma.school.findUnique({
      where: { code: input.schoolCode.toUpperCase() },
    });
    if (!school) {
      throw new BadRequestException('Invalid school code');
    }

    const redis = this.redisService.getClient();
    const rateKey = `otp:rate:${school.id}:${input.phone}`;
    const currentCount = await redis.incr(rateKey);
    if (currentCount === 1) {
      await redis.expire(rateKey, OTP_RATE_LIMIT_WINDOW_SECONDS);
    }
    if (currentCount > OTP_RATE_LIMIT_MAX) {
      throw new HttpException(
        'Too many OTP requests. Please try again after 1 hour.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const parent = await this.prisma.forSchool(school.id).user.findFirst({
      where: { phone: input.phone, role: 'PARENT', isActive: true },
    });

    if (parent) {
      const code = String(randomInt(100000, 1000000));
      const codeKey = `otp:code:${school.id}:${input.phone}`;
      await redis.set(
        codeKey,
        JSON.stringify({ hash: this.sha256(code), attempts: 0 }),
        'EX',
        OTP_TTL_SECONDS,
      );

      await this.otpAdapter.sendOtp({
        phone: input.phone,
        code,
        schoolName: school.name,
      });

      await this.auditService.record({
        schoolId: school.id,
        actorUserId: parent.id,
        actorRole: 'PARENT',
        action: 'AUTH_OTP_REQUESTED',
        entityType: 'User',
        entityId: parent.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    // Generic response to avoid leaking whether a phone number is registered
    return {
      message: 'If this phone number is registered, an OTP has been sent.',
      expiresInSeconds: OTP_TTL_SECONDS,
    };
  }

  async verifyParentOtp(
    input: ParentOtpVerifyInput,
    meta: RequestMeta,
  ): Promise<IssuedSessionResult> {
    const school = await this.prisma.school.findUnique({
      where: { code: input.schoolCode.toUpperCase() },
    });
    if (!school) {
      throw new UnauthorizedException('Invalid OTP or school code');
    }

    const redis = this.redisService.getClient();
    const codeKey = `otp:code:${school.id}:${input.phone}`;
    const storedRaw = await redis.get(codeKey);
    if (!storedRaw) {
      throw new UnauthorizedException('OTP expired or invalid');
    }

    const stored = JSON.parse(storedRaw) as { hash: string; attempts: number };
    const providedHash = this.sha256(input.code);

    if (providedHash !== stored.hash) {
      const nextAttempts = stored.attempts + 1;
      if (nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS) {
        await redis.del(codeKey);
      } else {
        const ttl = await redis.ttl(codeKey);
        await redis.set(
          codeKey,
          JSON.stringify({ hash: stored.hash, attempts: nextAttempts }),
          'EX',
          ttl > 0 ? ttl : OTP_TTL_SECONDS,
        );
      }
      throw new UnauthorizedException('OTP expired or invalid');
    }

    await redis.del(codeKey);

    const parent = await this.prisma.forSchool(school.id).user.findFirst({
      where: { phone: input.phone, role: 'PARENT', isActive: true },
    });
    if (!parent) {
      throw new UnauthorizedException('Parent account not found');
    }

    if (input.acceptConsent && !parent.consentAcceptedAt) {
      await this.prisma.user.update({
        where: { id: parent.id },
        data: { consentAcceptedAt: new Date() },
      });
    }

    const issued = await this.issueSession(parent.id, school.id, meta);
    await this.auditService.record({
      schoolId: school.id,
      actorUserId: parent.id,
      actorRole: 'PARENT',
      action: 'AUTH_PARENT_OTP_VERIFIED',
      entityType: 'User',
      entityId: parent.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return issued;
  }

  async refreshSession(
    rawRefreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<IssuedSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const tokenHash = this.sha256(rawRefreshToken);
    const existing = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
    });

    if (!existing) {
      throw new UnauthorizedException('Invalid refresh session');
    }

    // Replay detection: an already-revoked refresh token was presented again!
    if (existing.revokedAt) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.record({
        schoolId: existing.schoolId,
        actorUserId: existing.userId,
        action: 'AUTH_REFRESH_REPLAY_DETECTED',
        entityType: 'RefreshSession',
        entityId: existing.id,
        after: { familyId: existing.familyId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException(
        'Refresh token reuse detected. All sessions in this family have been revoked.',
      );
    }

    if (existing.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh session expired');
    }

    // Revoke old token and issue rotated token within the same family
    await this.prisma.refreshSession.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    return this.issueSession(
      existing.userId,
      existing.schoolId,
      meta,
      existing.familyId,
    );
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }
    const tokenHash = this.sha256(rawRefreshToken);
    await this.prisma.refreshSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getMe(userId: string, schoolId: string): Promise<AuthUser> {
    const user = await this.prisma.forSchool(schoolId).user.findFirst({
      where: { id: userId },
      include: { school: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    let children: AuthUser['children'];
    let pendingGuardianshipsCount: number | undefined;

    if (user.role === 'PARENT') {
      const links = await this.prisma
        .forSchool(schoolId)
        .guardianship.findMany({
          where: { parentUserId: user.id },
          include: { student: true },
          orderBy: { createdAt: 'asc' },
        });

      children = links
        .filter((link) => link.status === 'VERIFIED')
        .map((link) => ({
          id: link.student.id,
          admissionNo: link.student.admissionNo,
          fullName: link.student.fullName,
          status: link.student.status,
          relation: link.relation,
        }));
      pendingGuardianshipsCount = links.filter(
        (link) => link.status === 'PENDING',
      ).length;
    }

    return {
      id: user.id,
      schoolId: user.schoolId,
      schoolCode: user.school.code,
      schoolName: user.school.name,
      role: user.role,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      totpEnabled: user.totpEnabled,
      consentAcceptedAt: user.consentAcceptedAt
        ? user.consentAcceptedAt.toISOString()
        : null,
      children,
      pendingGuardianshipsCount,
    };
  }

  private async verifyMfaChallenge(
    token: string,
  ): Promise<JwtMfaChallengePayload> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtMfaChallengePayload>(
        token,
        { secret: this.mfaSecret },
      );
      if (payload.type !== 'mfa_challenge') {
        throw new UnauthorizedException('Invalid MFA challenge token');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Expired or invalid MFA challenge token');
    }
  }

  private async issueSession(
    userId: string,
    schoolId: string,
    meta: RequestMeta,
    existingFamilyId?: string,
  ): Promise<IssuedSessionResult> {
    const authUser = await this.getMe(userId, schoolId);

    const payload: JwtAccessPayload = {
      sub: authUser.id,
      schoolId: authUser.schoolId,
      role: authUser.role,
      mfaVerified: true,
      email: authUser.email,
      phone: authUser.phone,
      type: 'access',
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: '15m',
    });

    const refreshToken = randomBytes(48).toString('hex');
    const familyId = existingFamilyId ?? randomUUID();

    await this.prisma.forSchool(schoolId).refreshSession.create({
      data: {
        schoolId,
        userId: authUser.id,
        familyId,
        tokenHash: this.sha256(refreshToken),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: new Date(
          Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
        ),
      },
    });

    return {
      tokenResponse: {
        accessToken,
        user: authUser,
      },
      refreshToken,
    };
  }
}
