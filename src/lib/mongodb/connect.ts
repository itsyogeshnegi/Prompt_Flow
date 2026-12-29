import mongoose from "mongoose";

declare global {
  var __promptflowMongoose:
    | {
        conn: typeof mongoose | null;
        promise: Promise<typeof mongoose> | null;
      }
    | undefined;
}

const cached = globalThis.__promptflowMongoose ?? { conn: null, promise: null };
globalThis.__promptflowMongoose = cached;

const LOCAL_DEV_MONGODB_URI = "mongodb://127.0.0.1:27017/promptflow";

function resolveMongoUri(): string | null {
  const configured = process.env.MONGODB_URI?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") {
    return LOCAL_DEV_MONGODB_URI;
  }
  return null;
}

export function isMongoConfigured(): boolean {
  return Boolean(resolveMongoUri());
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  const uri = resolveMongoUri();
  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    mongoose.set("strictQuery", true);
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
      })
      .then((mongooseInstance) => mongooseInstance)
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  try {
    cached.conn = await cached.promise;
    return cached.conn;
  } catch (err) {
    cached.promise = null;
    throw err;
  }
}
