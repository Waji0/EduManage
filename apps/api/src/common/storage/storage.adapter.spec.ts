import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { LocalPrivateStorageAdapter } from './storage.adapter.js';

describe('LocalPrivateStorageAdapter (HMAC Signed URLs)', () => {
  const configMock = {
    get: vi.fn((key: string) => {
      if (key === 'JWT_SECRET') return 'unit_test_signing_secret_32_chars';
      if (key === 'PORT') return '4000';
      return undefined;
    }),
  } as unknown as ConfigService;

  const adapter = new LocalPrivateStorageAdapter(configMock);

  it('creates a valid signed URL and rejects tampered or expired tokens', () => {
    const url = new URL(adapter.createSignedDownloadUrl('doc-123', 300));
    const exp = url.searchParams.get('exp') ?? '';
    const sig = url.searchParams.get('sig') ?? '';

    expect(adapter.verifySignedDownload('doc-123', exp, sig)).toBe(true);
    expect(adapter.verifySignedDownload('doc-999', exp, sig)).toBe(false);
    expect(adapter.verifySignedDownload('doc-123', exp, 'deadbeef')).toBe(false);
    expect(adapter.verifySignedDownload('doc-123', '1000', sig)).toBe(false);
  });
});
