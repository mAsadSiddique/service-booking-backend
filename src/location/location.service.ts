import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateLocationDto } from './dto/update-location.dto';
import { SharedService } from '../shared/shared.service';
import { ExceptionService } from '../shared/exceptions.service';
import { RESPONSE_MESSAGES } from '../utils/enums';

@Injectable()
export class LocationService {
  constructor(
    private prisma: PrismaService,
    private sharedService: SharedService,
    private exceptionService: ExceptionService,
  ) {}

  async updateLocation(employeeId: number, dto: UpdateLocationDto) {
    try {
      const location = await this.prisma.employeeLocation.upsert({
        where: { employeeId },
        update: { latitude: dto.latitude, longitude: dto.longitude },
        create: {
          employeeId,
          latitude: dto.latitude,
          longitude: dto.longitude,
        },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.LOCATION_UPDATED_SUCCESSFULLY,
        location,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.updateLocation.name);
    }
  }

  async getEmployeeLocation(employeeId: number) {
    try {
      const location = await this.prisma.employeeLocation.findUnique({
        where: { employeeId },
        include: { employee: { select: { id: true, name: true } } },
      });
      if (!location) {
        this.exceptionService.sendNotFoundException(
          RESPONSE_MESSAGES.LOCATION_NOT_FOUND,
        );
      }
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.LOCATION_FETCHED_SUCCESSFULLY,
        location,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.getEmployeeLocation.name);
    }
  }
}
