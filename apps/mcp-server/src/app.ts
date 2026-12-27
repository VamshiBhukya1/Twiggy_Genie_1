import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { createCommerceMcpServer } from "./tools.js";
import { getMcpConfiguration } from "./config.js";

const userSchema = z
  .object({
    id: z.string(),
    preferences: z.object({
      diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
      allergens: z.array(z.string()),
      city: z.string(),
      budget: z.number(),
    }),
    addresses: z.array(
      z
        .object({
          label: z.string().optional(),
          street: z.string(),
          city: z.string(),
          state: z.string().optional(),
          postalCode: z.string().optional(),
          lat: z.number().finite().min(-90).max(90).optional(),
          lng: z.number().finite().min(-180).max(180).optional(),
        })
        .refine((address) => (address.lat === undefined) === (address.lng === undefined), {
          message: "Latitude and longitude must be supplied together.",
          path: ["lat"],
        }),
    ),
  })
  .passthrough();
type CommerceUser = z.infer<typeof userSchema>;

interface AuthContext {
  accessToken: string;
  user: CommerceUser;
}

interface SessionEntry {
  transport: StreamableHTTPServerTransport;
  userId: string;
  lastActivityAt: number;
  close: () => void;
}

export interface McpAppOptions {
  commerceApiBaseUrl?: string;
  host?: string;
  allowedHosts?: string[];
  allowedOrigins?: string[];
}

class HttpAuthError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const sessionLifetimeMs = 30 * 60 * 1000;

function parseUser(value: unknown): CommerceUser {
  const parsed = z.object({ user: userSchema }).safeParse(value);
  if (!parsed.success) {
    throw new HttpAuthError(
      503,
      "COMMERCE_API_UNAVAILABLE",
      "The Commerce API returned an invalid identity response.",
    );
  }
  return parsed.data.user;
}

