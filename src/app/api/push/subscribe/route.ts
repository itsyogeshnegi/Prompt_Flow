import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { PushSubscription } from "@/models/PushSubscription";
import { pushSubscribeSchema } from "@/lib/validation/schemas";
import { isVapidConfigured } from "@/lib/pwa/vapid";
import { AppError, handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    if (!isVapidConfigured()) {
      throw new AppError(
        "Web Push VAPID keys are not configured on the server yet.",
        503,
        "VAPID_NOT_CONFIGURED"
      );
    }

    const body = await req.json();
    const parsed = pushSubscribeSchema.parse(body);

    await connectToDatabase();

    await PushSubscription.findOneAndUpdate(
      {
        userId: new mongoose.Types.ObjectId(session.userId),
        endpoint: parsed.subscription.endpoint,
      },
      {
        $set: {
          subscription: parsed.subscription,
        },
      },
      { upsert: true, new: true }
    );

    return ok({ subscribed: true }, 201, "Push notifications enabled.");
  } catch (err) {
    return handleApiError(err);
  }
}
