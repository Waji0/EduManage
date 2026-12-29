import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  MfaSetupSchema,
  MfaVerifySchema,
  ParentOtpRequestSchema,
  ParentOtpVerifySchema,
  StaffLoginSchema,
  type MfaSetupInput,
  type MfaVerifyInput,
  type ParentOtpRequestInput,
  type ParentOtpVerifyInput,
  type StaffLoginInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { AuthService } from './auth.service.js';

const REFRESH_COOKIE = 'refresh_token';
const SESSION_INDICATOR_COOKIE = 'edumanage_session';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setSessionCookies(res: Response, refreshToken: string): void {
    const isSecure = process.env.COOKIE_SECURE === 'true';
    const maxAgeMs = 7 * 24 * 60 * 60 * 1000;

    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/api/auth',
      maxAge: maxAgeMs,
    });

    // Non-sensitive session presence flag read by Next.js 16 proxy.ts
    res.cookie(SESSION_INDICATOR_COOKIE, '1', {
      httpOnly: false,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: maxAgeMs,
    });
  }

  private clearSessionCookies(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    res.clearCookie(SESSION_INDICATOR_COOKIE, { path: '/' });
  }

  private getMeta(req: Request) {
    return {
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  @Post('staff/login')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Staff login (Admin, Accountant, Teacher) with Argon2id' })
  async staffLogin(
    @Body(new ZodValidationPipe(StaffLoginSchema)) body: StaffLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.staffLogin(body, this.getMeta(req));
    if (result.refreshToken) {
      this.setSessionCookies(res, result.refreshToken);
    }
    return result.response;
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Initialize TOTP MFA secret and QR code for Admin/Accountant' })
  async setupMfa(
    @Body(new ZodValidationPipe(MfaSetupSchema)) body: MfaSetupInput,
  ) {
    return this.authService.setupMfa(body.mfaChallengeToken);
  }

  @Post('mfa/verify')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit TOTP MFA code and issue session tokens' })
  async verifyMfa(
    @Body(new ZodValidationPipe(MfaVerifySchema)) body: MfaVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issued = await this.authService.verifyMfa(body, this.getMeta(req));
    this.setSessionCookies(res, issued.refreshToken);
    return issued.tokenResponse;
  }

  @Post('parent/otp/request')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request passwordless +92 phone OTP for Parent login' })
  async requestParentOtp(
    @Body(new ZodValidationPipe(ParentOtpRequestSchema))
    body: ParentOtpRequestInput,
    @Req() req: Request,
  ) {
    return this.authService.requestParentOtp(body, this.getMeta(req));
  }

  @Post('parent/otp/verify')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Parent 6-digit OTP and issue session tokens' })
  async verifyParentOtp(
    @Body(new ZodValidationPipe(ParentOtpVerifySchema))
    body: ParentOtpVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const issued = await this.authService.verifyParentOtp(
      body,
      this.getMeta(req),
    );
    this.setSessionCookies(res, issued.refreshToken);
    return issued.tokenResponse;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate HttpOnly refresh token and issue a fresh access JWT' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const rawRefresh = cookies?.[REFRESH_COOKIE];
    try {
      const issued = await this.authService.refreshSession(
        rawRefresh,
        this.getMeta(req),
      );
      this.setSessionCookies(res, issued.refreshToken);
      return issued.tokenResponse;
    } catch (err) {
      this.clearSessionCookies(res);
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke refresh session and clear auth cookies' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    await this.authService.logout(cookies?.[REFRESH_COOKIE]);
    this.clearSessionCookies(res);
    return { loggedOut: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return current authenticated user profile and verified children' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.userId, user.schoolId);
  }
}
