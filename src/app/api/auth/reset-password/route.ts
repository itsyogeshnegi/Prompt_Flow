import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { User } from "@/models/User";
import { PasswordResetToken } from "@/models/PasswordResetToken";
import { hashPassword, hashResetToken } from "@/lib/auth/password";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`reset:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Too many attempts. Please wait ${limit.resetInSec}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await req.json();
    const parsed = resetPasswordSchema.parse(body);

    await connectToDatabase();

    const tokenHash = hashResetToken(parsed.token);
    const resetRecord = await PasswordResetToken.findOne({
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!resetRecord) {
      throw new AppError("This reset link is invalid or has expired.", 400, "INVALID_TOKEN");
    }

    const user = await User.findById(resetRecord.userId);
    if (!user) {
      throw new AppError("Account no longer exists.", 404, "NOT_FOUND");
    }

    user.passwordHash = await hashPassword(parsed.password);
    await user.save();

    resetRecord.usedAt = new Date();
    await resetRecord.save();

    return ok({ reset: true }, 200, "Password reset successfully. You can now sign in.");
  } catch (err) {
    return handleApiError(err);
  }
}
