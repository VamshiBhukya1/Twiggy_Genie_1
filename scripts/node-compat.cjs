/* eslint-disable no-undef, @typescript-eslint/no-require-imports */
// tsx uses process.geteuid() for its cache identity when available. Node 24 on
// some Windows hosts omits it and os.userInfo() can fail inside restricted hosts.
if (typeof process.geteuid !== "function") {
  process.geteuid = () => 0;
}
const shimPath = require("node:path").resolve(__filename);
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --require ${shimPath}`.trim();
