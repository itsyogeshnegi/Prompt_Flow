import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { User } from "@/models/User";
import { Script } from "@/models/Script";
import { UserPreferences } from "@/models/UserPreferences";
import { hashPassword } from "@/lib/auth/password";
import { setSessionCookie, signSessionToken } from "@/lib/auth/session";
import { signUpSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  DEFAULT_PREFERENCES,
  SAMPLE_SCRIPT_CONTENT,
  SAMPLE_SCRIPT_TITLE,
} from "@/lib/constants";
import { countWords, estimateDurationSeconds } from "@/lib/utils";
import { serializeUser } from "@/services/serializers";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`signup:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Too many sign-up attempts. Try again in ${limit.resetInSec}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await req.json();
    const parsed = signUpSchema.parse(body);

    await connectToDatabase();

    const existing = await User.findOne({ email: parsed.email }).lean();
    if (existing) {
      throw new AppError("An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await hashPassword(parsed.password);
    const user = await User.create({
      name: parsed.name,
      email: parsed.email,
      passwordHash,
      preferences: { ...DEFAULT_PREFERENCES } as Record<string, unknown>,
    });

    const prefs = await UserPreferences.create({
      userId: user._id,
      ...DEFAULT_PREFERENCES,
    });

    // Seed welcome sample script for first-time users
    const wordCount = countWords(SAMPLE_SCRIPT_CONTENT);
    await Script.create({
      userId: user._id,
      title: SAMPLE_SCRIPT_TITLE,
      content: SAMPLE_SCRIPT_CONTENT,
      folderId: null,
      isFavourite: true,
      wordCount,
      estimatedDuration: estimateDurationSeconds(wordCount),
    });

    const token = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
    });
    await setSessionCookie(token);

    return ok({ user: serializeUser(user, prefs) }, 201, "Account created successfully.");
  } catch (err) {
    return handleApiError(err);
  }
}
