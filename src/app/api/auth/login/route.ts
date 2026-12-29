import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { User } from "@/models/User";
import { UserPreferences } from "@/models/UserPreferences";
import { verifyPassword } from "@/lib/auth/password";
import { setSessionCookie, signSessionToken } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeUser } from "@/services/serializers";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`login:${ip}`, 15, 15 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Too many login attempts. Please wait ${limit.resetInSec}s before trying again.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await req.json();
    const parsed = loginSchema.parse(body);

    await connectToDatabase();

    const user = await User.findOne({ email: parsed.email });
    if (!user) {
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const prefs = await UserPreferences.findOne({ userId: user._id });

    const token = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
    });
    await setSessionCookie(token);

    return ok({ user: serializeUser(user, prefs) }, 200, "Signed in successfully.");
  } catch (err) {
    return handleApiError(err);
  }
}
