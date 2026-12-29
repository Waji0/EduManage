import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';

describe('validateEnv (Phase 8 Fail-Fast Startup Validation)', () => {
  it('accepts valid development environment variables', () => {
    const result = validateEnv({
      NODE_ENV: 'development',
      PORT: '4000',
      DATABASE_URL: 'postgresql://edumanage:dev@localhost:5432/edumanage',
    });

    expect(result.PORT).toBe(4000);
    expect(result.NODE_ENV).toBe('development');
  });

  it('rejects missing or short JWT secrets in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://edumanage:prod@db:5432/edumanage',
        JWT_ACCESS_SECRET: 'only-twenty-chars-01',
        JWT_REFRESH_SECRET: 'only-twenty-chars-02',
      }),
    ).toThrow(/Production security configuration error/);
  });

  it('rejects identical access and refresh secrets in production', () => {
    const sameSecret = 'a'.repeat(40);
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://edumanage:prod@db:5432/edumanage',
        JWT_ACCESS_SECRET: sameSecret,
        JWT_REFRESH_SECRET: sameSecret,
      }),
    ).toThrow(/must not be identical/);
  });
});
