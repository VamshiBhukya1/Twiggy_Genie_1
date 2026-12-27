import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify } from "jose";
import { ApiError } from "./errors.js";

const scrypt = promisify(scryptCallback);
const issuer = "twiggy-genie-api";
const audience = "twiggy-genie";

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < 32 ||
    /^(replace|change|your|example)[-_]/i.test(secret)
  ) {
    throw new ApiError(
      503,
      "AUTH_NOT_CONFIGURED",
      "JWT_SECRET must be configured with at least 32 characters.",
    );
  }
  return new TextEncoder().encode(secret);
}

function getTokenLifetime(): string {
  const lifetime = process.env.JWT_EXPIRES_IN || "7d";
  const match = /^(\d+)(s|m|h|d)$/.exec(lifetime);
  const duration = match ? Number(match[1]) : 0;
  const unitsInSeconds = { s: 1, m: 60, h: 3600, d: 86400 } as const;
  const seconds = match ? duration * unitsInSeconds[match[2] as keyof typeof unitsInSeconds] : 0;
  if (!Number.isSafeInteger(seconds) || seconds < 60 || seconds > 30 * 86400) {
    throw new ApiError(
      503,
      "AUTH_NOT_CONFIGURED",
      "JWT_EXPIRES_IN must be between 60 seconds and 30 days.",
    );
  }
  return lifetime;
}

export function assertJwtConfiguration(): void {
  getJwtSecret();
  getTokenLifetime();
}

export async function createAccessToken(userId: string, tokenVersion = 0): Promise<string> {
  return new SignJWT({ ver: tokenVersion })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(getTokenLifetime())
    .sign(getJwtSecret());
}

export async function verifyAccessToken(token: string): Promise<{ userId: string; tokenVersion: number }> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      issuer,
      audience,
      algorithms: ["HS256"],
    });
    if (!payload.sub) {
      throw new ApiError(401, "INVALID_TOKEN", "The bearer token is invalid.");
    }
    const tokenVersion = payload.ver === undefined ? 0 : payload.ver;
    if (typeof tokenVersion !== "number" || !Number.isSafeInteger(tokenVersion) || tokenVersion < 0) {
      throw new ApiError(401, "INVALID_TOKEN", "The bearer token is invalid.");
    }
    return { userId: payload.sub, tokenVersion };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, "INVALID_TOKEN", "The bearer token is invalid or expired.");
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, saltText, hashText] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltText || !hashText) return false;
  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(hashText, "base64url");
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(actual, expected);
}
