import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/constants";
import { AppError } from "@/lib/api-response";
import { getSessionFromCookies, verifySessionToken, type SessionPayload } from "./session";

export async function getRequestSession(req?: NextRequest): Promise<SessionPayload | null> {
  if (req) {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
  }
  return getSessionFromCookies();
}

export async function requireAuth(req?: NextRequest): Promise<SessionPayload> {
  const session = await getRequestSession(req);
  if (!session) {
    throw new AppError("Authentication required. Please sign in.", 401, "UNAUTHORIZED");
  }
  return session;
}
