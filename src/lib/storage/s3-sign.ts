import crypto from "crypto";

function hmac(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash("sha256").update(data, "utf8").digest("hex");
}

function encodeS3Path(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");
}

export interface SignedUploadResult {
  uploadUrl: string;
  publicUrl: string | null;
  objectKey: string;
  expiresIn: number;
  requiredHeaders: Record<string, string>;
}

export function isCloudUploadConfigured(): boolean {
  return Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_REGION &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
  );
}

/**
 * Generates an AWS Signature V4 presigned PUT URL for S3-compatible object storage
 * (AWS S3, Cloudflare R2, MinIO, Backblaze B2, DigitalOcean Spaces).
 */
export function createPresignedPutUrl(params: {
  objectKey: string;
  contentType: string;
  expiresIn?: number;
}): SignedUploadResult {
  const bucket = process.env.S3_BUCKET!;
  const region = process.env.S3_REGION!;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID!;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!;
  const customEndpoint = process.env.S3_ENDPOINT?.replace(/\/+$/, "");
  const publicBase = process.env.S3_PUBLIC_URL_BASE?.replace(/\/+$/, "");
  const expiresIn = Math.min(Math.max(params.expiresIn ?? 900, 60), 3600);

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const service = "s3";
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  let host: string;
  let canonicalUri: string;
  let protocol = "https:";

  if (customEndpoint) {
    const parsed = new URL(customEndpoint);
    protocol = parsed.protocol;
    host = parsed.host;
    canonicalUri = `/${encodeURIComponent(bucket)}/${encodeS3Path(params.objectKey)}`;
  } else {
    host = `${bucket}.s3.${region}.amazonaws.com`;
    canonicalUri = `/${encodeS3Path(params.objectKey)}`;
  }

  const queryParams: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresIn),
    "X-Amz-SignedHeaders": "content-type;host",
  };

  const canonicalQueryString = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
    .join("&");

  const canonicalHeaders = `content-type:${params.contentType}\nhost:${host}\n`;
  const signedHeaders = "content-type;host";
  const payloadHash = "UNSIGNED-PAYLOAD";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const uploadUrl = `${protocol}//${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  const publicUrl = publicBase
    ? `${publicBase}/${encodeS3Path(params.objectKey)}`
    : null;

  return {
    uploadUrl,
    publicUrl,
    objectKey: params.objectKey,
    expiresIn,
    requiredHeaders: {
      "Content-Type": params.contentType,
    },
  };
}
