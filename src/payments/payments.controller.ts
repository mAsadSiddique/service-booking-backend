import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Param,
  ParseIntPipe,
  Req,
  Headers,
  HttpCode,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { PaymentsService } from './payments.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { Public } from '../decorators/public.decorator';

@Controller('payments')
export class PaymentsController {
  constructor(private paymentsService: PaymentsService) {}

  @Roles('CUSTOMER')
  @Post(':bookingId/checkout')
  createCheckout(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('id') customerId: number,
  ) {
    return this.paymentsService.createCheckoutSession(bookingId, customerId);
  }

  @Public()
  @Post('webhook')
  @HttpCode(200)
  handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('paddle-signature') paddleSignature: string | undefined,
  ) {
    const raw = req.rawBody;
    if (!raw) {
      throw new BadRequestException(
        'Missing raw body (ensure NestFactory.create({ rawBody: true }))',
      );
    }
    const sig =
      paddleSignature ??
      (typeof req.headers['paddle-signature'] === 'string'
        ? req.headers['paddle-signature']
        : undefined) ??
      '';
    return this.paymentsService.handleWebhook(raw.toString('utf8'), sig);
  }

  @Roles('CUSTOMER')
  @Get('my')
  getMyPayments(@CurrentUser('id') customerId: number) {
    return this.paymentsService.getMyPayments(customerId);
  }

  @Roles('CUSTOMER')
  @Get(':bookingId/status')
  getStatus(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('id') customerId: number,
  ) {
    return this.paymentsService.getPaymentByBooking(bookingId, customerId);
  }
}
