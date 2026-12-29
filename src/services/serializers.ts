import type { IFolder } from "@/models/Folder";
import type { IRecording } from "@/models/Recording";
import type { IScript } from "@/models/Script";
import type { IUser } from "@/models/User";
import type { IUserPreferences } from "@/models/UserPreferences";
import { DEFAULT_PREFERENCES } from "@/lib/constants";
import type { FolderDTO, RecordingDTO, ScriptDTO, UserDTO, UserPreferencesDTO } from "@/types";

export function serializeUser(user: IUser, preferences?: IUserPreferences | null): UserDTO {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? null,
    preferences: preferences ? serializePreferences(preferences) : undefined,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function serializePreferences(prefs: IUserPreferences): UserPreferencesDTO {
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

export function serializeFolder(folder: IFolder, scriptCount?: number): FolderDTO {
  return {
    id: folder._id.toString(),
    userId: folder.userId.toString(),
    name: folder.name,
    scriptCount,
    createdAt: folder.createdAt.toISOString(),
    updatedAt: folder.updatedAt.toISOString(),
  };
}

export function serializeScript(script: IScript): ScriptDTO {
  return {
    id: script._id.toString(),
    userId: script.userId.toString(),
    title: script.title,
    content: script.content,
    richContent: script.richContent || undefined,
    folderId: script.folderId ? script.folderId.toString() : null,
    isFavourite: Boolean(script.isFavourite),
    wordCount: script.wordCount,
    estimatedDuration: script.estimatedDuration,
    createdAt: script.createdAt.toISOString(),
    updatedAt: script.updatedAt.toISOString(),
    syncStatus: "synced",
  };
}

export function serializeRecording(recording: IRecording): RecordingDTO {
  return {
    id: recording._id.toString(),
    userId: recording.userId.toString(),
    scriptId: recording.scriptId ? recording.scriptId.toString() : null,
    title: recording.title,
    fileUrl: recording.fileUrl ?? null,
    thumbnailUrl: recording.thumbnailUrl ?? null,
    mimeType: recording.mimeType,
    duration: recording.duration,
    fileSize: recording.fileSize,
    storageType: recording.fileUrl ? "cloud" : "local",
    width: recording.width || undefined,
    height: recording.height || undefined,
    createdAt: recording.createdAt.toISOString(),
  };
}
