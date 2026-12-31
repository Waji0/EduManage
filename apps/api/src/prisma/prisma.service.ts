import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const TENANT_MODELS = new Set([
  'User',
  'RefreshSession',
  'Student',
  'Guardianship',
  'AuditLog',
  'AcademicYear',
  'SchoolCalendarEvent',
  'ClassSection',
  'Subject',
  'StaffProfile',
  'TeacherAssignment',
  'AdmissionApplication',
  'StudentEnrollment',
  'StudentDocument',
  'AttendanceSession',
  'AttendanceRecord',
  'NotificationDeliveryLog',
  'TimetableSlot',
  'HomeworkEntry',
  'GradingScheme',
  'ExamTerm',
  'ExamSubjectPaper',
  'StudentMark',
  'FeeHead',
  'FeeStructure',
  'FeeStructureItem',
  'StudentConcession',
  'FeeInvoice',
  'FeePayment',
  'FeePaymentAllocation',
  'FinancialLedgerEntry',
  'Notice',
  'NoticeAcknowledgement',
  'StudentCertificate',
  'StudentLeaveRequest',
  'ProfileCorrectionRequest',
  'MessageThread',
  'ThreadMessage',
  'PtmEvent',
  'PtmSlot',
  'TimetableSubstitution',
]);

const READ_AND_MUTATE_WHERE_OPS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'updateMany',
  'deleteMany',
]);

function applyTenantScope(
  operation: string,
  args: Record<string, unknown>,
  schoolId: string,
): Record<string, unknown> {
  if (READ_AND_MUTATE_WHERE_OPS.has(operation)) {
    const existingWhere =
      args['where'] && typeof args['where'] === 'object'
        ? (args['where'] as Record<string, unknown>)
        : {};
    return {
      ...args,
      where: {
        ...existingWhere,
        schoolId,
      },
    };
  }

  if (operation === 'create') {
    const existingData =
      args['data'] && typeof args['data'] === 'object'
        ? (args['data'] as Record<string, unknown>)
        : {};
    return {
      ...args,
      data: {
        ...existingData,
        schoolId,
      },
    };
  }

  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const data = args['data'];
    if (Array.isArray(data)) {
      return {
        ...args,
        data: data.map((row: Record<string, unknown>) => ({
          ...row,
          schoolId,
        })),
      };
    }
    if (data && typeof data === 'object') {
      return {
        ...args,
        data: {
          ...(data as Record<string, unknown>),
          schoolId,
        },
      };
    }
  }

  return args;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not defined');
    }
    const adapter = new PrismaPg({ connectionString });
    super({ adapter });
  }

  /**
   * Returns a tenant-scoped Prisma client extension that automatically injects
   * `schoolId` into queries and writes on all tenant-owned models.
   */
  forSchool(schoolId: string) {
    return this.$extends({
      query: {
        $allModels: {
          $allOperations({ model, operation, args, query }) {
            if (model && TENANT_MODELS.has(model)) {
              const scopedArgs = applyTenantScope(
                operation,
                (args ?? {}) as Record<string, unknown>,
                schoolId,
              );
              return query(scopedArgs);
            }
            return query(args);
          },
        },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
