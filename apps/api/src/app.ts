import cors from "cors";
import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { getDatabaseStatus } from "@twiggy/database";
import type { HealthResponse } from "@twiggy/shared";
import { errorHandler, ApiError } from "./errors.js";
import apiRouter from "./routes.js";

export function createApp(): express.Express {
  const app = express();
  const corsOrigin =
    process.env.CORS_ORIGIN?.trim() ||
    (process.env.NODE_ENV === "production" ? undefined : "http://localhost:5173");
  if (!corsOrigin) {
    throw new Error("CORS_ORIGIN is required in production.");
  }

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const supplied = request.header("x-request-id")?.trim();
    const requestId =
      supplied && /^[A-Za-z0-9._:-]{1,100}$/.test(supplied) ? supplied : randomUUID();
    const startedAt = Date.now();
    response.locals.requestId = requestId;
    response.setHeader("x-request-id", requestId);
    response.on("finish", () => {
      if (request.path === "/api/health") return;
      console.info(
        JSON.stringify({
          event: "http_request_complete",
          requestId,
          method: request.method,
          route: request.route?.path ? `${request.baseUrl}${request.route.path}` : request.path,
          status: response.statusCode,
          durationMs: Date.now() - startedAt,
          userId: request.user?.id ?? null,
          conversationId:
            typeof request.body?.conversationId === "string" ? request.body.conversationId : null,
          errorCode: response.locals.errorCode ?? null,
        }),
      );
    });
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigin,
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_request, response) => {
    const database = getDatabaseStatus();
    const body: HealthResponse = {
      status: database === "connected" ? "ok" : "degraded",
      service: "api",
      timestamp: new Date().toISOString(),
      database,
    };
    response.status(200).json(body);
  });

  app.use("/api", (_request, _response, next) => {
    const database = getDatabaseStatus();
    if (database !== "connected") {
      next(
        new ApiError(
          503,
          database === "not-configured" ? "DATABASE_NOT_CONFIGURED" : "DATABASE_UNAVAILABLE",
          database === "not-configured"
            ? "MONGODB_URI is not configured. Set it in the local .env before using commerce endpoints."
            : "MongoDB is not connected. Retry when the database is available.",
        ),
      );
      return;
    }
    next();
  });
  app.use("/api", apiRouter);
  app.use((_request, _response, next) => {
    next(new ApiError(404, "NOT_FOUND", "The requested API route was not found."));
  });
  app.use(errorHandler);

  return app;
}
