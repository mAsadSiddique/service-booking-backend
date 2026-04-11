import {
  Controller, Get, Post, Patch,
  Body, Param, ParseIntPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private bookingsService: BookingsService) {}

  @Roles('CUSTOMER')
  @ApiOperation({ summary: 'Create a booking (customer only)' })
  @Post()
  create(
    @CurrentUser('id') userId: number,
    @Body() dto: CreateBookingDto,
  ) {
    return this.bookingsService.create(userId, dto);
  }

  @Roles('EMPLOYEE')
  @ApiOperation({ summary: 'Claim an open job (employee only)' })
  @Post(':id/claim')
  claimJob(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') employeeId: number,
  ) {
    return this.bookingsService.claimJob(id, employeeId);
  }

  @ApiOperation({ summary: 'Get current user bookings' })
  @Get('my')
  findMy(
    @CurrentUser('id')   userId: number,
    @CurrentUser('role') role:   string,
  ) {
    return this.bookingsService.findMyBookings(userId, role);
  }

  @ApiOperation({ summary: 'Get booking by id (owner only)' })
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id')   userId: number,
    @CurrentUser('role') role:   string,
  ) {
    return this.bookingsService.findOne(id, userId, role);
  }

  @Roles('CUSTOMER')
  @ApiOperation({
    summary:
      'Mark booking completed (customer only, from in progress while still unpaid; pay via checkout after)',
  })
  @Patch(':id/complete')
  completeBooking(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') customerId: number,
  ) {
    return this.bookingsService.completeBookingByCustomer(id, customerId);
  }

  @Roles('EMPLOYEE')
  @ApiOperation({ summary: 'Start the job — set in progress (employee only)' })
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id:         number,
    @CurrentUser('id')         employeeId: number,
    @Body()                    dto:        UpdateStatusDto,
  ) {
    return this.bookingsService.updateStatus(id, employeeId, dto);
  }
}
