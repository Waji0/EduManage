import { Injectable, Logger } from '@nestjs/common';

export const OTP_DELIVERY_ADAPTER = Symbol('OTP_DELIVERY_ADAPTER');

export interface OtpDeliveryAdapter {
  sendOtp(params: {
    phone: string;
    code: string;
    schoolName: string;
  }): Promise<void>;
}

/**
 * Local development adapter that logs OTP codes to the API console.
 * In Phase 3+, swap for WhatsApp/SMS production adapter via DI token.
 */
@Injectable()
export class ConsoleOtpDeliveryAdapter implements OtpDeliveryAdapter {
  private readonly logger = new Logger(ConsoleOtpDeliveryAdapter.name);

  async sendOtp(params: {
    phone: string;
    code: string;
    schoolName: string;
  }): Promise<void> {
    this.logger.log(
      `[DEV OTP] School="${params.schoolName}" Phone=${params.phone} Code=${params.code} (valid 5 min)`,
    );
    await Promise.resolve();
  }
}
