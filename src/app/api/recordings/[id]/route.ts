import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Recording } from "@/models/Recording";
import { recordingUpdateSchema } from "@/lib/validation/schemas";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeRecording } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid recording ID.", 400, "INVALID_ID");
    }

    await connectToDatabase();
    const recording = await Recording.findOne({ _id: id, userId: session.userId });
    if (!recording) {
      throw new AppError("Recording not found.", 404, "NOT_FOUND");
    }

    return ok({ recording: serializeRecording(recording) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid recording ID.", 400, "INVALID_ID");
    }

    const body = await req.json();
    const parsed = recordingUpdateSchema.parse(body);

    await connectToDatabase();
    const recording = await Recording.findOneAndUpdate(
      { _id: id, userId: session.userId },
      { $set: { title: parsed.title } },
      { new: true }
    );
    if (!recording) {
      throw new AppError("Recording not found.", 404, "NOT_FOUND");
    }

    return ok({ recording: serializeRecording(recording) }, 200, "Recording renamed.");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid recording ID.", 400, "INVALID_ID");
    }

    await connectToDatabase();
    const deleted = await Recording.findOneAndDelete({ _id: id, userId: session.userId });
    if (!deleted) {
      throw new AppError("Recording not found.", 404, "NOT_FOUND");
    }

    return ok({ deletedId: id }, 200, "Recording deleted.");
  } catch (err) {
    return handleApiError(err);
  }
}
