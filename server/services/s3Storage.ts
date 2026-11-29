import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import type { Readable } from "stream";

const S3_ENDPOINT = process.env.S3_ENDPOINT?.replace(/\/+$/, "");
const S3_KEY = process.env.S3_KEY;
const S3_SECRET = process.env.S3_SECRET;
const S3_REGION = process.env.S3_REGION || "us-east-1";
const S3_BUCKET = process.env.S3_BUCKET_FOTO || "santosfinance";

const isS3Configured = Boolean(S3_ENDPOINT && S3_KEY && S3_SECRET && S3_BUCKET);

const s3Client = isS3Configured
  ? new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
      forcePathStyle: true, // Obrigatório para MinIO
      credentials: {
        accessKeyId: S3_KEY!,
        secretAccessKey: S3_SECRET!,
      },
    })
  : null;

if (!isS3Configured) {
  console.warn("MinIO/S3 não configurado (S3_ENDPOINT, S3_KEY, S3_SECRET). Arquivamento de relatórios em nuvem desabilitado.");
}

function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, 120);
}

function getUserReportsPrefix(userId: string | number): string {
  const safeUserId = String(userId).replace(/[^0-9]/g, "");
  if (!safeUserId) {
    throw new Error("Invalid userId for S3 prefix");
  }
  return `reports/user-${safeUserId}/`;
}

function assertUserOwnsKey(userId: string | number, key: string): void {
  const prefix = getUserReportsPrefix(userId);
  if (!key || !key.startsWith(prefix) || key.includes("..") || key.includes("\\")) {
    throw new Error("Acesso negado ao arquivo solicitado");
  }
}

function getUserAvatarsPrefix(userId: string | number): string {
  const safeUserId = String(userId).replace(/[^0-9]/g, "");
  if (!safeUserId) {
    throw new Error("Invalid userId for avatar prefix");
  }
  return `avatars/user-${safeUserId}/`;
}

export interface SavedReportItem {
  key: string;
  filename: string;
  size: number;
  lastModified: string | null;
}

export const s3StorageService = {
  isConfigured: () => isS3Configured,

  async uploadReport(
    userId: string | number,
    filename: string,
    body: Buffer,
    contentType: string
  ): Promise<{ key: string; bucket: string } | null> {
    if (!s3Client) return null;

    const prefix = getUserReportsPrefix(userId);
    const safeName = sanitizeFilename(filename);
    const key = `${prefix}${Date.now()}-${safeName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentDisposition: `attachment; filename="${safeName}"`,
      })
    );

    return { key, bucket: S3_BUCKET };
  },

  async listUserReports(userId: string | number): Promise<SavedReportItem[]> {
    if (!s3Client) return [];

    const prefix = getUserReportsPrefix(userId);
    const response = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: S3_BUCKET,
        Prefix: prefix,
        MaxKeys: 100,
      })
    );

    const items = (response.Contents || [])
      .filter((obj): obj is NonNullable<typeof obj> & { Key: string } => Boolean(obj.Key))
      .map((obj) => ({
        key: obj.Key,
        filename: obj.Key.slice(prefix.length),
        size: obj.Size || 0,
        lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
      }))
      .sort((a, b) => (b.lastModified || "").localeCompare(a.lastModified || ""));

    return items;
  },

  async getUserReportStream(
    userId: string | number,
    key: string
  ): Promise<{ stream: Readable; contentType: string; filename: string } | null> {
    if (!s3Client) return null;

    assertUserOwnsKey(userId, key);

    const response = await s3Client.send(
      new GetObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
      })
    );

    if (!response.Body) return null;

    const prefix = getUserReportsPrefix(userId);
    const filename = sanitizeFilename(key.slice(prefix.length)) || "relatorio";

    return {
      stream: response.Body as Readable,
      contentType: response.ContentType || "application/octet-stream",
      filename,
    };
  },

  async deleteUserReport(userId: string | number, key: string): Promise<boolean> {
    if (!s3Client) return false;

    assertUserOwnsKey(userId, key);

    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
      })
    );

    return true;
  },

  async uploadAvatar(
    userId: string | number,
    body: Buffer,
    contentType: string,
    ext: string
  ): Promise<{ key: string } | null> {
    if (!s3Client) return null;

    const prefix = getUserAvatarsPrefix(userId);
    const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
    const key = `${prefix}avatar-${Date.now()}.${safeExt}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "private, max-age=86400",
      })
    );

    return { key };
  },

  async getAvatarStream(
    userId: string | number,
    key: string
  ): Promise<{ stream: Readable; contentType: string } | null> {
    if (!s3Client) return null;

    const prefix = getUserAvatarsPrefix(userId);
    if (!key || !key.startsWith(prefix) || key.includes("..") || key.includes("\\")) {
      throw new Error("Acesso negado ao avatar solicitado");
    }

    const response = await s3Client.send(
      new GetObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
      })
    );

    if (!response.Body) return null;

    return {
      stream: response.Body as Readable,
      contentType: response.ContentType || "image/jpeg",
    };
  },
};
