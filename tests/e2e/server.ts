import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import {
  CartModel,
  connectDatabase,
  ConversationModel,
  DishModel,
  disconnectDatabase,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  UserModel,
} from "@twiggy/database";
import { createApp } from "../../apps/api/src/app.js";
import { importDatasetFromDirectory } from "../../apps/api/src/scripts/importDataset.js";

const apiPort = 4140;
const webPort = 4141;
const controlPort = 4142;
const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
const datasetDirectory = resolve(rootDirectory, "twiggy_genie_v1");

let database: MongoMemoryReplSet | undefined;
let apiServer: ReturnType<ReturnType<typeof createApp>["listen"]> | undefined;
let controlServer: ReturnType<typeof createServer> | undefined;
let viteProcess: ReturnType<typeof spawn> | undefined;
let stopping = false;

async function start(): Promise<void> {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = database.getUri("twiggy_frontend_e2e");
  process.env.JWT_SECRET = "isolated-playwright-test-secret-over-32-characters";
  process.env.JWT_EXPIRES_IN = "1h";
  process.env.CORS_ORIGIN = `http://127.0.0.1:${webPort}`;
  process.env.GEMINI_API_KEY = "";
  await connectDatabase(process.env.MONGODB_URI);
  await Promise.all([
    UserModel.init(),
    ConversationModel.init(),
    RestaurantModel.init(),
    DishModel.init(),
    CartModel.init(),
    OrderModel.init(),
    OrderConfirmationModel.init(),
  ]);
  await importDatasetFromDirectory(datasetDirectory);

  const api = createApp();
  apiServer = api.listen(apiPort, "127.0.0.1");
  await new Promise<void>((resolveListen, rejectListen) => {
    apiServer?.once("listening", resolveListen);
    apiServer?.once("error", rejectListen);
  });

  controlServer = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/reset") {
      response.writeHead(404).end();
      return;
    }
    await Promise.all([
      UserModel.deleteMany({}),
      ConversationModel.deleteMany({}),
      CartModel.deleteMany({}),
      OrderModel.deleteMany({}),
      OrderConfirmationModel.deleteMany({}),
    ]);
    response.writeHead(204).end();
  });
  controlServer.listen(controlPort, "127.0.0.1");
  await new Promise<void>((resolveListen, rejectListen) => {
    controlServer?.once("listening", resolveListen);
    controlServer?.once("error", rejectListen);
  });

  viteProcess = spawn(
    process.execPath,
    [resolve(rootDirectory, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"],
    {
      cwd: resolve(rootDirectory, "apps/web"),
      env: {
        ...process.env,
        VITE_API_BASE_URL: `http://127.0.0.1:${apiPort}`,
      },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  viteProcess.on("exit", (code) => {
    if (!stopping && code !== 0) void stop(code ?? 1);
  });
  process.stdout.write("Twiggy E2E API, isolated MongoDB, and Vite are ready.\n");
}

async function stop(exitCode = 0): Promise<void> {
  if (stopping) return;
  stopping = true;
  viteProcess?.kill();
  if (controlServer?.listening) {
    await new Promise<void>((resolveClose) => controlServer?.close(() => resolveClose()));
  }
  if (apiServer?.listening) {
    await new Promise<void>((resolveClose) => apiServer?.close(() => resolveClose()));
  }
  if (database) {
    await disconnectDatabase();
    await database.stop();
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
process.on("uncaughtException", (error) => {
  process.stderr.write(`Twiggy E2E harness failed: ${error.name}\n`);
  void stop(1);
});
process.on("unhandledRejection", () => {
  process.stderr.write("Twiggy E2E harness failed during startup.\n");
  void stop(1);
});

void start().catch((error: unknown) => {
  process.stderr.write(
    `Twiggy E2E harness failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"}\n`,
  );
  void stop(1);
});
