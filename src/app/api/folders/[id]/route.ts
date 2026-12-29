import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Folder } from "@/models/Folder";
import { Script } from "@/models/Script";
import { folderUpdateSchema } from "@/lib/validation/schemas";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeFolder } from "@/services/serializers";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid folder ID.", 400, "INVALID_ID");
    }

    const body = await req.json();
    const parsed = folderUpdateSchema.parse(body);

    await connectToDatabase();
    const folder = await Folder.findOne({ _id: id, userId: session.userId });
    if (!folder) {
      throw new AppError("Folder not found.", 404, "NOT_FOUND");
    }

    folder.name = parsed.name;
    await folder.save();

    const scriptCount = await Script.countDocuments({
      userId: session.userId,
      folderId: folder._id,
    });

    return ok({ folder: serializeFolder(folder, scriptCount) }, 200, "Folder renamed.");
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
      throw new AppError("Invalid folder ID.", 400, "INVALID_ID");
    }

    await connectToDatabase();
    const deleted = await Folder.findOneAndDelete({ _id: id, userId: session.userId });
    if (!deleted) {
      throw new AppError("Folder not found.", 404, "NOT_FOUND");
    }

    // Move scripts in deleted folder back to unfiled
    await Script.updateMany(
      { userId: session.userId, folderId: deleted._id },
      { $set: { folderId: null } }
    );

    return ok({ deletedId: id }, 200, "Folder deleted.");
  } catch (err) {
    return handleApiError(err);
  }
}
