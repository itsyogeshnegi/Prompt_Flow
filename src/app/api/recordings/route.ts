import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Recording } from "@/models/Recording";
import { recordingCreateSchema } from "@/lib/validation/schemas";
import { ALLOWED_VIDEO_MIME_TYPES } from "@/lib/constants";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeRecording } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    const recordings = await Recording.find({
      userId: new mongoose.Types.ObjectId(session.userId),
    })
      .sort({ createdAt: -1 })
      .limit(100);

    return ok({ recordings: recordings.map(serializeRecording) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = recordingCreateSchema.parse(body);

    const baseMime = parsed.mimeType.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_VIDEO_MIME_TYPES.includes(baseMime)) {
      throw new AppError("Unsupported video MIME type.", 400, "INVALID_MIME");
    }

    await connectToDatabase();

    const recording = await Recording.create({
      userId: new mongoose.Types.ObjectId(session.userId),
      scriptId:
        parsed.scriptId && mongoose.isValidObjectId(parsed.scriptId)
          ? new mongoose.Types.ObjectId(parsed.scriptId)
          : null,
      title: parsed.title,
      fileUrl: parsed.fileUrl ?? null,
      thumbnailUrl: parsed.thumbnailUrl ?? null,
      mimeType: parsed.mimeType,
      duration: parsed.duration,
      fileSize: parsed.fileSize,
      width: parsed.width ?? 0,
      height: parsed.height ?? 0,
    });

    return ok({ recording: serializeRecording(recording) }, 201, "Recording metadata saved.");
  } catch (err) {
    return handleApiError(err);
  }
}
