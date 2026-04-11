import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';

@ApiTags('Reviews')
@ApiBearerAuth()
@Controller('reviews')
export class ReviewsController {
  constructor(private reviewsService: ReviewsService) {}

  @Roles('CUSTOMER', 'EMPLOYEE')
  @ApiOperation({
    summary:
      'Submit a review for the other party on a completed job (customer ↔ employee)',
  })
  @Post('booking/:bookingId')
  create(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('id') userId: number,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewsService.create(bookingId, userId, dto);
  }

  @Roles('CUSTOMER', 'EMPLOYEE')
  @ApiOperation({ summary: 'List reviews for a booking (participants only)' })
  @Get('booking/:bookingId')
  findForBooking(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.reviewsService.findForBooking(bookingId, userId);
  }

  @Roles('CUSTOMER', 'EMPLOYEE')
  @ApiOperation({ summary: 'Reviews other people wrote about me' })
  @Get('me/received')
  myReceived(@CurrentUser('id') userId: number) {
    return this.reviewsService.findMyReceived(userId);
  }

  @Roles('CUSTOMER', 'EMPLOYEE')
  @ApiOperation({ summary: 'Reviews I wrote about others' })
  @Get('me/given')
  myGiven(@CurrentUser('id') userId: number) {
    return this.reviewsService.findMyGiven(userId);
  }
}
