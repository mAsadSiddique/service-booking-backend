import { IsInt, IsNotEmpty, IsString, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateBookingDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  serviceId: number;

  @ApiProperty({ example: '2026-05-20T00:00:00.000Z' })
  @IsDateString()
  date: string;

  @ApiProperty({ example: '10:30 AM' })
  @IsString()
  @IsNotEmpty()
  time: string;

  @ApiProperty({ example: 'Street 10, House 21, Lahore' })
  @IsString()
  @IsNotEmpty()
  address: string;
}
