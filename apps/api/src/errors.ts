import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof ApiError) {
    response.locals.errorCode = error.code;
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.locals.errorCode = "VALIDATION_ERROR";
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "The request is invalid.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    response.locals.errorCode = "DATA_VALIDATION_ERROR";
    console.error("Stored record validation failed", Object.keys(error.errors).join(", "));
    response.status(400).json({
      error: {
        code: "DATA_VALIDATION_ERROR",
        message: "The record could not be saved because one or more fields are invalid.",
        details: Object.keys(error.errors),
      },
    });
    return;
  }

  if (
    error instanceof SyntaxError &&
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 400
  ) {
    response.locals.errorCode = "INVALID_JSON";
    response.status(400).json({
      error: { code: "INVALID_JSON", message: "Request body must contain valid JSON." },
    });
    return;
  }

  if (isDuplicateKeyError(error)) {
    response.locals.errorCode = "CONFLICT";
    response.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with the supplied unique value already exists.",
      },
    });
    return;
  }

  response.locals.errorCode = "INTERNAL_ERROR";
  console.error(
    JSON.stringify({
      event: "api_unhandled_error",
      errorName: error instanceof Error ? error.name : "unknown",
    }),
  );
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred." },
  });
};

function isDuplicateKeyError(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
