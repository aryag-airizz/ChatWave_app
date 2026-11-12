import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { env } from '../config/env';

/**
 * Object storage behind an interface so local disk can be swapped for
 * Cloudflare R2 without touching the modules (architecture principle 6).
 */
export abstract class StorageService {
  /** Stores a file. Public files are reachable at `publicUrl(key)` without authentication. */
  abstract put(key: string, data: Buffer, options: { public: boolean }): Promise<void>;
  abstract get(key: string, options: { public: boolean }): Promise<Buffer>;
  abstract delete(key: string, options: { public: boolean }): Promise<void>;
  abstract publicUrl(key: string): string;
}

export const PUBLIC_MEDIA_PREFIX = '/media/';

@Injectable()
export class LocalDiskStorage extends StorageService {
  private readonly root = resolve(env.STORAGE_DIR);

  static publicRoot(): string {
    return join(resolve(env.STORAGE_DIR), 'public');
  }

  private path(key: string, isPublic: boolean): string {
    const base = join(this.root, isPublic ? 'public' : 'private');
    const full = resolve(base, key);
    if (!full.startsWith(base)) throw new Error('Invalid storage key');
    return full;
  }

  async put(key: string, data: Buffer, options: { public: boolean }) {
    const path = this.path(key, options.public);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  get(key: string, options: { public: boolean }) {
    return readFile(this.path(key, options.public));
  }

  async delete(key: string, options: { public: boolean }) {
    await rm(this.path(key, options.public), { force: true });
  }

  publicUrl(key: string) {
    return `${env.API_PUBLIC_URL}${PUBLIC_MEDIA_PREFIX}${key}`;
  }
}
