import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function createMockHost(requestId = 'req-test-123') {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const req = {
    requestId,
    method: 'POST',
    originalUrl: '/api/auth/staff/login',
    url: '/api/auth/staff/login',
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('AllExceptionsFilter (Phase 8 Security Hardening)', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('returns structured error JSON with requestId for HttpException', () => {
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createMockHost('req-abc-999');

    filter.catch(new BadRequestException('Invalid phone format'), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: 'Invalid phone format',
        requestId: 'req-abc-999',
      }),
    );
  });

  it('sanitizes unexpected 500 errors in production so stack/DB details never leak', () => {
    process.env.NODE_ENV = 'production';
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createMockHost('req-prod-500');

    filter.catch(
      new Error('SELECT * FROM secret_table failed: password mismatch'),
      host,
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'Internal server error',
        requestId: 'req-prod-500',
      }),
    );
  });
});
