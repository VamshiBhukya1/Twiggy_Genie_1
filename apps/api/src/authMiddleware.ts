import type { NextFunction, Request, Response } from "express";
import { UserModel } from "@twiggy/database";
import type { UserPreferences, DeliveryAddress } from "@twiggy/database";
import { ApiError } from "./errors.js";
import { verifyAccessToken } from "./auth.js";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  preferences: UserPreferences;
  addresses: DeliveryAddress[];
  recommendationsUseOrderHistory?: boolean;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthenticatedUser;
  }
}

export async function optionalAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  const header = request.header("authorization");
  if (!header) {
    next();
    return;
  }
  await authenticate(request, header);
  next();
}

export async function requireAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  const header = request.header("authorization");
  if (!header) throw new ApiError(401, "AUTH_REQUIRED", "A bearer token is required.");
  await authenticate(request, header);
  next();
}

async function authenticate(request: Request, header: string): Promise<void> {
  const match = /^Bearer\s+([^\s]+)$/i.exec(header);
  if (!match)
    throw new ApiError(401, "INVALID_AUTHORIZATION", "Authorization must use a Bearer token.");
  const tokenIdentity = await verifyAccessToken(match[1]);
  const user = await UserModel.findById(tokenIdentity.userId);
  if (!user)
    throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
  if ((user.tokenVersion ?? 0) !== tokenIdentity.tokenVersion) {
    throw new ApiError(401, "TOKEN_REVOKED", "The bearer token has been revoked.");
  }
  request.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    preferences: user.preferences,
    addresses: user.addresses,
    recommendationsUseOrderHistory: user.get("recommendationsUseOrderHistory") as boolean | undefined,
  };
}
