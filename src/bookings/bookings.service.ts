import {
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { SharedService } from '../shared/shared.service';
import { ExceptionService } from '../shared/exceptions.service';
import { RESPONSE_MESSAGES } from '../utils/enums';

@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService,
    private sharedService: SharedService,
    private exceptionService: ExceptionService,
  ) {}

  async create(customerId: number, dto: CreateBookingDto) {
    try {
      const service = await this.prisma.service.findUnique({
        where: { id: dto.serviceId },
      });
      if (!service) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.SERVICE_NOT_FOUND,
        );
      }

      const booking = await this.prisma.booking.create({
        data: {
          customerId,
          employeeId: null,
          serviceId: dto.serviceId,
          date: new Date(dto.date),
          time: dto.time,
          address: dto.address,
          status: 'CONFIRMED',
        },
        include: {
          service: true,
          employee: { select: { id: true, name: true, email: true } },
          customer: { select: { id: true, name: true, email: true } },
        },
      });

      await this.prisma.payment.create({
        data: {
          bookingId: booking.id,
          amount: service.price,
          status: 'UNPAID',
        },
      });

      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKING_CREATED_SUCCESSFULLY,
        booking,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.create.name);
    }
  }

  async findMyBookings(userId: number, role: string) {
    try {
      if (role === 'CUSTOMER') {
        const bookings = await this.prisma.booking.findMany({
          where: { customerId: userId },
          include: {
            service: true,
            employee: { select: { id: true, name: true, email: true } },
            payment: true,
          },
          orderBy: { createdAt: 'desc' },
        });
        return this.sharedService.sendResponse(
          RESPONSE_MESSAGES.BOOKINGS_FETCHED_SUCCESSFULLY,
          bookings,
        );
      }

      const bookings = await this.prisma.booking.findMany({
        include: {
          service: true,
          customer: { select: { id: true, name: true, email: true } },
          employee: { select: { id: true, name: true, email: true } },
          payment: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKINGS_FETCHED_SUCCESSFULLY,
        bookings,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findMyBookings.name);
    }
  }

  async findOne(id: number, userId: number, role: string) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id },
        include: {
          service: true,
          employee: { select: { id: true, name: true, email: true } },
          customer: { select: { id: true, name: true, email: true } },
          payment: true,
        },
      });

      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }

      const canAccess =
        (role === 'CUSTOMER' && booking.customerId === userId) ||
        role === 'EMPLOYEE';
      if (!canAccess) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.ACCESS_DENIED,
        );
      }

      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKING_FETCHED_SUCCESSFULLY,
        booking,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findOne.name);
    }
  }

  async claimJob(id: number, employeeId: number) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id },
        include: {
          service: true,
          customer: { select: { id: true, name: true, email: true } },
          payment: true,
        },
      });
      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }
      if (booking.employeeId === employeeId) {
        const withEmployee = await this.prisma.booking.findUnique({
          where: { id },
          include: {
            service: true,
            customer: { select: { id: true, name: true, email: true } },
            employee: { select: { id: true, name: true, email: true } },
            payment: true,
          },
        });
        return this.sharedService.sendResponse(
          RESPONSE_MESSAGES.BOOKING_CLAIMED_SUCCESSFULLY,
          withEmployee,
        );
      }
      if (booking.employeeId !== null) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.JOB_ALREADY_CLAIMED,
        );
      }

      const claimed = await this.prisma.booking.updateMany({
        where: { id, employeeId: null },
        data: { employeeId },
      });
      if (claimed.count === 0) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.JOB_ALREADY_CLAIMED,
        );
      }

      const updated = await this.prisma.booking.findUnique({
        where: { id },
        include: {
          service: true,
          customer: { select: { id: true, name: true, email: true } },
          employee: { select: { id: true, name: true, email: true } },
          payment: true,
        },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKING_CLAIMED_SUCCESSFULLY,
        updated,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.claimJob.name);
    }
  }

  async updateStatus(id: number, employeeId: number, dto: UpdateStatusDto) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id },
        include: { payment: true },
      });
      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }

      if (booking.status === 'COMPLETED') {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.JOB_CANNOT_REOPEN_IN_PROGRESS,
        );
      }
      if (booking.employeeId === null) {
        const assigned = await this.prisma.booking.updateMany({
          where: { id, employeeId: null },
          data: { employeeId, status: 'IN_PROGRESS' },
        });
        if (assigned.count === 0) {
          this.exceptionService.sendForbiddenException(
            RESPONSE_MESSAGES.JOB_ALREADY_CLAIMED,
          );
        }
      } else if (booking.employeeId !== employeeId) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.JOB_NOT_ASSIGNED,
        );
      } else {
        await this.prisma.booking.update({
          where: { id },
          data: { status: 'IN_PROGRESS' },
        });
      }

      const updated = await this.prisma.booking.findUnique({
        where: { id },
        include: {
          service: true,
          customer: { select: { id: true, name: true, email: true } },
          employee: { select: { id: true, name: true, email: true } },
          payment: true,
        },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKING_STATUS_UPDATED_SUCCESSFULLY,
        updated,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.updateStatus.name);
    }
  }

  async completeBookingByCustomer(id: number, customerId: number) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id },
        include: { payment: true },
      });
      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }
      if (booking.customerId !== customerId) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.ACCESS_DENIED,
        );
      }
      if (booking.status === 'COMPLETED') {
        const existing = await this.prisma.booking.findUnique({
          where: { id },
          include: {
            service: true,
            customer: { select: { id: true, name: true, email: true } },
            employee: { select: { id: true, name: true, email: true } },
            payment: true,
          },
        });
        return this.sharedService.sendResponse(
          RESPONSE_MESSAGES.BOOKING_STATUS_UPDATED_SUCCESSFULLY,
          existing,
        );
      }
      if (booking.status !== 'IN_PROGRESS') {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.JOB_MUST_BE_IN_PROGRESS_BEFORE_COMPLETE,
        );
      }

      const updated = await this.prisma.booking.update({
        where: { id },
        data: { status: 'COMPLETED' },
        include: {
          service: true,
          customer: { select: { id: true, name: true, email: true } },
          employee: { select: { id: true, name: true, email: true } },
          payment: true,
        },
      });

      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.BOOKING_STATUS_UPDATED_SUCCESSFULLY,
        updated,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.completeBookingByCustomer.name);
    }
  }
}
