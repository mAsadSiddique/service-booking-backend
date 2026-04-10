import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SharedService } from '../shared/shared.service';
import { RESPONSE_MESSAGES } from '../utils/enums';

@Injectable()
export class ServicesService {
  constructor(
    private prisma: PrismaService,
    private sharedService: SharedService,
  ) {}

  async findAll() {
    try {
      const services = await this.prisma.service.findMany({
        orderBy: { id: 'asc' },
      });
      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.SERVICES_FETCHED_SUCCESSFULLY,
        services,
      );
    } catch (error) {
      this.sharedService.sendError(error, this.findAll.name);
    }
  }
}
