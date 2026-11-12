import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, ilike, inArray, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { CryptoService } from '../../kernel/crypto/crypto.service';
import { DB, type Database } from '../../kernel/db/db.module';
import type { MetaGraphClient } from '../../kernel/meta-graph/meta.types';
import { StorageService } from '../../kernel/storage/storage.service';
import { MAX_IMAGE_BYTES, optimiseImage, sniffImage } from './image';
import { mediaAssets, mediaMetaRefs } from './schema';

export type MediaAsset = typeof mediaAssets.$inferSelect;
export type MediaUsage = Record<string, number>;
/** Other modules report how many of their records use each asset, so deletes can be blocked (MED-07). */
export type UsageProvider = (workspaceId: string, assetIds: string[]) => Promise<Map<string, MediaUsage>>;

/** Meta keeps uploaded media for about 30 days; refresh a little earlier (MED-06). */
const MEDIA_ID_TTL_MS = 25 * 86_400_000;

@Injectable()
export class MediaService {
  private readonly usageProviders: UsageProvider[] = [];

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
  ) {}

  registerUsageProvider(provider: UsageProvider) {
    this.usageProviders.push(provider);
  }

  view(asset: MediaAsset, usage: MediaUsage = {}) {
    return {
      id: asset.id,
      name: asset.name,
      mime: asset.mime,
      bytes: asset.bytes,
      width: asset.width,
      height: asset.height,
      url: this.storage.publicUrl(asset.storageKey),
      thumbUrl: this.storage.publicUrl(asset.thumbKey),
      tags: asset.tags,
      createdAt: asset.createdAt,
      usage,
    };
  }

  private async usage(workspaceId: string, assetIds: string[]) {
    const merged = new Map<string, MediaUsage>();
    if (assetIds.length === 0) return merged;
    for (const provider of this.usageProviders) {
      for (const [assetId, counts] of await provider(workspaceId, assetIds)) {
        merged.set(assetId, { ...merged.get(assetId), ...counts });
      }
    }
    return merged;
  }

  async list(workspaceId: string, search?: string) {
    const rows = await this.db
      .select()
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.workspaceId, workspaceId),
          isNull(mediaAssets.deletedAt),
          search ? ilike(mediaAssets.name, `%${search}%`) : undefined,
        ),
      )
      .orderBy(desc(mediaAssets.createdAt))
      .limit(200);
    const usage = await this.usage(workspaceId, rows.map((r) => r.id));
    return rows.map((asset) => this.view(asset, usage.get(asset.id)));
  }

  async find(workspaceId: string, id: string): Promise<MediaAsset> {
    const [asset] = await this.db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, id), eq(mediaAssets.workspaceId, workspaceId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) throw new NotFoundException('Image not found');
    return asset;
  }

  /** Views for a set of asset IDs, keyed by ID. Missing or deleted assets are left out. */
  async viewsById(workspaceId: string, ids: Array<string | null | undefined>) {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    if (wanted.length === 0) return new Map<string, ReturnType<MediaService['view']>>();
    const rows = await this.db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.workspaceId, workspaceId), inArray(mediaAssets.id, wanted)));
    return new Map(rows.map((asset) => [asset.id, this.view(asset)]));
  }

  async upload(workspaceId: string, file: { name: string; bytes: Buffer }) {
    const format = sniffImage(file.bytes);
    if (!format) throw new BadRequestException('Upload a JPEG or PNG image. Other file types are not supported yet.');
    if (file.bytes.length > MAX_IMAGE_BYTES) throw new BadRequestException('Images can be up to 5 MB.');

    const sha256 = this.crypto.sha256(file.bytes);
    const [duplicate] = await this.db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.workspaceId, workspaceId), eq(mediaAssets.sha256, sha256), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (duplicate) return this.view(duplicate);

    const image = await optimiseImage(file.bytes, format).catch(() => {
      throw new BadRequestException('This image could not be read. Try exporting it again as JPEG or PNG.');
    });

    const base = `${workspaceId}/${randomUUID()}`;
    const keys = { storageKey: `${base}.${format.ext}`, thumbKey: `${base}_thumb.webp`, originalKey: `${base}_original.${format.ext}` };
    await Promise.all([
      this.storage.put(keys.storageKey, image.data, { public: true }),
      this.storage.put(keys.thumbKey, image.thumbnail, { public: true }),
      this.storage.put(keys.originalKey, file.bytes, { public: false }),
    ]);

    const [asset] = await this.db
      .insert(mediaAssets)
      .values({
        workspaceId,
        name: file.name.slice(0, 200) || 'image',
        mime: format.mime,
        bytes: image.data.length,
        width: image.width,
        height: image.height,
        sha256,
        ...keys,
      })
      .returning();
    return this.view(asset!);
  }

  async remove(workspaceId: string, id: string) {
    const asset = await this.find(workspaceId, id);
    const usage = (await this.usage(workspaceId, [id])).get(id) ?? {};
    const inUse = Object.entries(usage).filter(([, count]) => count > 0);
    if (inUse.length > 0)
      throw new ConflictException(
        `This image is used in ${inUse.map(([what, count]) => `${count} ${what}`).join(' and ')}. Remove it there first.`,
      );
    await this.db.update(mediaAssets).set({ deletedAt: new Date() }).where(eq(mediaAssets.id, asset.id));
  }

  private bytesOf(asset: MediaAsset) {
    return this.storage.get(asset.storageKey, { public: true });
  }

  private async cachedRef(
    asset: MediaAsset,
    connectionId: string,
    refType: 'header_handle' | 'media_id',
    create: () => Promise<{ value: string; expiresAt: Date | null }>,
  ): Promise<string> {
    const [cached] = await this.db
      .select()
      .from(mediaMetaRefs)
      .where(and(eq(mediaMetaRefs.mediaAssetId, asset.id), eq(mediaMetaRefs.connectionId, connectionId), eq(mediaMetaRefs.refType, refType)))
      .limit(1);
    if (cached && (!cached.expiresAt || cached.expiresAt > new Date())) return cached.value;

    const fresh = await create();
    await this.db
      .insert(mediaMetaRefs)
      .values({ workspaceId: asset.workspaceId, mediaAssetId: asset.id, connectionId, refType, ...fresh })
      .onConflictDoUpdate({
        target: [mediaMetaRefs.mediaAssetId, mediaMetaRefs.connectionId, mediaMetaRefs.refType],
        set: fresh,
      });
    return fresh.value;
  }

  /** Sample handle Meta needs to review a template with an image header (MED-05). */
  async headerHandle(asset: MediaAsset, connectionId: string, client: MetaGraphClient) {
    return this.cachedRef(asset, connectionId, 'header_handle', async () => ({
      value: await client.uploadTemplateSample({ name: asset.name, mime: asset.mime, bytes: await this.bytesOf(asset) }),
      expiresAt: null,
    }));
  }

  /** Meta media ID used to send the image, uploaded once per number and reused (MED-06). */
  async metaMediaId(asset: MediaAsset, connectionId: string, client: MetaGraphClient) {
    return this.cachedRef(asset, connectionId, 'media_id', async () => ({
      value: await client.uploadMedia({ name: asset.name, mime: asset.mime, bytes: await this.bytesOf(asset) }),
      expiresAt: new Date(Date.now() + MEDIA_ID_TTL_MS),
    }));
  }
}
