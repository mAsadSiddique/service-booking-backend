import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { RESPONSE_MESSAGES } from '../utils/enums';
import {
  Paddle,
  Environment,
  EventName,
  ApiError,
} from '@paddle/paddle-node-sdk';

@Injectable()
export class PaymentsService {
  private paddle: Paddle;
  private readonly logger = new Logger(PaymentsService.name);

  /**
   * Config-only hint (used if the key prefix is ambiguous).
   * Only `production` / `live` → live API; everything else → sandbox.
   */
  private static environmentFromConfig(raw: string | undefined): Environment {
    const v = raw?.toLowerCase().trim() ?? '';
    if (v === 'production' || v === 'live') {
      return Environment.production;
    }
    return Environment.sandbox;
  }

  /**
   * Paddle rejects requests (often 403 forbidden) if the API host does not match the key:
   * live keys → api.paddle.com, sandbox keys → sandbox-api.paddle.com.
   */
  private static resolvePaddleEnvironment(
    apiKey: string,
    paddleEnvRaw: string | undefined,
  ): Environment {
    const k = apiKey.trim();
    if (k.startsWith('pdl_live_')) {
      return Environment.production;
    }
    if (k.startsWith('pdl_sdbx_')) {
      return Environment.sandbox;
    }
    return PaymentsService.environmentFromConfig(paddleEnvRaw);
  }

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    const paddleEnvRaw = this.config.get<string>('PADDLE_ENVIRONMENT');
    const apiKey = this.config.get<string>('PADDLE_API_KEY') ?? '';
    const fromConfig = PaymentsService.environmentFromConfig(paddleEnvRaw);
    const environment = PaymentsService.resolvePaddleEnvironment(
      apiKey,
      paddleEnvRaw,
    );

    this.paddle = new Paddle(apiKey, { environment });

    const label =
      environment === Environment.production ? 'production (live)' : 'sandbox (test)';
    this.logger.log(`Paddle API: ${label} (${environment})`);

