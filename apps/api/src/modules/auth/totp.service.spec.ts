import { describe, expect, it } from 'vitest';
import * as OTPAuth from 'otpauth';
import { TotpService } from './totp.service.js';

describe('TotpService', () => {
  const service = new TotpService();

  it('generates a valid Base32 secret, otpauth URI, QR code, and validates live token', async () => {
    const setup = await service.generateSetup('admin@demo.edu.pk');

    expect(setup.secret.length).toBeGreaterThanOrEqual(16);
    expect(setup.otpauthUri).toContain('otpauth://totp/');
    expect(setup.qrCodeDataUrl.startsWith('data:image/png;base64,')).toBe(true);

    const liveCode = new OTPAuth.TOTP({
      issuer: 'EduManage',
      label: 'admin@demo.edu.pk',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(setup.secret),
    }).generate();

    expect(service.verifyCode(liveCode, setup.secret)).toBe(true);
    expect(service.verifyCode('000000', setup.secret)).toBe(false);
  });
});
