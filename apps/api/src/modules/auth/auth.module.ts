import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import {
  ConsoleOtpDeliveryAdapter,
  OTP_DELIVERY_ADAPTER,
} from './otp-delivery.adapter.js';
import { TotpService } from './totp.service.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret:
          configService.get<string>('JWT_SECRET') ??
          'edumanage_dev_jwt_secret_change_in_production_32chars_min',
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TotpService,
    {
      provide: OTP_DELIVERY_ADAPTER,
      useClass: ConsoleOtpDeliveryAdapter,
    },
  ],
  exports: [AuthService, TotpService],
})
export class AuthModule {}
