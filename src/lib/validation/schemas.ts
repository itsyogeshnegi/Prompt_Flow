import { z } from "zod";

export const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be 80 characters or fewer"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be 128 characters or fewer"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, "Invalid reset token"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be 128 characters or fewer"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  avatar: z.string().trim().url().max(500).nullable().optional(),
  currentPassword: z.string().min(1).optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

export const folderCreateSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(60, "Folder name is too long"),
});

export const folderUpdateSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(60, "Folder name is too long"),
});

export const scriptCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Title is too long"),
  content: z.string().max(200000, "Script content is too large").default(""),
  richContent: z.string().max(400000).optional(),
  folderId: z.string().trim().nullable().optional(),
  isFavourite: z.boolean().optional(),
  replaceScriptId: z.string().trim().optional(),
});

export const scriptUpdateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200).optional(),
  content: z.string().max(200000).optional(),
  richContent: z.string().max(400000).optional(),
  folderId: z.string().trim().nullable().optional(),
  isFavourite: z.boolean().optional(),
});

export const recordingCreateSchema = z.object({
  scriptId: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1, "Title is required").max(200),
  fileUrl: z.string().trim().url().max(1000).nullable().optional(),
  thumbnailUrl: z.string().trim().url().max(1000).nullable().optional(),
  mimeType: z.string().trim().min(1).max(120),
  duration: z.number().min(0).max(86400).default(0),
  fileSize: z.number().min(0).max(5 * 1024 * 1024 * 1024).default(0),
  width: z.number().int().min(0).max(10000).optional(),
  height: z.number().int().min(0).max(10000).optional(),
});

export const recordingUpdateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
});

export const preferencesUpdateSchema = z.object({
  theme: z.enum(["dark", "light", "system"]).optional(),
  fontSize: z.number().min(18).max(96).optional(),
  scrollSpeed: z.number().min(1).max(100).optional(),
  lineSpacing: z.number().min(1.0).max(2.6).optional(),
  textWidth: z.number().min(35).max(100).optional(),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  mirrorMode: z.boolean().optional(),
  highlightLine: z.boolean().optional(),
  hideControlsWhileRecording: z.boolean().optional(),
  voiceScrollEnabled: z.boolean().optional(),
  preferredCamera: z.enum(["user", "environment"]).optional(),
  preferredResolution: z.enum(["720p", "1080p", "4k", "auto"]).optional(),
  preferredFps: z.number().int().min(15).max(120).optional(),
  countdownDuration: z.number().int().min(0).max(15).optional(),
  overlayOpacity: z.number().min(0.1).max(1.0).optional(),
  overlayPosition: z.enum(["top", "center", "bottom"]).optional(),
  defaultLayout: z.enum(["overlay", "below", "teleprompter"]).optional(),
});

export const pushSubscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(2000),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().min(1).max(500),
      auth: z.string().min(1).max(500),
    }),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
});

export const uploadSignSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(120),
  fileSize: z.number().int().positive().max(500 * 1024 * 1024),
});
