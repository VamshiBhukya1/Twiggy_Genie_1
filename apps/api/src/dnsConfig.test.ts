import { parseMongoDnsServers } from "./dnsConfig.js";

describe("MongoDB DNS server configuration", () => {
  it("accepts explicit IPv4 and IPv6 resolvers and removes duplicates", () => {
    expect(parseMongoDnsServers(" 8.8.8.8,1.1.1.1,8.8.8.8 ")).toEqual(["8.8.8.8", "1.1.1.1"]);
    expect(parseMongoDnsServers("2001:4860:4860::8888")).toEqual(["2001:4860:4860::8888"]);
  });

  it.each(["", "8.8.8.8,", "8.8.8.8,,1.1.1.1", "resolver.example"])(
    "rejects invalid DNS server list %s",
    (value) => {
      expect(() => parseMongoDnsServers(value)).toThrow("MONGODB_DNS_SERVERS");
    },
  );
});
