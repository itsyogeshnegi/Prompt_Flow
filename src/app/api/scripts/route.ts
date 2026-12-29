import { NextResponse, type NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Script } from "@/models/Script";
import { Folder } from "@/models/Folder";
import { scriptCreateSchema } from "@/lib/validation/schemas";
import { MAX_SCRIPTS_PER_USER } from "@/lib/constants";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { countWords, estimateDurationSeconds, stripHtmlToText } from "@/lib/utils";
import { serializeScript } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    const { searchParams } = req.nextUrl;
    const search = searchParams.get("q")?.trim();
    const folderId = searchParams.get("folderId");
    const favourite = searchParams.get("favourite");
    const limitParam = Number(searchParams.get("limit"));
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : 100;

    const filter: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(session.userId),
    };

    if (folderId === "unfiled") {
      filter.folderId = null;
    } else if (folderId && mongoose.isValidObjectId(folderId)) {
      filter.folderId = new mongoose.Types.ObjectId(folderId);
    }

    if (favourite === "true") {
      filter.isFavourite = true;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [{ title: regex }, { content: regex }];
    }

    const scripts = await Script.find(filter)
      .select("-richContent")
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();
    return ok({ scripts: scripts.map(serializeScript) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = scriptCreateSchema.parse(body);

    await connectToDatabase();

    const userObjectId = new mongoose.Types.ObjectId(session.userId);
    const existingScripts = await Script.find({ userId: userObjectId }).sort({
      updatedAt: -1,
      createdAt: -1,
    });

    let deletedScriptId: string | null = null;
    let deletedScriptTitle: string | null = null;

    if (existingScripts.length >= MAX_SCRIPTS_PER_USER) {
      const oldestScript = existingScripts[existingScripts.length - 1];

      if (!parsed.replaceScriptId) {
        return NextResponse.json(
          {
            success: false,
            code: "SCRIPT_LIMIT_REACHED",
            error: `You already have ${MAX_SCRIPTS_PER_USER} scripts saved in MongoDB. Confirm which script to remove before adding a new one.`,
            data: {
              limit: MAX_SCRIPTS_PER_USER,
              suggestedDelete: serializeScript(oldestScript),
              scripts: existingScripts.map(serializeScript),
            },
          },
          { status: 409 }
        );
      }

      if (!mongoose.isValidObjectId(parsed.replaceScriptId)) {
        throw new AppError("Invalid script ID selected for removal.", 400, "INVALID_ID");
      }

      const target = await Script.findOneAndDelete({
        _id: parsed.replaceScriptId,
        userId: userObjectId,
      });
      if (!target) {
        throw new AppError("The selected script could not be found.", 404, "NOT_FOUND");
      }
      deletedScriptId = target._id.toString();
      deletedScriptTitle = target.title;

      // Ensure after removing the chosen script, total stays strictly <= MAX_SCRIPTS_PER_USER - 1
      const remaining = existingScripts.filter((s) => s._id.toString() !== deletedScriptId);
      if (remaining.length >= MAX_SCRIPTS_PER_USER) {
        const extraToTrim = remaining.slice(MAX_SCRIPTS_PER_USER - 1);
        await Script.deleteMany({
          _id: { $in: extraToTrim.map((s) => s._id) },
          userId: userObjectId,
        });
      }
    }

    let resolvedFolderId: mongoose.Types.ObjectId | null = null;
    if (parsed.folderId) {
      if (!mongoose.isValidObjectId(parsed.folderId)) {
        throw new AppError("Invalid folder ID.", 400, "INVALID_FOLDER");
      }
      const folder = await Folder.findOne({
        _id: parsed.folderId,
        userId: session.userId,
      }).lean();
      if (!folder) {
        throw new AppError("Selected folder does not exist.", 404, "FOLDER_NOT_FOUND");
      }
      resolvedFolderId = new mongoose.Types.ObjectId(parsed.folderId);
    }

    const plainText = parsed.content || (parsed.richContent ? stripHtmlToText(parsed.richContent) : "");
    const wordCount = countWords(plainText);
    const estimatedDuration = estimateDurationSeconds(wordCount);

    const script = await Script.create({
      userId: userObjectId,
      title: parsed.title,
      content: plainText,
      richContent: parsed.richContent ?? "",
      folderId: resolvedFolderId,
      isFavourite: Boolean(parsed.isFavourite),
      wordCount,
      estimatedDuration,
    });

    return ok(
      {
        script: serializeScript(script),
        deletedScriptId,
        deletedScriptTitle,
      },
      201,
      deletedScriptTitle
        ? `Removed "${deletedScriptTitle}" and saved your new script.`
        : "Script created."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
