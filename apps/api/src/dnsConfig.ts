import { isIP } from "node:net";

/** Parse an explicit API-process DNS override. Node exposes no per-Mongoose SRV resolver. */
export function parseMongoDnsServers(value: string): string[] {
  const servers = value.split(",").map((server) => server.trim());
  if (servers.length === 0 || servers.some((server) => !server || isIP(server) === 0)) {
    throw new Error(
      "MONGODB_DNS_SERVERS must be a comma-separated list of DNS server IP addresses.",
    );
  }
  return [...new Set(servers)];
}
