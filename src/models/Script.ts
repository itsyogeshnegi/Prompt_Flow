import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IScript extends Document {
  userId: Types.ObjectId;
  title: string;
  content: string;
  richContent?: string;
  folderId: Types.ObjectId | null;
  isFavourite: boolean;
  wordCount: number;
  estimatedDuration: number;
  createdAt: Date;
  updatedAt: Date;
}

const ScriptSchema = new Schema<IScript>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, default: "", maxlength: 200000 },
    richContent: { type: String, default: "", maxlength: 400000 },
    folderId: { type: Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    isFavourite: { type: Boolean, default: false, index: true },
    wordCount: { type: Number, default: 0, min: 0 },
    estimatedDuration: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

ScriptSchema.index({ userId: 1, updatedAt: -1 });
ScriptSchema.index({ userId: 1, isFavourite: 1, updatedAt: -1 });
ScriptSchema.index({ userId: 1, title: "text", content: "text" });

export const Script: Model<IScript> =
  mongoose.models.Script || mongoose.model<IScript>("Script", ScriptSchema);
