import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { PushSubscription } from "@/models/PushSubscription";
import { pushUnsubscribeSchema } from "@/lib/validation/schemas";
import { handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = pushUnsubscribeSchema.parse(body);

    await connectToDatabase();

    await PushSubscription.deleteMany({
      userId: session.userId,
      endpoint: parsed.endpoint,
    });

    return ok({ unsubscribed: true }, 200, "Push notifications disabled.");
  } catch (err) {
    return handleApiError(err);
  }
}
