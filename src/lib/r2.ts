import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  publicBaseUrl?: string;
  signedUrlTtlSeconds: number;
}

let cachedConfig: R2Config | null = null;
let cachedClient: S3Client | null = null;

function loadConfig(): R2Config {
  if (cachedConfig) {
    return cachedConfig;
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const bucket = process.env.R2_BUCKET?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();
  const ttlInput = Number(process.env.R2_SIGNED_URL_TTL_SECONDS ?? "3600");
  const signedUrlTtlSeconds =
    Number.isFinite(ttlInput) && ttlInput > 0 ? Math.round(ttlInput) : 3600;

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!bucket) missing.push("R2_BUCKET");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!endpoint) missing.push("R2_ENDPOINT");

  if (missing.length > 0) {
    throw new Error(`Missing R2 environment variables: ${missing.join(", ")}`);
  }

  cachedConfig = {
    accountId,
    bucket,
    accessKeyId,
    secretAccessKey,
    endpoint,
    publicBaseUrl,
    signedUrlTtlSeconds,
  };

  return cachedConfig;
}

function getClient(): S3Client {
  if (cachedClient) {
    return cachedClient;
  }

  const config = loadConfig();
  cachedClient = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return cachedClient;
}

export function getR2BucketName(): string {
  return loadConfig().bucket;
}

export async function putObjectToR2(params: {
  key: string;
  body: Uint8Array | Buffer | string;
  contentType: string;
}): Promise<void> {
  const client = getClient();
  const bucket = getR2BucketName();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    }),
  );
}

export async function getObjectStringFromR2(key: string): Promise<string | null> {
  const client = getClient();
  const bucket = getR2BucketName();

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    if (!response.Body) {
      return null;
    }

    return await response.Body.transformToString();
  } catch (error) {
    const code = (error as { name?: string }).name;
    if (code === "NoSuchKey") {
      return null;
    }

    throw error;
  }
}

export async function getObjectBinaryFromR2(
  key: string,
): Promise<{ data: Buffer; contentType: string } | null> {
  const client = getClient();
  const bucket = getR2BucketName();

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    if (!response.Body) {
      return null;
    }

    const bytes = await response.Body.transformToByteArray();
    return {
      data: Buffer.from(bytes),
      contentType: response.ContentType || "application/octet-stream",
    };
  } catch (error) {
    const code = (error as { name?: string }).name;
    if (code === "NoSuchKey") {
      return null;
    }

    throw error;
  }
}

export async function listObjectKeysFromR2(prefix: string): Promise<string[]> {
  const client = getClient();
  const bucket = getR2BucketName();
  const keys: string[] = [];
  let continuationToken: string | undefined;

  do {
    const response = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );

    const chunk = response.Contents?.map((item) => item.Key).filter(Boolean) ?? [];
    keys.push(...(chunk as string[]));
    continuationToken = response.IsTruncated
      ? response.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return keys;
}

export async function getR2AssetUrl(key: string): Promise<string> {
  const config = loadConfig();
  const client = getClient();
  const bucket = getR2BucketName();

  if (config.publicBaseUrl) {
    return `${config.publicBaseUrl.replace(/\/+$/, "")}/${key}`;
  }

  return await getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    {
      expiresIn: config.signedUrlTtlSeconds,
    },
  );
}
