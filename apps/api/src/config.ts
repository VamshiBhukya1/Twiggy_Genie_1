import dotenv from "dotenv";
import { setServers } from "node:dns";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMongoDnsServers } from "./dnsConfig.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../");
const apiEnvPath = resolve(projectRoot, "apps/api/.env");
const rootEnvPath = resolve(projectRoot, ".env");
const production = process.env.NODE_ENV === "production";
const inheritedMongoUri = Boolean(process.env.MONGODB_URI);
let mongoUriSource = inheritedMongoUri ? "process environment" : "not configured";

// Production receives secrets only from the host's environment, never local dotenv files.
if (!production) {
  const apiEnv = dotenv.config({ path: apiEnvPath, quiet: true });
  if (!inheritedMongoUri && apiEnv.parsed?.MONGODB_URI) mongoUriSource = "apps/api/.env";
  const rootEnv = dotenv.config({ path: rootEnvPath, quiet: true });
  if (!inheritedMongoUri && mongoUriSource === "not configured" && rootEnv.parsed?.MONGODB_URI) {
    mongoUriSource = "root .env";
  }
}

/** Source label only; never contains a URI or secret. */
export const getMongoUriSource = (): string =>
  process.env.MONGODB_URI ? mongoUriSource : "not configured";

const mongoDnsServers = process.env.MONGODB_DNS_SERVERS;
if (mongoDnsServers) {
  // Mongoose's SRV/TXT discovery uses Node's process-wide DNS resolver. This opt-in
  // backend setting is applied before Mongoose is imported/connected; it never affects Vite.
  setServers(parseMongoDnsServers(mongoDnsServers));
}

export function getMongoRetryDelayMs(): number {
  const value = Number(process.env.MONGODB_RETRY_DELAY_MS ?? 5000);
  if (!Number.isSafeInteger(value) || value < 1000 || value > 60000) {
    throw new Error("MONGODB_RETRY_DELAY_MS must be between 1000 and 60000 milliseconds.");
  }
  return value;
}

export function getMongoSelectionTimeoutMs(): number {
  const value = Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS ?? 10000);
  if (!Number.isSafeInteger(value) || value < 1000 || value > 120000) {
    throw new Error(
      "MONGODB_SERVER_SELECTION_TIMEOUT_MS must be between 1000 and 120000 milliseconds.",
    );
  }
  return value;
}
