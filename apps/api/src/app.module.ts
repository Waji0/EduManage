import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { validateEnv } from './common/config/env.validation.js';
import { PdfModule } from './common/pdf/pdf.module.js';
import { StorageModule } from './common/storage/storage.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CertificatesModule } from './modules/certificates/certificates.module.js';
import { ExamsModule } from './modules/exams/exams.module.js';
import { FeesModule } from './modules/fees/fees.module.js';
import { GuardianshipsModule } from './modules/guardianships/guardianships.module.js';
import { HomeworkModule } from './modules/homework/homework.module.js';
import { LeavesModule } from './modules/leaves/leaves.module.js';
import { MessagingModule } from './modules/messaging/messaging.module.js';
import { NoticesModule } from './modules/notices/notices.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { ProfileCorrectionsModule } from './modules/profile-corrections/profile-corrections.module.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { PtmModule } from './modules/ptm/ptm.module.js';
import { PublicAdmissionsModule } from './modules/public-admissions/public-admissions.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SchoolSetupModule } from './modules/school-setup/school-setup.module.js';
import { SisModule } from './modules/sis/sis.module.js';
import { TimetableModule } from './modules/timetable/timetable.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'short', ttl: 10_000, limit: 30 },
        { name: 'long', ttl: 60_000, limit: 200 },
      ],
    }),
    PrismaModule,
    RedisModule,
    StorageModule,
    PdfModule,
    AuditModule,
    AuthModule,
    GuardianshipsModule,
    SchoolSetupModule,
    SisModule,
    NotificationsModule,
    AttendanceModule,
    TimetableModule,
    HomeworkModule,
    ExamsModule,
    FeesModule,
    NoticesModule,
    ReportsModule,
    PromotionsModule,
    CertificatesModule,
    LeavesModule,
    ProfileCorrectionsModule,
    MessagingModule,
    PtmModule,
    PublicAdmissionsModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
