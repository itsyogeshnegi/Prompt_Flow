import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb/connect";
import { User } from "@/models/User";
import { PasswordResetToken } from "@/models/PasswordResetToken";
import { generateResetToken } from "@/lib/auth/password";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AppError, handleApiError, ok } from "@/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`forgot:${ip}`, 8, 15 * 60 * 1000);
    if (!limit.allowed) {
      throw new AppError(
        `Too many password reset requests. Try again in ${limit.resetInSec}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await req.json();
    const parsed = forgotPasswordSchema.parse(body);

    await connectToDatabase();

    const user = await User.findOne({ email: parsed.email });
    // Always return a generic success message to prevent email enumeration
    if (!user) {
      return ok(
        { sent: true },
        200,
        "If an account exists for that email, a password reset link has been prepared."
      );
    }

    await PasswordResetToken.deleteMany({ userId: user._id, usedAt: null });

    const { rawToken, tokenHash } = generateResetToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await PasswordResetToken.create({
      userId: user._id,
      tokenHash,
      expiresAt,
    });

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
      `${req.nextUrl.protocol}//${req.nextUrl.host}`;
    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    if (resendApiKey) {
      const from = process.env.EMAIL_FROM?.trim() || "PromptFlow <noreply@promptflow.app>";
      const mailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: "Reset your PromptFlow password",
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 32px; background: #09090b; color: #fafafa; border-radius: 12px;">
              <h2 style="margin: 0 0 12px;">Reset your password</h2>
              <p style="color: #a1a1aa; line-height: 1.6;">Click the button below to choose a new password for your PromptFlow account. This link expires in 1 hour.</p>
              <a href="${resetUrl}" style="display: inline-block; margin: 20px 0; padding: 12px 22px; background: #8b5cf6; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;">Reset Password</a>
              <p style="color: #71717a; font-size: 13px;">If you did not request this, you can safely ignore this email.</p>
            </div>
          `,
        }),
      });
      if (!mailRes.ok) {
        console.error("[PromptFlow] Failed to send reset email via Resend:", mailRes.status);
      }
    } else if (process.env.NODE_ENV !== "production") {
      console.info(`[PromptFlow DEV] Password reset URL for ${user.email}: ${resetUrl}`);
    }

    return ok(
      {
        sent: true,
        // Only expose reset URL in development when email provider is unset
        ...(process.env.NODE_ENV !== "production" && !resendApiKey ? { devResetUrl: resetUrl } : {}),
      },
      200,
      "If an account exists for that email, a password reset link has been prepared."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
