import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function ok<T>(data: T, status = 200, message?: string) {
  const body: ApiSuccessResponse<T> = { success: true, data };
  if (message) body.message = message;
  return NextResponse.json(body, { status });
}

export function fail(
  error: string,
  status = 400,
  code?: string,
  details?: Record<string, string[] | undefined>
) {
  const body: ApiErrorResponse = { success: false, error };
  if (code) body.code = code;
  if (details) body.details = details;
  return NextResponse.json(body, { status });
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return fail(err.message, err.statusCode, err.code);
  }
  if (err instanceof ZodError) {
    const fieldErrors = err.flatten().fieldErrors as Record<string, string[] | undefined>;
    const firstMsg =
      err.issues[0]?.message || Object.values(fieldErrors).flat()[0] || "Invalid request data";
    return fail(firstMsg, 400, "VALIDATION_ERROR", fieldErrors);
  }
  if (err instanceof Error) {
    if (err.message.includes("MONGODB_URI is not configured")) {
      return fail(
        "Database is not configured. Set MONGODB_URI in your environment variables.",
        503,
        "DB_NOT_CONFIGURED"
      );
    }
    if (
      err.name === "MongooseServerSelectionError" ||
      err.name === "MongoNetworkError" ||
      err.name === "MongoServerSelectionError"
    ) {
      return fail(
        "Unable to connect to MongoDB Atlas. Check your connection string and network access.",
        503,
        "DB_UNAVAILABLE"
      );
    }
    // Mongo duplicate key
    const maybeMongoErr = err as Error & { code?: number };
    if (maybeMongoErr.code === 11000) {
      return fail("A record with that value already exists.", 409, "CONFLICT");
    }
    if (err.name === "CastError") {
      return fail("Invalid identifier format.", 400, "INVALID_ID");
    }
    console.error("[PromptFlow API Error]", err.message);
  } else {
    console.error("[PromptFlow API Error]", err);
  }
  return fail("An unexpected server error occurred.", 500, "INTERNAL_ERROR");
}
