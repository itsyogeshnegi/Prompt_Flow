import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { requireAuth } from "@/lib/auth/guard";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { setSessionCookie, signSessionToken } from "@/lib/auth/session";
import { User } from "@/models/User";
import { UserPreferences } from "@/models/UserPreferences";
import { updateProfileSchema } from "@/lib/validation/schemas";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { serializeUser } from "@/services/serializers";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    await connectToDatabase();

    const user = await User.findById(session.userId);
    if (!user) {
      throw new AppError("Account not found.", 404, "NOT_FOUND");
    }

    const prefs = await UserPreferences.findOne({ userId: user._id });
    return ok({ user: serializeUser(user, prefs) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = await req.json();
    const parsed = updateProfileSchema.parse(body);

    await connectToDatabase();
    const user = await User.findById(session.userId);
    if (!user) {
      throw new AppError("Account not found.", 404, "NOT_FOUND");
    }

    if (parsed.name) user.name = parsed.name;
    if (parsed.avatar !== undefined) user.avatar = parsed.avatar;

    if (parsed.newPassword) {
      if (!parsed.currentPassword) {
        throw new AppError("Current password is required to set a new password.", 400);
      }
      const match = await verifyPassword(parsed.currentPassword, user.passwordHash);
      if (!match) {
        throw new AppError("Current password is incorrect.", 400, "INVALID_PASSWORD");
      }
      user.passwordHash = await hashPassword(parsed.newPassword);
    }

    await user.save();

    const token = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
    });
    await setSessionCookie(token);

    const prefs = await UserPreferences.findOne({ userId: user._id });
    return ok({ user: serializeUser(user, prefs) }, 200, "Profile updated.");
  } catch (err) {
    return handleApiError(err);
  }
}
