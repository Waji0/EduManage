import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { RequestWithId } from '../middleware/request-id.middleware.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithId>();

    const isHttp = exception instanceof HttpException;
    const statusCode = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const isProduction = process.env.NODE_ENV === 'production';
    const requestId = req.requestId ?? 'unknown';

    let message: string | string[] = 'Internal server error';
    let extra: Record<string, unknown> = {};

    if (isHttp) {
      const response = exception.getResponse();
      if (typeof response === 'string') {
        message = response;
      } else if (typeof response === 'object' && response !== null) {
        const respObj = response as Record<string, unknown>;
        if (
          typeof respObj['message'] === 'string' ||
          Array.isArray(respObj['message'])
        ) {
          message = respObj['message'] as string | string[];
        } else {
          message = exception.message;
        }
        extra = Object.fromEntries(
          Object.entries(respObj).filter(
            ([k]) => k !== 'statusCode' && k !== 'message' && k !== 'error',
          ),
        );
      }
    } else if (!isProduction && exception instanceof Error) {
      message = exception.message;
    }

    const logEntry = JSON.stringify({
      level: statusCode >= 500 ? 'error' : 'warn',
      requestId,
      method: req.method,
      path: req.originalUrl ?? req.url,
      statusCode,
      message: isHttp
        ? message
        : exception instanceof Error
          ? exception.message
          : 'Unhandled exception',
    });

    if (statusCode >= 500) {
      this.logger.error(
        logEntry,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(logEntry);
    }

    res.status(statusCode).json({
      statusCode,
      message: statusCode >= 500 && isProduction ? 'Internal server error' : message,
      ...extra,
      requestId,
      timestamp: new Date().toISOString(),
    });
  }
}
