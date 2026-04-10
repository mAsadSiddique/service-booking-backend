import { HttpException, Injectable } from '@nestjs/common';
import { ExceptionService } from './exceptions.service';
import { RESPONSE_MESSAGES } from '../utils/enums';
import {
  PrismaClientInitializationError,
  PrismaClientKnownRequestError,
  PrismaClientValidationError,
} from '@prisma/client/runtime/library';

@Injectable()
export class SharedService {
  constructor(private readonly exceptionService: ExceptionService) {}

  /**
   * @description send response to client
   * @param message
   * @param data
   * @author Asad Siddique
   */
  sendResponse(message: string, data: unknown = {}) {
    return { message, data, status: 200 };
  }

  /**
   * @description send error to client
   * @param error
   * @param funName
   * @author Asad Siddique
   */
  sendError(error: unknown, funName: string) {
    void funName;
    const appError = error as { response?: unknown; code?: string };

    if (error instanceof HttpException) {
      throw error;
    }

    // If it's already a Nest HTTP exception, don't mask it
    if (appError?.response) {
      throw error;
    }

    // Prisma: DB connection / init errors
    if (error instanceof PrismaClientInitializationError) {
      this.exceptionService.sendInternalServerErrorException(
        RESPONSE_MESSAGES.DATABASE_CONNECTION_FAILED,
      );
    }

    // Prisma: query/schema errors (missing table, constraint, etc.)
    if (error instanceof PrismaClientKnownRequestError) {
      // Common useful codes:
      // P2002 = Unique constraint failed
      // P2021 = Table does not exist
      // P2022 = Column does not exist
      if (error.code === 'P2021' || error.code === 'P2022') {
        this.exceptionService.sendInternalServerErrorException(
          RESPONSE_MESSAGES.DATABASE_SCHEMA_NOT_INITIALIZED,
        );
      }

      if (error.code === 'P2002') {
        this.exceptionService.sendConflictException(
          RESPONSE_MESSAGES.DATABASE_OPERATION_FAILED,
        );
      }

      this.exceptionService.sendBadRequestException(
        `${RESPONSE_MESSAGES.DATABASE_OPERATION_FAILED} (code: ${error.code})`,
      );
    }

    // Prisma: validation error (bad query shape)
    if (error instanceof PrismaClientValidationError) {
      this.exceptionService.sendBadRequestException(
        RESPONSE_MESSAGES.DATABASE_OPERATION_FAILED,
      );
    }

    // Fallback: unknown error
    this.exceptionService.sendInternalServerErrorException(
      RESPONSE_MESSAGES.SERVER_TEMPORY_DOWN,
    );
  }
}