import "./config.js";
import { createMcpApp } from "./app.js";
import { getMcpConfiguration } from "./config.js";

function start(): void {
  const { port, host } = getMcpConfiguration();
  const app = createMcpApp();
  const server = app.listen(port, host, () => {
    console.log(`Twiggy Genie MCP server listening on http://${host}:${port}/mcp`);
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received; shutting down MCP server`);
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

try {
  start();
} catch {
  console.error(
    "Failed to start MCP server. Check MCP_PORT, MCP_HOST, and COMMERCE_API_BASE_URL configuration.",
  );
  process.exit(1);
}
