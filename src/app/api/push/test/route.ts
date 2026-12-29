import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { PushSubscription } from "@/models/PushSubscription";
import { getWebPushClient, isVapidConfigured } from "@/lib/pwa/vapid";
import { checkRateLimit } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const limit = checkRateLimit(`push-test:${session.userId}`, 5, 5 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Please wait ${limit.resetInSec}s before sending another test notification.`,
        429,
        "RATE_LIMITED"
      );
    }

    if (!isVapidConfigured()) {
      throw new AppError(
        "Web Push VAPID keys are not configured on the server yet.",
        503,
        "VAPID_NOT_CONFIGURED"
      );
    }

    await connectToDatabase();

    const subscriptions = await PushSubscription.find({ userId: session.userId });
    if (subscriptions.length === 0) {
      throw new AppError(
        "No active push subscription found for this account. Enable notifications first.",
        404,
        "NO_SUBSCRIPTION"
      );
    }

    const webpush = getWebPushClient();
    const payload = JSON.stringify({
      title: "PromptFlow Studio",
      body: "Ready to create your next video? Your PromptFlow studio is waiting.",
      url: "/studio",
      tag: "promptflow-test",
    });

    let delivered = 0;
    const staleIds: string[] = [];

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(sub.subscription, payload);
          delivered += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub._id.toString());
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await PushSubscription.deleteMany({ _id: { $in: staleIds } });
    }

    if (delivered === 0) {
      throw new AppError(
        "Could not deliver the test notification. Please re-enable notifications on this device.",
        502,
        "PUSH_DELIVERY_FAILED"
      );
    }

    return ok(
      { delivered, cleanedUp: staleIds.length },
      200,
      `Test notification sent to ${delivered} device${delivered === 1 ? "" : "s"}.`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
