import { Controller, Get, Patch, Param, Body, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LocationService } from './location.service';
import { UpdateLocationDto } from './dto/update-location.dto';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';

@ApiTags('Location')
@ApiBearerAuth()
@Controller('location')
export class LocationController {
  constructor(private locationService: LocationService) {}

  @Roles('EMPLOYEE')
  @ApiOperation({ summary: 'Update employee location (employee only)' })
  @Patch('update')
  update(
    @CurrentUser('id') employeeId: number,
    @Body()            dto:        UpdateLocationDto,
  ) {
    return this.locationService.updateLocation(employeeId, dto);
  }

  @Roles('EMPLOYEE')
  @ApiOperation({ summary: 'Get own stored location (employee only)' })
  @Get('me')
  getMyLocation(@CurrentUser('id') employeeId: number) {
    return this.locationService.getEmployeeLocation(employeeId);
  }

  @Roles('CUSTOMER')
  @ApiOperation({ summary: 'Get employee location (customer only)' })
  @Get(':employeeId')
  getLocation(@Param('employeeId', ParseIntPipe) employeeId: number) {
    return this.locationService.getEmployeeLocation(employeeId);
  }
}
