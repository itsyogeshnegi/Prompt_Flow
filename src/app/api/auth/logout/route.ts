import { clearSessionCookie } from "@/lib/auth/session";
import { handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST() {
  try {
    await clearSessionCookie();
    return ok({ loggedOut: true }, 200, "Signed out.");
  } catch (err) {
    return handleApiError(err);
  }
}
