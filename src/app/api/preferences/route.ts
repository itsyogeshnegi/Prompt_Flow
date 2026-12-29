import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { UserPreferences } from "@/models/UserPreferences";
import { preferencesUpdateSchema } from "@/lib/validation/schemas";
import { DEFAULT_PREFERENCES } from "@/lib/constants";
import { handleApiError, ok } from "@/lib/api-response";
import { serializePreferences } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    let prefs = await UserPreferences.findOne({ userId: session.userId }).lean();
    if (!prefs) {
      const created = await UserPreferences.create({
        userId: new mongoose.Types.ObjectId(session.userId),
        ...DEFAULT_PREFERENCES,
      });
      prefs = created.toObject();
    }

    return ok(serializePreferences(prefs));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = preferencesUpdateSchema.parse(body);

    await connectToDatabase();

    const prefs = await UserPreferences.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(session.userId) },
      { $set: parsed },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return ok(serializePreferences(prefs), 200, "Preferences saved.");
  } catch (err) {
    return handleApiError(err);
  }
}
