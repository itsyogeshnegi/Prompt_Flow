import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IRecording extends Document {
  userId: Types.ObjectId;
  scriptId: Types.ObjectId | null;
  title: string;
  fileUrl: string | null;
  thumbnailUrl: string | null;
  mimeType: string;
  duration: number;
  fileSize: number;
  width?: number;
  height?: number;
  createdAt: Date;
  updatedAt: Date;
}

const RecordingSchema = new Schema<IRecording>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    scriptId: { type: Schema.Types.ObjectId, ref: "Script", default: null, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    fileUrl: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    duration: { type: Number, default: 0, min: 0 },
    fileSize: { type: Number, default: 0, min: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
  },
  { timestamps: true }
);

RecordingSchema.index({ userId: 1, createdAt: -1 });

export const Recording: Model<IRecording> =
  mongoose.models.Recording || mongoose.model<IRecording>("Recording", RecordingSchema);
