export type ThemeMode = "dark" | "light" | "system";
export type TextAlignMode = "left" | "center" | "right";
export type CameraFacing = "user" | "environment";
export type RecordingLayout = "overlay" | "below" | "teleprompter";
export type ResolutionPreset = "720p" | "1080p" | "4k" | "auto";
export type SyncStatus = "synced" | "pending" | "offline" | "conflict" | "error";

export interface UserPreferencesDTO {
  theme: ThemeMode;
  fontSize: number; // px (20 - 80)
  scrollSpeed: number; // px/sec or relative 1-100
  lineSpacing: number; // unitless line-height (1.1 - 2.4)
  textWidth: number; // percentage (40 - 100)
  textAlign: TextAlignMode;
  mirrorMode: boolean;
  highlightLine: boolean;
  hideControlsWhileRecording: boolean;
  voiceScrollEnabled: boolean;
  preferredCamera: CameraFacing;
  preferredResolution: ResolutionPreset;
  preferredFps: number;
  countdownDuration: number; // seconds (0, 3, 5, 10)
  overlayOpacity: number; // 0.1 - 0.95
  overlayPosition: "top" | "center" | "bottom";
  defaultLayout: RecordingLayout;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  avatar?: string | null;
  preferences?: UserPreferencesDTO;
  createdAt: string;
  updatedAt: string;
}

export interface FolderDTO {
  id: string;
  userId: string;
  name: string;
  scriptCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptDTO {
  id: string;
  userId?: string;
  title: string;
  content: string;
  richContent?: string;
  folderId: string | null;
  isFavourite: boolean;
  wordCount: number;
  charCount?: number;
  estimatedDuration: number; // seconds
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
  localOnly?: boolean;
}

export interface RecordingDTO {
  id: string;
  userId?: string;
  scriptId: string | null;
  scriptTitle?: string;
  title: string;
  fileUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  duration: number; // seconds
  fileSize: number; // bytes
  storageType: "local" | "cloud";
  width?: number;
  height?: number;
  createdAt: string;
}

export interface LocalRecordingRecord {
  id: string;
  userId?: string;
  scriptId: string | null;
  scriptTitle?: string;
  title: string;
  blob: Blob;
  thumbnailBlob?: Blob | null;
  mimeType: string;
  duration: number;
  fileSize: number;
  width?: number;
  height?: number;
  cloudUrl?: string | null;
  createdAt: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: string;
  code?: string;
  details?: Record<string, string[] | undefined>;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
