import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export const FILE_STORAGE = Symbol('FILE_STORAGE');

/**
 * Private object storage behind one interface (PRD §7.11): local disk in development and single-host installs,
 * an S3-compatible bucket later. Keys are random and never shown to anyone; bytes leave only through an
 * authenticated download endpoint.
 */
export interface FileStorage {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Removes an object for good (a deleted meeting recording). Missing objects are not an error. */
  delete(key: string): Promise<void>;
  /** Throws unless files can be stored right now (readiness check). */
  probe(): Promise<void>;
}

export class LocalDiskStorage implements FileStorage {
  private readonly root: string;
  constructor(root: string) { this.root = resolve(root); }

  private path(key: string) {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('invalid storage key'); // keys are generated, but never trust a path
    return p;
  }

  async put(key: string, bytes: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true, mode: 0o700 });
    await writeFile(p, bytes, { flag: 'wx', mode: 0o600 }); // never overwrite: versions are immutable
  }

  get(key: string) { return readFile(this.path(key)); }

  async delete(key: string) { await rm(this.path(key), { force: true }); }

  async probe() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const f = join(this.root, `.probe-${randomUUID()}`); await writeFile(f, 'ok'); await rm(f);
  }
}

export interface S3Config { bucket: string; region: string; endpoint?: string; prefix?: string; accessKeyId?: string; secretAccessKey?: string }

/**
 * A private S3-compatible bucket: AWS S3, Cloudflare R2, Backblaze B2 or MinIO. Needed wherever the server has no lasting
 * disk (Vercel, App Runner, Render, Fly). Objects are written server-side encrypted and only ever read back by the API.
 * Credentials come from the config or, when absent, the platform (an IAM role on AWS).
 */
export class S3Storage implements FileStorage {
  private readonly s3: S3Client;
  constructor(private readonly cfg: S3Config) {
    this.s3 = new S3Client({
      region: cfg.region, endpoint: cfg.endpoint, forcePathStyle: !!cfg.endpoint,
      // Non-AWS stores (R2, B2, MinIO) do not all accept the SDK's default extra checksums; send them only when required.
      ...(cfg.endpoint ? { requestChecksumCalculation: 'WHEN_REQUIRED' as const, responseChecksumValidation: 'WHEN_REQUIRED' as const } : {}),
      credentials: cfg.accessKeyId && cfg.secretAccessKey ? { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } : undefined,
    });
  }
  private key(key: string) {
    if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes('..')) throw new Error('invalid storage key');
    return `${this.cfg.prefix ?? ''}${key}`;
  }
  async put(key: string, bytes: Buffer) {
    // IfNoneMatch: versions are immutable, never overwritten (where the store supports conditional writes).
    await this.s3.send(new PutObjectCommand({ Bucket: this.cfg.bucket, Key: this.key(key), Body: bytes, IfNoneMatch: '*', ...(this.cfg.endpoint ? {} : { ServerSideEncryption: 'AES256' }) }));
  }
  async delete(key: string) { await this.s3.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: this.key(key) })); }

  async get(key: string) {
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: this.key(key) }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  async probe() { await this.s3.send(new HeadBucketCommand({ Bucket: this.cfg.bucket })); }
}

/** Malware scanning hook (PRD §7.11 "where supported"). The default accepts everything; swap in a real scanner here. */
export interface UploadScanner { scan(bytes: Buffer, fileName: string): Promise<{ clean: boolean; reason?: string }> }
export const UPLOAD_SCANNER = Symbol('UPLOAD_SCANNER');
export class NoopScanner implements UploadScanner { async scan() { return { clean: true }; } }
