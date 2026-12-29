import type { NextRequest } from "next/server";
import crypto from "crypto";
import { requireAuth } from "@/lib/auth/guard";
import { uploadSignSchema } from "@/lib/validation/schemas";
import { ALLOWED_VIDEO_MIME_TYPES, MAX_UPLOAD_SIZE_BYTES } from "@/lib/constants";
import { createPresignedPutUrl, isCloudUploadConfigured } from "@/lib/storage/s3-sign";
import { checkRateLimit } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { getExtensionForMimeType } from "@/lib/utils";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    await requireAuth(req);
    return ok({ configured: isCloudUploadConfigured() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const limit = checkRateLimit(`upload-sign:${session.userId}`, 20, 10 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Too many upload requests. Wait ${limit.resetInSec}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    if (!isCloudUploadConfigured()) {
      throw new AppError(
        "Cloud video storage is not configured. Recordings remain saved locally on your device.",
        503,
        "STORAGE_NOT_CONFIGURED"
      );
    }

    const body = await req.json();
    const parsed = uploadSignSchema.parse(body);

    const baseMime = parsed.contentType.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_VIDEO_MIME_TYPES.includes(baseMime)) {
      throw new AppError("Unsupported video format for upload.", 400, "INVALID_MIME");
    }
    if (parsed.fileSize > MAX_UPLOAD_SIZE_BYTES) {
      throw new AppError("Recording exceeds the 500 MB upload limit.", 400, "FILE_TOO_LARGE");
    }

    const ext = getExtensionForMimeType(baseMime);
    const safeId = crypto.randomUUID();
    const objectKey = `users/${session.userId}/recordings/${Date.now()}-${safeId}.${ext}`;

    const signed = createPresignedPutUrl({
      objectKey,
      contentType: baseMime,
      expiresIn: 900,
    });

    return ok(signed, 200, "Signed upload URL created.");
  } catch (err) {
    return handleApiError(err);
  }
}
