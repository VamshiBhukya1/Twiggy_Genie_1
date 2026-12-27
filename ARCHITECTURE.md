# Twiggy Genie Architecture

## Workspace layout

```text
apps/
  web/          React + Vite frontend
  api/          Express REST API
  mcp-server/   Official TypeScript MCP server
packages/
  shared/       Types, Zod schemas, constants
  database/     MongoDB connection and data-access structure
dataset/        Supplied data import area
evals/          Automated evaluation area
tests/          Cross-workspace tests
```

## Runtime boundaries

The web application communicates with the REST API. The REST API owns persistent state, authentication, validation, and integration with MongoDB. Customer signup/login and profile updates persist credentials, preferences, and delivery addresses. Customer tokens are persisted by the frontend for refresh recovery; the separate evaluation-token endpoint remains available only for explicit evaluation workflows. Cart and order records are scoped to the authenticated user. The MCP server exposes MCP tools and delegates commerce operations to authenticated REST API endpoints.

Shared contracts live in `packages/shared` so applications do not duplicate public types. MongoDB setup lives in `packages/database`, but domain models and repositories will be added as business features are implemented.

## Environment

Application-specific environment variables are documented in `.env.example`. Secrets must only be supplied through environment variables and must not be committed.

## Phase 6 AI flow

`POST /api/chat` authenticates the user, loads or creates a MongoDB conversation, and invokes Gemini through `@google/genai`. Gemini can call the eight Commerce tools through an authenticated Streamable HTTP MCP client. Tool results are the only source of restaurant and dish recommendations. Each response returns actual tool-call inputs, statuses, and result summaries for the frontend activity panel. The API stores conversation history and never sends the Gemini key to the frontend.

Customer UI uses `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, and `PATCH /api/auth/me`; the Bearer token is persisted for refresh recovery and cleared on logout. Normal guest browsing and customer authentication never request an evaluation token; only the explicit evaluation workflow uses `POST /api/eval/token`. Guest preferences may be stored in session storage. MCP and Commerce calls use the active identity's token, so user preferences and ownership remain enforced by the API.

The chat workspace exposes API-backed cart quantity/removal, cart totals, order preview, explicit placement confirmation, tracking, and eligible cancellation. Orders above ₹2,000 require a separate second confirmation. The production-facing web app is not used to place test orders against the Atlas database; order lifecycle coverage runs against the isolated MongoDB test replica set.
