import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { SharedService } from '../shared/shared.service';
import { ExceptionService } from '../shared/exceptions.service';
import { RESPONSE_MESSAGES } from '../utils/enums';

const reviewerSelect = { id: true, name: true, email: true, role: true };
const revieweeSelect = { id: true, name: true, email: true, role: true };

@Injectable()
export class ReviewsService {
  constructor(
    private prisma: PrismaService,
    private sharedService: SharedService,
    private exceptionService: ExceptionService,
  ) {}

  async create(bookingId: number, reviewerId: number, dto: CreateReviewDto) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        include: { service: { select: { id: true, name: true } } },
      });
      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }
      if (booking.status !== 'COMPLETED') {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.REVIEW_BOOKING_NOT_COMPLETED,
        );
      }
      if (booking.employeeId === null) {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.REVIEW_NO_EMPLOYEE,
        );
      }

      const isCustomer = booking.customerId === reviewerId;
      const isEmployee = booking.employeeId === reviewerId;
      if (!isCustomer && !isEmployee) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.REVIEW_NOT_ALLOWED,
        );
      }

      const revieweeId = isCustomer ? booking.employeeId! : booking.customerId;

      try {
        const review = await this.prisma.review.create({
          data: {
            bookingId,
            reviewerId,
            revieweeId,
            rating: dto.rating,
            comment: dto.comment ?? null,
          },
          include: {
            reviewer: { select: reviewerSelect },
            reviewee: { select: revieweeSelect },
            booking: {
              select: {
                id: true,
                status: true,
                service: { select: { id: true, name: true } },
              },
            },
          },
        });
        return this.sharedService.sendResponse(
          RESPONSE_MESSAGES.REVIEW_CREATED_SUCCESSFULLY,
          review,
        );
      } catch (e: unknown) {
        const err = e as { code?: string };
        if (err?.code === 'P2002') {
          this.exceptionService.sendBadRequestException(
            RESPONSE_MESSAGES.REVIEW_ALREADY_SUBMITTED,
          );
        }
        throw e;
      }
    } catch (error) {
      this.sharedService.sendError(error, this.create.name);
    }
  }

  async findForBooking(bookingId: number, userId: number) {
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
      });
      if (!booking) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.BOOKING_NOT_FOUND,
        );
      }
      const allowed =
        booking.customerId === userId ||
        (booking.employeeId !== null && booking.employeeId === userId);
      if (!allowed) {
        this.exceptionService.sendForbiddenException(
          RESPONSE_MESSAGES.REVIEW_NOT_ALLOWED,
        );
      }

      const reviews = await this.prisma.review.findMany({
        where: { bookingId },
        include: {
          reviewer: { select: reviewerSelect },
          reviewee: { select: revieweeSelect },
        },
        orderBy: { createdAt: 'asc' },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.REVIEWS_FETCHED_SUCCESSFULLY,
        reviews,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findForBooking.name);
    }
  }

  async findMyReceived(userId: number) {
    try {
      const reviews = await this.prisma.review.findMany({
        where: { revieweeId: userId },
        include: {
          reviewer: { select: reviewerSelect },
          booking: {
            select: {
              id: true,
              status: true,
              service: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.REVIEWS_FETCHED_SUCCESSFULLY,
        reviews,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findMyReceived.name);
    }
  }

  async findMyGiven(userId: number) {
    try {
      const reviews = await this.prisma.review.findMany({
        where: { reviewerId: userId },
        include: {
          reviewee: { select: revieweeSelect },
          booking: {
            select: {
              id: true,
              status: true,
              service: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.REVIEWS_FETCHED_SUCCESSFULLY,
        reviews,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findMyGiven.name);
    }
  }
}