async function authenticateToken(
  apiBaseUrl: URL,
  authorizationHeader: string | undefined,
): Promise<AuthContext> {
  const match = authorizationHeader ? /^Bearer\s+([^\s]+)$/i.exec(authorizationHeader) : null;
  if (!match) {
    throw new HttpAuthError(401, "AUTHENTICATION_REQUIRED", "Provide a valid Bearer token.");
  }

  let response: globalThis.Response;
  try {
    response = await fetch(new URL("api/auth/me", apiBaseUrl), {
      headers: { Authorization: `Bearer ${match[1]}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new HttpAuthError(
      503,
      "COMMERCE_API_UNAVAILABLE",
      "The Commerce API is currently unavailable.",
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new HttpAuthError(401, "INVALID_TOKEN", "The Bearer token is invalid or expired.");
  }
  if (!response.ok) {
    throw new HttpAuthError(
      503,
      "COMMERCE_API_UNAVAILABLE",
      "The Commerce API could not authenticate this request.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new HttpAuthError(
      503,
      "COMMERCE_API_UNAVAILABLE",
      "The Commerce API returned an invalid identity response.",
    );
  }
  return { accessToken: match[1], user: parseUser(payload) };
}

function sendHttpError(response: Response, error: HttpAuthError): void {
  if (error.status === 401) response.setHeader("WWW-Authenticate", "Bearer");
  response.status(error.status).json({ error: { code: error.code, message: error.message } });
}

function isInitializeRequest(body: unknown): boolean {
  return Boolean(
    body && typeof body === "object" && "method" in body && body.method === "initialize",
  );
}

export function createMcpApp(options: McpAppOptions = {}): express.Express {
  const configuration = getMcpConfiguration();
  const apiBaseUrl = new URL(options.commerceApiBaseUrl ?? configuration.commerceApiBaseUrl);
  const host = options.host ?? configuration.host;
  const allowedHosts = options.allowedHosts ?? configuration.allowedHosts;
  const allowedOrigins = options.allowedOrigins ?? configuration.allowedOrigins;
  const app = createMcpExpressApp({
    host,
    ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
  });
  const sessions = new Map<string, SessionEntry>();
  const authContexts = new WeakMap<Request, AuthContext>();
  const reapExpiredSessions = () => {
    const now = Date.now();
    for (const [sessionId, session] of sessions) {
      if (now - session.lastActivityAt > sessionLifetimeMs) {
        sessions.delete(sessionId);
        session.close();
      }
    }
  };
  const sessionReaper = setInterval(reapExpiredSessions, 60_000);
  sessionReaper.unref();

  app.disable("x-powered-by");
  app.use(helmet());
  app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "mcp-server", timestamp: new Date().toISOString() });
  });
  app.use(
    "/mcp",
    (request, response, next) => {
      const origin = request.header("origin");
      if (origin && !allowedOrigins.includes(origin)) {
        response
          .status(403)
          .json({ error: { code: "ORIGIN_NOT_ALLOWED", message: "This origin is not allowed." } });
        return;
      }
      next();
    },
    cors({
      origin: allowedOrigins,
      methods: ["GET", "POST", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Authorization",
        "Content-Type",
        "MCP-Protocol-Version",
        "Mcp-Session-Id",
        "Last-Event-Id",
      ],
      exposedHeaders: ["Mcp-Session-Id"],
    }),
  );
  app.use("/mcp", async (request, response, next) => {
    try {
      authContexts.set(
        request,
        await authenticateToken(apiBaseUrl, request.header("authorization")),
      );
      next();
    } catch (error) {
      if (error instanceof HttpAuthError) {
        sendHttpError(response, error);
        return;
      }
      response.status(503).json({
        error: {
          code: "COMMERCE_API_UNAVAILABLE",
          message: "The Commerce API is currently unavailable.",
        },
      });
    }
  });
  app.use("/mcp", express.json({ limit: "1mb" }));

  app.all("/mcp", async (request, response) => {
    const now = Date.now();
    reapExpiredSessions();

    const auth = authContexts.get(request);
    if (!auth) {
      response.status(401).json({
        error: { code: "AUTHENTICATION_REQUIRED", message: "Provide a valid Bearer token." },
      });
      return;
    }

    const sessionId = request.header("mcp-session-id");
    if (sessionId) {
      const session = sessions.get(sessionId);
      if (!session) {
        response
          .status(404)
          .json({ error: { code: "SESSION_NOT_FOUND", message: "MCP session was not found." } });
        return;
      }
      if (session.userId !== auth.user.id) {
        response.status(403).json({
          error: {
            code: "SESSION_USER_MISMATCH",
            message: "This MCP session belongs to another authenticated user.",
          },
        });
        return;
      }
      session.lastActivityAt = now;
      try {
        await session.transport.handleRequest(request, response, request.body);
      } catch {
        if (!response.headersSent) {
          response
            .status(500)
            .json({ error: { code: "MCP_REQUEST_FAILED", message: "The MCP request failed." } });
        }
      }
      return;
    }

    if (request.method !== "POST" || !isInitializeRequest(request.body)) {
      response.status(400).json({
        error: {
          code: "SESSION_REQUIRED",
          message: "Initialize an MCP session before sending requests.",
        },
      });
      return;
    }

    const server = createCommerceMcpServer(auth.accessToken, apiBaseUrl);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      const activeId = transport.sessionId;
      if (activeId) sessions.delete(activeId);
      void server.close();
    };
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (initializedId) => {
        sessions.set(initializedId, {
          transport,
          userId: auth.user.id,
          lastActivityAt: now,
          close,
        });
      },
      onsessionclosed: () => close(),
    });
    transport.onclose = close;

    try {
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch {
      close();
      if (!response.headersSent) {
        response.status(500).json({
          error: { code: "MCP_INITIALIZATION_FAILED", message: "MCP initialization failed." },
        });
      }
    }
  });

  app.use((error: unknown, request: Request, response: Response, _next: NextFunction) => {
    if (request.path !== "/mcp") {
      response.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "The request could not be processed." },
      });
      return;
    }
    const status =
      error && typeof error === "object" && "status" in error && error.status === 413 ? 413 : 400;
    response.status(status).json({
      error: {
        code: status === 413 ? "REQUEST_TOO_LARGE" : "INVALID_JSON",
        message:
          status === 413
            ? "The MCP request body is too large."
            : "The MCP request body is invalid.",
      },
    });
  });
  app.use((_request, response) => {
    response
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "The requested MCP route was not found." } });
  });
  return app;
}
