import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');

export interface StorageAdapter {
  putObject(params: {
    schoolId: string;
    originalName: string;
    buffer: Buffer;
  }): Promise<string>;
  readObject(storageKey: string): Promise<Buffer>;
  deleteObject(storageKey: string): Promise<void>;
  createSignedDownloadUrl(
    documentId: string,
    expiresInSeconds?: number,
    routePattern?: string,
  ): string;
  verifySignedDownload(documentId: string, exp: string, sig: string): boolean;
}

/**
 * Private local filesystem storage adapter with HMAC-SHA256 expiring download URLs.
 * Files live outside any static public folder (`.private-storage/`).
 * Swap via STORAGE_ADAPTER DI token for Cloudflare R2 / AWS S3 in production.
 */
@Injectable()
export class LocalPrivateStorageAdapter implements StorageAdapter {
  private readonly baseDir: string;
  private readonly signingSecret: string;
  private readonly apiPublicOrigin: string;

  constructor(configService: ConfigService) {
    this.baseDir = path.resolve(process.cwd(), '.private-storage');
    this.signingSecret =
      configService.get<string>('JWT_SECRET') ??
      'edumanage_dev_jwt_secret_change_in_production_32chars_min';
    const port = configService.get<string>('PORT') ?? '4000';
    this.apiPublicOrigin =
      configService.get<string>('API_PUBLIC_URL') ?? `http://localhost:${port}`;
  }

  async putObject(params: {
    schoolId: string;
    originalName: string;
    buffer: Buffer;
  }): Promise<string> {
    const ext = path
      .extname(params.originalName)
      .replace(/[^a-zA-Z0-9.]/g, '')
      .slice(0, 10);
    const key = `${params.schoolId}/${randomUUID()}${ext}`;
    const fullPath = this.resolveSafePath(key);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, params.buffer);
    return key;
  }

  async readObject(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return readFile(fullPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await unlink(fullPath);
  }

  createSignedDownloadUrl(
    documentId: string,
    expiresInSeconds: number = 300,
    routePattern: string = '/api/documents/:id/download',
  ): string {
    const exp = String(Math.floor(Date.now() / 1000) + expiresInSeconds);
    const sig = this.sign(documentId, exp);
    const resolvedPath = routePattern.replace(
      ':id',
      encodeURIComponent(documentId),
    );
    return `${this.apiPublicOrigin}${resolvedPath}?exp=${exp}&sig=${sig}`;
  }

  verifySignedDownload(documentId: string, exp: string, sig: string): boolean {
    const expSeconds = Number.parseInt(exp, 10);
    if (Number.isNaN(expSeconds) || expSeconds < Math.floor(Date.now() / 1000)) {
      return false;
    }

    const expected = this.sign(documentId, exp);
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) {
      return false;
    }
    return timingSafeEqual(sigBuf, expBuf);
  }

  private sign(documentId: string, exp: string): string {
    return createHmac('sha256', this.signingSecret)
      .update(`${documentId}:${exp}`)
      .digest('hex');
  }

  private resolveSafePath(storageKey: string): string {
    const normalized = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.resolve(this.baseDir, normalized);
    if (!fullPath.startsWith(this.baseDir)) {
      throw new Error('Invalid storage path traversal attempt');
    }
    return fullPath;
  }
}
