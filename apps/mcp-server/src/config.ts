import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../");
const production = process.env.NODE_ENV === "production";
if (!production) {
  dotenv.config({ path: resolve(projectRoot, "apps/mcp-server/.env"), quiet: true });
  dotenv.config({ path: resolve(projectRoot, "apps/api/.env"), quiet: true });
  dotenv.config({ path: resolve(projectRoot, ".env"), quiet: true });
}

export function getMcpConfiguration() {
  // Render supplies PORT in production. In local development, keep the MCP
  // server on MCP_PORT even when the API's PORT is also present in .env.
  const port = Number(
    production
      ? (process.env.PORT ?? process.env.MCP_PORT ?? 4001)
      : (process.env.MCP_PORT ?? process.env.PORT ?? 4001),
  );
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT or MCP_PORT must be an integer between 1 and 65535.");
  }

  const commerceApiBaseUrl = process.env.COMMERCE_API_BASE_URL;
  if (!commerceApiBaseUrl) {
    throw new Error("COMMERCE_API_BASE_URL is required to start the MCP server.");
  }
  const apiUrl = new URL(commerceApiBaseUrl);
  if (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") {
    throw new Error("COMMERCE_API_BASE_URL must use HTTP or HTTPS.");
  }
  if (
    apiUrl.pathname !== "/" ||
    apiUrl.username ||
    apiUrl.password ||
    apiUrl.search ||
    apiUrl.hash
  ) {
    throw new Error(
      "COMMERCE_API_BASE_URL must be an origin without credentials, path, query, or fragment.",
    );
  }
  const host = process.env.MCP_HOST ?? (production ? "0.0.0.0" : "127.0.0.1");
  const allowedHosts = (process.env.MCP_ALLOWED_HOSTS ?? process.env.RENDER_EXTERNAL_HOSTNAME ?? "")
    .split(",")
    .map((allowedHost) => allowedHost.trim())
    .filter(Boolean);
  if (!["127.0.0.1", "localhost", "::1"].includes(host) && allowedHosts.length === 0) {
    throw new Error("MCP_ALLOWED_HOSTS is required when MCP_HOST is not localhost.");
  }

  return {
    port,
    host,
    commerceApiBaseUrl: apiUrl.toString(),
    allowedHosts,
    allowedOrigins: (
      process.env.MCP_ALLOWED_ORIGINS ??
      (production ? "" : "http://localhost:6274,http://127.0.0.1:6274")
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}
