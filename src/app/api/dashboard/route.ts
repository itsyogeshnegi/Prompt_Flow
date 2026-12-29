import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Script } from "@/models/Script";
import { Folder } from "@/models/Folder";
import { MAX_SCRIPTS_PER_USER } from "@/lib/constants";
import { handleApiError, ok } from "@/lib/api-response";
import { serializeScript } from "@/services/serializers";

export const runtime = "nodejs";

/**
 * Single-trip dashboard endpoint: returns lean scripts (no richContent), folder count,
 * and aggregate stats in one parallel MongoDB query round-trip.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    const userObjectId = new mongoose.Types.ObjectId(session.userId);
    const [scripts, folderCount] = await Promise.all([
      Script.find({ userId: userObjectId })
        .select("-richContent")
        .sort({ updatedAt: -1 })
        .limit(MAX_SCRIPTS_PER_USER)
        .lean(),
      Folder.countDocuments({ userId: userObjectId }),
    ]);

    const serialized = scripts.map(serializeScript);
    const totalWords = serialized.reduce((sum, s) => sum + s.wordCount, 0);
    const favouritesCount = serialized.filter((s) => s.isFavourite).length;

    return ok({
      scripts: serialized,
      folderCount,
      stats: {
        totalScripts: serialized.length,
        favouritesCount,
        totalWords,
        limit: MAX_SCRIPTS_PER_USER,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
