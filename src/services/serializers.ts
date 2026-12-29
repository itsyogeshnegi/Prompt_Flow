import type { Types } from "mongoose";
import { DEFAULT_PREFERENCES } from "@/lib/constants";
import type { FolderDTO, RecordingDTO, ScriptDTO, UserDTO, UserPreferencesDTO } from "@/types";

type IdLike = string | Types.ObjectId | { toString(): string };

function toIdString(id: IdLike): string {
  return typeof id === "string" ? id : id.toString();
}

function toIsoString(d: Date | string | undefined): string {
  if (!d) return new Date().toISOString();
  return typeof d === "string" ? d : d.toISOString();
}

interface UserLike {
  _id: IdLike;
  name: string;
  email: string;
  avatar?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface PreferencesLike {
  theme?: UserPreferencesDTO["theme"];
  fontSize?: number;
  scrollSpeed?: number;
  lineSpacing?: number;
  textWidth?: number;
  textAlign?: UserPreferencesDTO["textAlign"];
  mirrorMode?: boolean;
  highlightLine?: boolean;
  hideControlsWhileRecording?: boolean;
  voiceScrollEnabled?: boolean;
  preferredCamera?: UserPreferencesDTO["preferredCamera"];
  preferredResolution?: UserPreferencesDTO["preferredResolution"];
  preferredFps?: number;
  countdownDuration?: number;
  overlayOpacity?: number;
  overlayPosition?: UserPreferencesDTO["overlayPosition"];
  defaultLayout?: UserPreferencesDTO["defaultLayout"];
}

interface FolderLike {
  _id: IdLike;
  userId: IdLike;
  name: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface ScriptLike {
  _id: IdLike;
  userId: IdLike;
  title: string;
  content?: string;
  richContent?: string;
  folderId?: IdLike | null;
  isFavourite?: boolean;
  wordCount?: number;
  estimatedDuration?: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface RecordingLike {
  _id: IdLike;
  userId: IdLike;
  scriptId?: IdLike | null;
  title: string;
  fileUrl?: string | null;
  thumbnailUrl?: string | null;
  mimeType: string;
  duration?: number;
  fileSize?: number;
  width?: number;
  height?: number;
  createdAt: Date | string;
}

export function serializeUser(user: UserLike, preferences?: PreferencesLike | null): UserDTO {
  return {
    id: toIdString(user._id),
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? null,
    preferences: preferences ? serializePreferences(preferences) : undefined,
    createdAt: toIsoString(user.createdAt),
    updatedAt: toIsoString(user.updatedAt),
  };
}

export function serializePreferences(prefs: PreferencesLike): UserPreferencesDTO {
  return {
    theme: prefs.theme ?? DEFAULT_PREFERENCES.theme,
    fontSize: prefs.fontSize ?? DEFAULT_PREFERENCES.fontSize,
    scrollSpeed: prefs.scrollSpeed ?? DEFAULT_PREFERENCES.scrollSpeed,
    lineSpacing: prefs.lineSpacing ?? DEFAULT_PREFERENCES.lineSpacing,
    textWidth: prefs.textWidth ?? DEFAULT_PREFERENCES.textWidth,
    textAlign: prefs.textAlign ?? DEFAULT_PREFERENCES.textAlign,
    mirrorMode: prefs.mirrorMode ?? DEFAULT_PREFERENCES.mirrorMode,
    highlightLine: prefs.highlightLine ?? DEFAULT_PREFERENCES.highlightLine,
    hideControlsWhileRecording:
      prefs.hideControlsWhileRecording ?? DEFAULT_PREFERENCES.hideControlsWhileRecording,
    voiceScrollEnabled: prefs.voiceScrollEnabled ?? DEFAULT_PREFERENCES.voiceScrollEnabled,
    preferredCamera: prefs.preferredCamera ?? DEFAULT_PREFERENCES.preferredCamera,
    preferredResolution:
      prefs.preferredResolution ?? DEFAULT_PREFERENCES.preferredResolution,
    preferredFps: prefs.preferredFps ?? DEFAULT_PREFERENCES.preferredFps,
    countdownDuration: prefs.countdownDuration ?? DEFAULT_PREFERENCES.countdownDuration,
    overlayOpacity: prefs.overlayOpacity ?? DEFAULT_PREFERENCES.overlayOpacity,
    overlayPosition: prefs.overlayPosition ?? DEFAULT_PREFERENCES.overlayPosition,
    defaultLayout: prefs.defaultLayout ?? DEFAULT_PREFERENCES.defaultLayout,
  };
}

export function serializeFolder(folder: FolderLike, scriptCount?: number): FolderDTO {
  return {
    id: toIdString(folder._id),
    userId: toIdString(folder.userId),
    name: folder.name,
    scriptCount,
    createdAt: toIsoString(folder.createdAt),
    updatedAt: toIsoString(folder.updatedAt),
  };
}

export function serializeScript(script: ScriptLike): ScriptDTO {
  return {
    id: toIdString(script._id),
    userId: toIdString(script.userId),
    title: script.title,
    content: script.content ?? "",
    richContent: script.richContent || undefined,
    folderId: script.folderId ? toIdString(script.folderId) : null,
    isFavourite: Boolean(script.isFavourite),
    wordCount: script.wordCount ?? 0,
    estimatedDuration: script.estimatedDuration ?? 0,
    createdAt: toIsoString(script.createdAt),
    updatedAt: toIsoString(script.updatedAt),
    syncStatus: "synced",
  };
}

export function serializeRecording(recording: RecordingLike): RecordingDTO {
  return {
    id: toIdString(recording._id),
    userId: toIdString(recording.userId),
    scriptId: recording.scriptId ? toIdString(recording.scriptId) : null,
    title: recording.title,
    fileUrl: recording.fileUrl ?? null,
    thumbnailUrl: recording.thumbnailUrl ?? null,
    mimeType: recording.mimeType,
    duration: recording.duration ?? 0,
    fileSize: recording.fileSize ?? 0,
    storageType: recording.fileUrl ? "cloud" : "local",
    width: recording.width || undefined,
    height: recording.height || undefined,
    createdAt: toIsoString(recording.createdAt),
  };
}
