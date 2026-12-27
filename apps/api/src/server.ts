import { getMongoRetryDelayMs, getMongoSelectionTimeoutMs, getMongoUriSource } from "./config.js";
import { connectDatabase, disconnectDatabase } from "@twiggy/database";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 4000);
const mongoUri = process.env.MONGODB_URI;

type MongoErrorDetails = {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  cause?: unknown;
  reason?: unknown;
};

function safeMongoDiagnostics(error: unknown): string {
  let redact = (value: unknown) => String(value ?? "");
  if (mongoUri) {
    try {
      const parsed = new URL(mongoUri);
      const secrets = [
        mongoUri,
        parsed.username,
        parsed.password,
        decodeURIComponent(parsed.username),
        decodeURIComponent(parsed.password),
        parsed.hostname,
      ].filter(Boolean);
      redact = (value) => {
        let message = String(value ?? "");
        for (const secret of secrets) message = message.split(secret).join("[REDACTED]");
        return message;
      };
    } catch {
      redact = (value) =>
        String(value ?? "")
          .split(mongoUri)
          .join("[REDACTED]");
    }
  }

  const details = (value: unknown, depth = 0): Record<string, unknown> | null => {
    if (!value || typeof value !== "object" || depth > 3) return null;
    const item = value as MongoErrorDetails;
    const result: Record<string, unknown> = {
      name: typeof item.name === "string" ? item.name : undefined,
      code: typeof item.code === "string" || typeof item.code === "number" ? item.code : undefined,
      message: typeof item.message === "string" ? redact(item.message) : undefined,
    };
    if (item.cause && item.cause !== value) result.cause = details(item.cause, depth + 1);
    if (item.reason && typeof item.reason === "object") {
      const reason = item.reason as { type?: unknown; error?: unknown; servers?: unknown };
      result.topology = {
        type: typeof reason.type === "string" ? reason.type : undefined,
        error: details(reason.error, depth + 1),
        servers:
          reason.servers instanceof Map
            ? [...reason.servers.values()].map((server) => {
                const description = (
                  server as {
                    description?: {
                      type?: unknown;
                      state?: unknown;
                      error?: unknown;
                    };
                  }
                ).description;
                return {
                  address: "[REDACTED]",
                  type: description?.type,
                  state: description?.state,
                  error: details(description?.error, depth + 1),
                };
              })
            : undefined,
      };
    }
    return result;
  };

  return JSON.stringify(details(error));
}

async function start(): Promise<void> {
  const app = createApp();
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`Twiggy Genie API listening on port ${port}`);
  });
  let shuttingDown = false;

  const connectWithRetry = async () => {
    if (!mongoUri) {
      console.error(
        "MONGODB_URI is not configured. Database-backed API routes will return 503 until configured.",
      );
      return;
    }
    console.log(`MongoDB configured=${Boolean(mongoUri)} source=${getMongoUriSource()}.`);
    const retryDelayMs = getMongoRetryDelayMs();
    while (!shuttingDown) {
      try {
        await connectDatabase(mongoUri, {
          serverSelectionTimeoutMS: getMongoSelectionTimeoutMs(),
        });
        if (!shuttingDown) console.log("MongoDB connection established.");
        return;
      } catch (error) {
        if (shuttingDown) return;
        console.error(`MongoDB connection failed: ${safeMongoDiagnostics(error)}.`);
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  };
  void connectWithRetry().catch((error: unknown) => {
    console.error(`MongoDB connection monitor stopped: ${safeMongoDiagnostics(error)}.`);
  });

  const shutdown = async (signal: string) => {
    shuttingDown = true;
    console.log(`${signal} received; shutting down`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch(() => {
  console.error("Failed to start API due to an unexpected error.");
  process.exit(1);
});
