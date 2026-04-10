import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import { SharedService } from '../shared/shared.service';
import { ExceptionService } from '../shared/exceptions.service';
import { RESPONSE_MESSAGES } from '../utils/enums';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private sharedService: SharedService,
    private exceptionService: ExceptionService,
  ) {}

  async login(dto: LoginDto) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });
      if (!user) {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.INVALID_EMAIL_OR_PASSWORD,
        );
      }

      const isMatch = await bcrypt.compare(dto.password, user.password);
      if (!isMatch) {
        this.exceptionService.sendBadRequestException(
          RESPONSE_MESSAGES.INVALID_EMAIL_OR_PASSWORD,
        );
      }

      const token = this.jwtService.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
      });

      return this.sharedService.sendResponse(RESPONSE_MESSAGES.LOGIN_SUCCESSFUL, {
        jwt: token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      });
    } catch (error) {
      this.sharedService.sendError(error, this.login.name);
    }
  }

  async seed() {
    try {
      const existing = await this.prisma.user.findUnique({
        where: { email: 'customer1@demo.com' },
      });
      if (existing) {
        return this.sharedService.sendResponse(
          RESPONSE_MESSAGES.SEED_DATA_ALREADY_EXISTS,
        );
      }

      const hash = await bcrypt.hash('password123', 10);

      await this.prisma.user.createMany({
        data: [
          { name: 'Ali Hassan', email: 'customer1@demo.com', password: hash, role: 'CUSTOMER' },
          { name: 'Sara Khan', email: 'customer2@demo.com', password: hash, role: 'CUSTOMER' },
          { name: 'Usman Malik', email: 'employee1@demo.com', password: hash, role: 'EMPLOYEE' },
          { name: 'Bilal Ahmed', email: 'employee2@demo.com', password: hash, role: 'EMPLOYEE' },
        ],
      });

      const employees = await this.prisma.user.findMany({
        where: { role: 'EMPLOYEE' },
      });
      for (const emp of employees) {
        await this.prisma.employeeLocation.upsert({
          where: { employeeId: emp.id },
          update: {},
          create: {
            employeeId: emp.id,
            latitude: 31.5204 + Math.random() * 0.01,
            longitude: 74.3587 + Math.random() * 0.01,
          },
        });
      }

      await this.prisma.service.createMany({
        data: [
          { name: 'Cleaning', description: 'Professional home and office cleaning', price: 25, duration: '2 hours', icon: '🧹' },
          { name: 'Plumbing', description: 'Fix leaks, pipes and plumbing issues', price: 50, duration: '1.5 hours', icon: '🔧' },
          { name: 'Electrical', description: 'Wiring, installations and repairs', price: 60, duration: '2 hours', icon: '⚡' },
          { name: 'Painting', description: 'Interior and exterior painting', price: 80, duration: '4 hours', icon: '🎨' },
          { name: 'AC Repair', description: 'AC servicing, repair and installation', price: 70, duration: '2.5 hours', icon: '❄️' },
          { name: 'Gardening', description: 'Lawn care, trimming and maintenance', price: 35, duration: '3 hours', icon: '🌿' },
        ],
      });

      return this.sharedService.sendResponse(
        RESPONSE_MESSAGES.SEED_COMPLETED_SUCCESSFULLY,
        {
          credentials: {
            customers: ['customer1@demo.com', 'customer2@demo.com'],
            employees: ['employee1@demo.com', 'employee2@demo.com'],
            password: 'password123',
          },
        },
      );
    } catch (error) {
      this.sharedService.sendError(error, this.seed.name);
    }
  }
}
