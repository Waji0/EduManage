import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';

export const PAYMENT_GATEWAY_ADAPTER = Symbol('PAYMENT_GATEWAY_ADAPTER');

export interface CreateGatewayCheckoutParams {
  amountPaisa: number;
  currency: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}

export interface GatewayCheckoutResult {
  provider: string;
  sessionId: string;
  checkoutUrl: string;
  isMock: boolean;
}

export interface VerifiedWebhookEvent {
  eventId: string;
  sessionId: string;
  type: 'checkout.session.completed';
}

export interface PaymentGatewayAdapter {
  readonly providerName: string;
  readonly isMock: boolean;
  createCheckoutSession(
    params: CreateGatewayCheckoutParams,
  ): Promise<GatewayCheckoutResult>;
  verifyWebhookEvent(
    rawBody: Buffer,
    signature: string,
  ): VerifiedWebhookEvent | null;
}

/**
 * Pluggable Payment Gateway Adapter:
 * - Uses real Stripe Checkout & Webhook signature verification when STRIPE_SECRET_KEY is configured.
 * - Falls back cleanly to a dev Mock gateway when STRIPE_SECRET_KEY is empty so local
 *   end-to-end checkout & webhook reconciliation works with zero external credentials.
 */
@Injectable()
export class StripeOrMockPaymentAdapter implements PaymentGatewayAdapter {
  private readonly logger = new Logger(StripeOrMockPaymentAdapter.name);
  private readonly stripe: Stripe | null;
  private readonly webhookSecret: string | null;
  readonly providerName: string;
  readonly isMock: boolean;

  constructor(configService: ConfigService) {
    const secretKey = configService.get<string>('STRIPE_SECRET_KEY')?.trim();
    this.webhookSecret =
      configService.get<string>('STRIPE_WEBHOOK_SECRET')?.trim() || null;

    if (secretKey) {
      this.stripe = new Stripe(secretKey);
      this.providerName = 'STRIPE';
      this.isMock = false;
    } else {
      this.stripe = null;
      this.providerName = 'MOCK';
      this.isMock = true;
      this.logger.log(
        'STRIPE_SECRET_KEY not set — using local MockPaymentGatewayAdapter for dev testing.',
      );
    }
  }

  async createCheckoutSession(
    params: CreateGatewayCheckoutParams,
  ): Promise<GatewayCheckoutResult> {
    if (!this.stripe) {
      const sessionId = `mock_cs_${randomUUID()}`;
      return {
        provider: 'MOCK',
        sessionId,
        checkoutUrl: `${params.successUrl}?mockSessionId=${encodeURIComponent(sessionId)}`,
        isMock: true,
      };
    }

    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      currency: params.currency.toLowerCase(),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: params.currency.toLowerCase(),
            unit_amount: params.amountPaisa,
            product_data: {
              name: params.description,
            },
          },
        },
      ],
      metadata: params.metadata,
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    });

    if (!session.url) {
      throw new BadRequestException('Stripe did not return a checkout URL');
    }

    return {
      provider: 'STRIPE',
      sessionId: session.id,
      checkoutUrl: session.url,
      isMock: false,
    };
  }

  verifyWebhookEvent(
    rawBody: Buffer,
    signature: string,
  ): VerifiedWebhookEvent | null {
    if (!this.stripe || !this.webhookSecret) {
      throw new BadRequestException(
        'Stripe webhook verification is not configured (set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET)',
      );
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch (err) {
      throw new BadRequestException(
        `Invalid Stripe webhook signature: ${err instanceof Error ? err.message : 'verification failed'}`,
      );
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        eventId: event.id,
        sessionId: session.id,
        type: 'checkout.session.completed',
      };
    }

    return null;
  }
}
