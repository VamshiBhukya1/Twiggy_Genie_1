import mongoose from "mongoose";
import type { ConnectOptions } from "mongoose";

let connectionAttempt: Promise<void> | null = null;

export function getDatabaseStatus(): "connected" | "disconnected" | "not-configured" {
  if (!process.env.MONGODB_URI) {
    return "not-configured";
  }

  if (mongoose.connection.readyState === 1) {
    return "connected";
  }

  return "disconnected";
}

export async function connectDatabase(uri: string, options: ConnectOptions = {}): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (!connectionAttempt) {
    connectionAttempt = mongoose
      .connect(uri, options)
      .then(() => undefined)
      .finally(() => {
        connectionAttempt = null;
      });
  }
  await connectionAttempt;
}

export async function disconnectDatabase(): Promise<void> {
  connectionAttempt = null;
  await mongoose.disconnect();
}
