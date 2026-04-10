import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { Public } from '../decorators/public.decorator';

@ApiTags('Services')
@Controller('services')
export class ServicesController {
  constructor(private servicesService: ServicesService) {}

  @Public()
  @ApiOperation({ summary: 'Get all available services' })
  @Get()
  findAll() {
    return this.servicesService.findAll();
  }
}
