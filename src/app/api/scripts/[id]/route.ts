import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Script } from "@/models/Script";
import { Folder } from "@/models/Folder";
import { scriptUpdateSchema } from "@/lib/validation/schemas";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { countWords, estimateDurationSeconds, stripHtmlToText } from "@/lib/utils";
import { serializeScript } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid script ID.", 400, "INVALID_ID");
    }

    await connectToDatabase();
    const script = await Script.findOne({ _id: id, userId: session.userId }).lean();
    if (!script) {
      throw new AppError("Script not found.", 404, "NOT_FOUND");
    }

    return ok({ script: serializeScript(script) });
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
      throw new AppError("Invalid script ID.", 400, "INVALID_ID");
    }

    const body = await req.json();
    const parsed = scriptUpdateSchema.parse(body);

    await connectToDatabase();
    const script = await Script.findOne({ _id: id, userId: session.userId });
    if (!script) {
      throw new AppError("Script not found.", 404, "NOT_FOUND");
    }

    if (parsed.title !== undefined) script.title = parsed.title;
    if (parsed.isFavourite !== undefined) script.isFavourite = parsed.isFavourite;

    if (parsed.folderId !== undefined) {
      if (parsed.folderId === null || parsed.folderId === "") {
        script.folderId = null;
      } else {
        if (!mongoose.isValidObjectId(parsed.folderId)) {
          throw new AppError("Invalid folder ID.", 400, "INVALID_FOLDER");
        }
        const folder = await Folder.findOne({
          _id: parsed.folderId,
          userId: session.userId,
        }).lean();
        if (!folder) {
          throw new AppError("Folder not found.", 404, "FOLDER_NOT_FOUND");
        }
        script.folderId = new mongoose.Types.ObjectId(parsed.folderId);
      }
    }

    if (parsed.content !== undefined || parsed.richContent !== undefined) {
      if (parsed.richContent !== undefined) {
        script.richContent = parsed.richContent;
      }
      const nextContent =
        parsed.content !== undefined
          ? parsed.content
          : parsed.richContent !== undefined
          ? stripHtmlToText(parsed.richContent)
          : script.content;
      script.content = nextContent;
      script.wordCount = countWords(nextContent);
      script.estimatedDuration = estimateDurationSeconds(script.wordCount);
    }

    await script.save();
    return ok({ script: serializeScript(script) }, 200, "Script saved.");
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
      throw new AppError("Invalid script ID.", 400, "INVALID_ID");
    }

    await connectToDatabase();
    const deleted = await Script.findOneAndDelete({ _id: id, userId: session.userId });
    if (!deleted) {
      throw new AppError("Script not found.", 404, "NOT_FOUND");
    }

    return ok({ deletedId: id }, 200, "Script deleted.");
  } catch (err) {
    return handleApiError(err);
  }
}
