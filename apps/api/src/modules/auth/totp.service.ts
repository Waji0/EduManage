import { Injectable } from '@nestjs/common';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

export interface TotpSetupPayload {
  secret: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
}

@Injectable()
export class TotpService {
  private readonly issuer = 'EduManage';

  async generateSetup(accountLabel: string): Promise<TotpSetupPayload> {
    const totp = new OTPAuth.TOTP({
      issuer: this.issuer,
      label: accountLabel,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    });

    const otpauthUri = totp.toString();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

    return {
      secret: totp.secret.base32,
      otpauthUri,
      qrCodeDataUrl,
    };
  }

  verifyCode(token: string, secretBase32: string): boolean {
    const totp = new OTPAuth.TOTP({
      issuer: this.issuer,
      label: 'User',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    const delta = totp.validate({ token, window: 1 });
    return delta !== null;
  }
}
