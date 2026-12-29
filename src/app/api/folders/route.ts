import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { Folder } from "@/models/Folder";
import { Script } from "@/models/Script";
import { folderCreateSchema } from "@/lib/validation/schemas";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeFolder } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    const userObjectId = new mongoose.Types.ObjectId(session.userId);
    const [folders, counts] = await Promise.all([
      Folder.find({ userId: userObjectId }).sort({ name: 1 }).lean(),
      Script.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        { $match: { userId: userObjectId, folderId: { $ne: null } } },
        { $group: { _id: "$folderId", count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));
    return ok({
      folders: folders.map((f) => serializeFolder(f, countMap.get(f._id.toString()) ?? 0)),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = folderCreateSchema.parse(body);

    await connectToDatabase();

    const existing = await Folder.findOne({
      userId: session.userId,
      name: parsed.name,
    }).lean();
    if (existing) {
      throw new AppError("A folder with this name already exists.", 409, "CONFLICT");
    }

    const folder = await Folder.create({
      userId: new mongoose.Types.ObjectId(session.userId),
      name: parsed.name,
    });

    return ok({ folder: serializeFolder(folder, 0) }, 201, "Folder created.");
  } catch (err) {
    return handleApiError(err);
  }
}
