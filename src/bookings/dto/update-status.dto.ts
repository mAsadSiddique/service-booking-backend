import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** Employees may only start work (in progress). The customer ends the job after paying. */
export enum UpdateableStatus {
  IN_PROGRESS = 'IN_PROGRESS',
}

export class UpdateStatusDto {
  @ApiProperty({ enum: UpdateableStatus, example: UpdateableStatus.IN_PROGRESS })
  @IsEnum(UpdateableStatus)
  status: UpdateableStatus;
}
