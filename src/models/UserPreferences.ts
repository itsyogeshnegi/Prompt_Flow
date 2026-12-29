import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { DEFAULT_PREFERENCES } from "@/lib/constants";
import type { UserPreferencesDTO } from "@/types";

export interface IUserPreferences extends Document, UserPreferencesDTO {
  userId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UserPreferencesSchema = new Schema<IUserPreferences>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    theme: {
      type: String,
      enum: ["dark", "light", "system"],
      default: DEFAULT_PREFERENCES.theme,
    },
    fontSize: { type: Number, default: DEFAULT_PREFERENCES.fontSize, min: 18, max: 96 },
    scrollSpeed: { type: Number, default: DEFAULT_PREFERENCES.scrollSpeed, min: 1, max: 100 },
    lineSpacing: { type: Number, default: DEFAULT_PREFERENCES.lineSpacing, min: 1.0, max: 2.6 },
    textWidth: { type: Number, default: DEFAULT_PREFERENCES.textWidth, min: 35, max: 100 },
    textAlign: {
      type: String,
      enum: ["left", "center", "right"],
      default: DEFAULT_PREFERENCES.textAlign,
    },
    mirrorMode: { type: Boolean, default: DEFAULT_PREFERENCES.mirrorMode },
    highlightLine: { type: Boolean, default: DEFAULT_PREFERENCES.highlightLine },
    hideControlsWhileRecording: {
      type: Boolean,
      default: DEFAULT_PREFERENCES.hideControlsWhileRecording,
    },
    voiceScrollEnabled: { type: Boolean, default: DEFAULT_PREFERENCES.voiceScrollEnabled },
    preferredCamera: {
      type: String,
      enum: ["user", "environment"],
      default: DEFAULT_PREFERENCES.preferredCamera,
    },
    preferredResolution: {
      type: String,
      enum: ["720p", "1080p", "4k", "auto"],
      default: DEFAULT_PREFERENCES.preferredResolution,
    },
    preferredFps: { type: Number, default: DEFAULT_PREFERENCES.preferredFps, min: 15, max: 120 },
    countdownDuration: {
      type: Number,
      default: DEFAULT_PREFERENCES.countdownDuration,
      min: 0,
      max: 15,
    },
    overlayOpacity: { type: Number, default: DEFAULT_PREFERENCES.overlayOpacity, min: 0.1, max: 1 },
    overlayPosition: {
      type: String,
      enum: ["top", "center", "bottom"],
      default: DEFAULT_PREFERENCES.overlayPosition,
    },
    defaultLayout: {
      type: String,
      enum: ["overlay", "below", "teleprompter"],
      default: DEFAULT_PREFERENCES.defaultLayout,
    },
  },
  { timestamps: true }
);

export const UserPreferences: Model<IUserPreferences> =
  mongoose.models.UserPreferences ||
  mongoose.model<IUserPreferences>("UserPreferences", UserPreferencesSchema);