    if (fromConfig !== environment) {
      if (environment === Environment.production) {
        this.logger.warn(
          'PADDLE_ENVIRONMENT suggests sandbox but your key is a LIVE key (pdl_live_…): using PRODUCTION API. For sandbox testing, create a key in Paddle with Sandbox mode on (pdl_sdbx_…) and set PADDLE_ENVIRONMENT=sandbox.',
        );
      } else {
        this.logger.warn(
          'PADDLE_ENVIRONMENT suggests production but your key is a SANDBOX key (pdl_sdbx_…): using SANDBOX API. For live sales, use a live key and PADDLE_ENVIRONMENT=production.',
        );
      }
    }
  }

  // ── 1. Create Paddle Checkout Transaction ───────────────────────────
  async createCheckoutSession(bookingId: number, customerId: number) {
    const payment = await this.prisma.payment.findUnique({
      where: { bookingId },
      include: { booking: { include: { service: true } } },
    });

    if (!payment) throw new NotFoundException('Payment record not found');

    if (payment.booking.customerId !== customerId)
      throw new ForbiddenException('Access denied');

    if (payment.status === 'PAID')
      throw new BadRequestException('This booking is already paid');

    const canCheckout =
      payment.booking.status === 'COMPLETED' && payment.status === 'UNPAID';

    if (!canCheckout) {
      throw new BadRequestException(
        RESPONSE_MESSAGES.JOB_MUST_BE_COMPLETED_BEFORE_PAYMENT,
      );
    }

    const apiKey = this.config.get<string>('PADDLE_API_KEY')?.trim();
    if (
      !apiKey ||
      apiKey.includes('YOUR_API_KEY') ||
      apiKey.includes('YOUR_SANDBOX')
    ) {
      throw new ServiceUnavailableException(
        'Paddle is not configured: set a real PADDLE_API_KEY in .env (sandbox dev: pdl_sdbx_… from Paddle → Developer tools)',
      );
    }

    const frontendUrl = this.config.get<string>('FRONTEND_URL')?.trim();
    if (!frontendUrl) {
      throw new ServiceUnavailableException(
        'FRONTEND_URL is not set in .env (required for checkout return URL)',
      );
    }

    const successUrl = `https://db75-149-71-36-145.ngrok-free.app/customer/payment/success?bookingId=${bookingId}`;

    try {
      const transaction = await this.paddle.transactions.create({
        items: [
          {
            price: {
              description: `${payment.booking.service.name} — Booking #${bookingId}`,
              name: `${payment.booking.service.icon} ${payment.booking.service.name}`,
              unitPrice: {
                amount: String(Math.round(payment.amount * 100)),
                currencyCode: 'USD',
              },
              product: {
                name: payment.booking.service.name,
                description: `${payment.booking.service.description} (${payment.booking.service.duration})`,
                taxCategory: 'standard',
              },
            },
            quantity: 1,
          },
        ],
        customData: {
          bookingId: String(bookingId),
          customerId: String(customerId),
        },
        checkout: {
          url: successUrl,
        },
      });

      const checkoutUrl = transaction.checkout?.url;
      if (!checkoutUrl) {
        this.logger.warn(
          `Paddle transaction ${transaction.id} has no checkout.url; transaction may need different Paddle settings`,
        );
      }

      await this.prisma.payment.update({
        where: { bookingId },
        data: { paddleTransactionId: transaction.id },
      });

      return {
        transactionId: transaction.id,
        checkoutUrl,
      };
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.detail ?? err.message;
        this.logger.warn(
          `Paddle transactions.create failed: ${detail} (code=${err.code})`,
        );
        const permissionHint =
          err.code === 'forbidden'
            ? ' Common fixes: (1) Use a SANDBOX key (pdl_sdbx_…) with sandbox API, or a LIVE key (pdl_live_…) with production API — mismatched key/host returns 403 even with “full” permissions. (2) In Paddle → Developer tools → Authentication, use a server API key with transaction permissions (not a client-side token). (3) Create the key while Sandbox/Live toggle matches the environment you use.'
            : '';
        const checkoutNotEnabledHint =
          err.code === 'transaction_checkout_not_enabled' ||
          detail.toLowerCase().includes('checkout has not yet been enabled')
            ? ' Finish Paddle seller onboarding in the dashboard (business verification, payouts, tax), or contact Paddle Seller Support. For local development before live is approved, use a Sandbox API key and PADDLE_ENVIRONMENT=sandbox.'
            : '';
        throw new BadRequestException(
          `Payment provider rejected the request: ${detail}${permissionHint}${checkoutNotEnabledHint}`,
        );
      }
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Checkout failed: ${message}`, err);
      throw new BadRequestException(
        `Checkout failed: ${message}. Check server logs and Paddle sandbox key, currency, and account settings.`,
      );
    }
  }

  /** bookingId from transaction customData (set at checkout). */
  private parseBookingIdFromTxCustomData(customData: unknown): number | null {
    if (!customData || typeof customData !== 'object') return null;
    const raw = (customData as Record<string, unknown>)['bookingId'];
    if (typeof raw === 'string') {
      const n = parseInt(raw, 10);
      return Number.isNaN(n) ? null : n;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    return null;
  }

  /**
   * Mark local payment PAID from Paddle (webhook or status sync).
   * If the booking is already COMPLETED, also sets employeePaidAt (payout signal).
   */
  private async markPaymentPaidFromPaddle(
    bookingId: number,
    paddleTransactionId: string,
  ): Promise<boolean> {
    const payment = await this.prisma.payment.findUnique({
      where: { bookingId },
      include: { booking: { select: { status: true } } },
    });
    if (!payment) {
      this.logger.warn(
        `markPaymentPaidFromPaddle: no payment row for booking #${bookingId}`,
      );
      return false;
    }
    if (payment.status === 'PAID') {
      this.logger.log(`Payment already PAID for booking #${bookingId}`);
      return false;
    }
    const now = new Date();
    const jobFinished = payment.booking.status === 'COMPLETED';
    await this.prisma.payment.update({
      where: { bookingId },
      data: {
        status: 'PAID',
        paidAt: now,
        paddleTransactionId,
        ...(jobFinished ? { employeePaidAt: now } : {}),
      },
    });
    this.logger.log(
      `Payment marked PAID for booking #${bookingId} (Paddle txn ${paddleTransactionId})`,
    );
    return true;
  }

  /** If we have a Paddle transaction id but DB still UNPAID, pull status from Paddle (covers missed webhooks). */
  private async syncPaymentFromPaddleIfUnpaid(bookingId: number): Promise<void> {
    const payment = await this.prisma.payment.findUnique({
      where: { bookingId },
    });
    if (!payment || payment.status === 'PAID' || !payment.paddleTransactionId) {
      return;
    }
    try {
      const tx = await this.paddle.transactions.get(payment.paddleTransactionId);
      if (tx.status === 'paid' || tx.status === 'completed') {
        await this.markPaymentPaidFromPaddle(bookingId, tx.id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Paddle transactions.get(${payment.paddleTransactionId}) failed for booking ${bookingId}: ${msg}`,
      );
    }
  }

  // ── 2. Paddle Webhook Handler ────────────────────────────────────────
  async handleWebhook(rawBody: string, signature: string) {
    const webhookSecret = this.config.get<string>('PADDLE_WEBHOOK_SECRET');

    try {
      const eventData = await this.paddle.webhooks.unmarshal(
        rawBody,
        webhookSecret ?? '',
        signature,
      );

      this.logger.log(`Paddle webhook received: ${eventData.eventType}`);

      const marksPaid =
        eventData.eventType === EventName.TransactionCompleted ||
        eventData.eventType === EventName.TransactionPaid;

      if (marksPaid) {
        const txData = eventData.data as { id: string; customData?: unknown };
        const bookingId = this.parseBookingIdFromTxCustomData(txData.customData);
        if (bookingId !== null) {
          await this.markPaymentPaidFromPaddle(bookingId, txData.id);
        } else {
          this.logger.warn(
            `Webhook ${eventData.eventType} missing customData.bookingId; cannot update local payment`,
          );
        }
      }

      return { received: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Webhook error: ${message}`);
      throw new BadRequestException(`Webhook failed: ${message}`);
    }
  }

  // ── 3. Get payment status for a booking ─────────────────────────────
  async getPaymentByBooking(bookingId: number, customerId: number) {
    const payment = await this.prisma.payment.findUnique({
      where: { bookingId },
      include: { booking: { include: { service: true } } },
    });

    if (!payment) throw new NotFoundException('Payment not found');

    if (payment.booking.customerId !== customerId)
      throw new ForbiddenException('Access denied');

    await this.syncPaymentFromPaddleIfUnpaid(bookingId);

    return this.prisma.payment.findUniqueOrThrow({
      where: { bookingId },
      include: { booking: { include: { service: true } } },
    });
  }

  // ── 4. Get all payments for customer ────────────────────────────────
  async getMyPayments(customerId: number) {
    return this.prisma.payment.findMany({
      where: { booking: { customerId } },
      include: {
        booking: {
          include: {
            service: true,
            employee: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { id: 'desc' },
    });
  }
}
