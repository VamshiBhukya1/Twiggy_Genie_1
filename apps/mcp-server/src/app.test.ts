import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { resolve } from "node:path";
import { SignJWT } from "jose";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import {
  CartModel,
  connectDatabase,
  DishModel,
  disconnectDatabase,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  UserModel,
} from "@twiggy/database";
import type { DishRecord, RestaurantRecord, UserPreferences } from "@twiggy/database";
import { createApp as createCommerceApiApp } from "../../api/src/app.js";
import { importDatasetFromDirectory } from "../../api/src/scripts/importDataset.js";
import { createMcpApp } from "./app.js";

jest.setTimeout(180_000);

interface DatasetIntent {
  id: number;
  profile: {
    diet: UserPreferences["diet"];
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    max_total?: number;
    confirm_before_order?: boolean;
    [key: string]: unknown;
  };
}

const datasetDirectory = resolve(process.cwd(), "..", "..", "twiggy_genie_v1");
const datasetIntents = JSON.parse(
  readFileSync(resolve(datasetDirectory, "intents.json"), "utf8"),
) as DatasetIntent[];

interface ToolData {
  [key: string]: unknown;
  restaurants?: Array<{
    id: string;
    name?: string;
    lat?: number;
    lng?: number;
    rating?: number;
    cuisine?: string;
    city?: string;
  }>;
  matching_dishes?: Array<{
    dishId?: string;
    price?: number;
    rating?: number;
    spiceLevel?: number;
    estimatedDeliveryMinutes?: number;
  }>;
  dishes?: Array<{
    id: string;
    veg_type?: "veg" | "egg" | "nonveg";
    jain_friendly?: boolean;
    allergens?: string[] | null;
    price?: number;
    available?: boolean;
  }>;
  items?: Array<{ id?: string; customization?: string }>;
  confirmationId?: string;
  order?: {
    id: string;
    status: string;
    total: number;
    items?: unknown[];
    statusHistory?: unknown[];
    cancellationReason?: string;
  };
  error?: { code: string; [key: string]: unknown };
}

let mongoServer: MongoMemoryReplSet;
let apiServer: Server;
let mcpServer: Server;
let apiBaseUrl: string;
let mcpUrl: string;
const clients: Array<{ client: Client; transport: StreamableHTTPClientTransport }> = [];
let originalMongoUri: string | undefined;
let originalJwtSecret: string | undefined;
let originalJwtExpiry: string | undefined;
let originalCommerceApiUrl: string | undefined;

async function evaluationToken(overrides: Partial<UserPreferences> = {}): Promise<string> {
  const response = await fetch(`${apiBaseUrl}api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: [],
      city: "Hyderabad",
      budget: 100_000,
      ...overrides,
    }),
  });
  expect(response.status).toBe(201);
  const payload = (await response.json()) as { token: string };
  return payload.token;
}

async function openRestaurantAndVegetarianDish(): Promise<{
  restaurant: RestaurantRecord;
  dish: DishRecord;
}> {
  const restaurants = await RestaurantModel.find({ is_open: true }).sort({ id: 1 }).lean().exec();
  const dishes = await DishModel.find({
    restaurant_id: { $in: restaurants.map((restaurant) => restaurant.id) },
    veg_type: "veg",
    available: true,
  })
    .sort({ price: 1 })
    .lean()
    .exec();
  const dish = dishes[0];
  if (!dish)
    throw new Error("The official dataset has no available vegetarian dish at an open restaurant.");
  const restaurant = restaurants.find((entry) => entry.id === dish.restaurant_id);
  if (!restaurant)
    throw new Error("The vegetarian dish's restaurant is missing from the source dataset.");
  return { restaurant, dish };
}

async function connectMcp(token: string): Promise<{
  client: Client;
  transport: StreamableHTTPClientTransport;
}> {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client(
    { name: "twiggy-genie-integration-test", version: "1.0.0" },
    { capabilities: {} },
  );
  try {
    await client.connect(transport);
  } catch (error) {
    await transport.close().catch(() => undefined);
    throw error;
  }
  const connected = { client, transport };
  clients.push(connected);
  return connected;
}

async function callTool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args }, CallToolResultSchema);
  if (!("content" in result) || !Array.isArray(result.content)) {
    throw new Error(`${name} returned a task result instead of a tool result.`);
  }
  const text = result.content.find(
    (entry: unknown): entry is { type: "text"; text: string } =>
      entry !== null &&
      typeof entry === "object" &&
      "type" in entry &&
      entry.type === "text" &&
      "text" in entry &&
      typeof entry.text === "string",
  );
  if (!text) throw new Error(`${name} did not return a text result.`);
  let data: ToolData;
  try {
    data = JSON.parse(text.text) as ToolData;
  } catch {
    throw new Error(text.text);
  }
  return { result: { isError: "isError" in result && result.isError === true }, data };
}

function requireString(value: string | undefined): string {
  if (!value) throw new Error("Expected a confirmation ID.");
  return value;
}

function requireOrder(value: ToolData["order"]): NonNullable<ToolData["order"]> {
  if (!value) throw new Error("Expected an order payload.");
  return value;
}

function normalizeAllergen(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/s$/, "");
}

function dishMatchesDiet(
  dish: NonNullable<ToolData["dishes"]>[number],
  diet: UserPreferences["diet"],
): boolean {
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly === true;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

async function addToCart(
  client: Client,
  restaurant: RestaurantRecord,
  dish: DishRecord,
  quantity = 1,
) {
  return callTool(client, "add_to_cart", {
    restaurant_id: restaurant.id,
    dish_id: dish.id,
    quantity,
  });
}

async function savePreviewAddress(
  token: string,
  city: string,
  coordinates?: { lat: number; lng: number } | null,
) {
  const identityResponse = await fetch(`${apiBaseUrl}api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const identity = (await identityResponse.json()) as {
    user: { name: string; preferences: UserPreferences };
  };
  const profileResponse = await fetch(`${apiBaseUrl}api/auth/me`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: identity.user.name,
      preferences: identity.user.preferences,
      addresses: [
        {
          label: "default",
          street: "User selected delivery location",
          city,
          state: "Telangana",
          postalCode: "500001",
          ...(coordinates === undefined ? { lat: 17.385, lng: 78.4867 } : (coordinates ?? {})),
        },
      ],
    }),
  });
  if (!profileResponse.ok) throw new Error("Could not save the MCP preview test address.");
}

async function previewOrder(client: Client, restaurant: RestaurantRecord, token: string) {
  await savePreviewAddress(token, restaurant.city);
  return callTool(client, "preview_order", {});
}

beforeAll(async () => {
  originalMongoUri = process.env.MONGODB_URI;
  originalJwtSecret = process.env.JWT_SECRET;
  originalJwtExpiry = process.env.JWT_EXPIRES_IN;
  originalCommerceApiUrl = process.env.COMMERCE_API_BASE_URL;
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = mongoServer.getUri("twiggy_genie");
  process.env.JWT_SECRET = "test-only-secret-that-is-long-enough-for-hs256";
  process.env.JWT_EXPIRES_IN = "1h";
  await connectDatabase(process.env.MONGODB_URI);
  await Promise.all([
    UserModel.init(),
    RestaurantModel.init(),
    DishModel.init(),
    CartModel.init(),
    OrderModel.init(),
    OrderConfirmationModel.init(),
  ]);
  await importDatasetFromDirectory(datasetDirectory);

  apiServer = createCommerceApiApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolveReady, reject) => {
    apiServer.once("listening", resolveReady);
    apiServer.once("error", reject);
  });
  const apiAddress = apiServer.address() as AddressInfo;
  apiBaseUrl = `http://127.0.0.1:${apiAddress.port}/`;
  process.env.COMMERCE_API_BASE_URL = apiBaseUrl;

  mcpServer = createMcpApp({ commerceApiBaseUrl: apiBaseUrl }).listen(0, "127.0.0.1");
  await new Promise<void>((resolveReady, reject) => {
    mcpServer.once("listening", resolveReady);
    mcpServer.once("error", reject);
  });
  const mcpAddress = mcpServer.address() as AddressInfo;
  mcpUrl = `http://127.0.0.1:${mcpAddress.port}/mcp`;
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    CartModel.deleteMany({}),
    OrderModel.deleteMany({}),
    OrderConfirmationModel.deleteMany({}),
  ]);
});

afterEach(async () => {
  const openClients = clients.splice(0, clients.length);
  await Promise.all(openClients.map(async ({ client }) => client.close().catch(() => undefined)));
});

afterAll(async () => {
  await disconnectDatabase();
  await Promise.all([
    new Promise<void>((resolveClose) => apiServer.close(() => resolveClose())),
    new Promise<void>((resolveClose) => mcpServer.close(() => resolveClose())),
  ]);
  await mongoServer.stop();
  if (originalMongoUri === undefined) delete process.env.MONGODB_URI;
  else process.env.MONGODB_URI = originalMongoUri;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalJwtExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
  else process.env.JWT_EXPIRES_IN = originalJwtExpiry;
  if (originalCommerceApiUrl === undefined) delete process.env.COMMERCE_API_BASE_URL;
  else process.env.COMMERCE_API_BASE_URL = originalCommerceApiUrl;
});

describe("authenticated Streamable HTTP MCP server", () => {
  it("reports MCP server health without requiring a Commerce API token", async () => {
    const response = await fetch(`${mcpUrl.replace(/\/mcp$/, "")}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", service: "mcp-server" });
  });

  it("returns exact spicy, price and delivery ETA dish matches over Streamable HTTP", async () => {
    const restaurant = await RestaurantModel.findOne({ id: "R004" }).lean().exec();
    const spicyDish = await DishModel.findOne({ id: "D0079", restaurant_id: "R004" }).lean().exec();
    const mildDish = await DishModel.findOne({ id: "D0080", restaurant_id: "R004" }).lean().exec();
    if (!restaurant || !spicyDish || !mildDish)
      throw new Error("Expected official R004 search fixtures.");
    const token = await evaluationToken({ city: restaurant.city, diet: "veg", budget: 100_000 });
    await savePreviewAddress(token, restaurant.city, { lat: restaurant.lat, lng: restaurant.lng });
    const { client } = await connectMcp(token);
    const raw = await client.callTool(
      {
        name: "search_restaurants",
        arguments: { min_spice_level: 3, price_below: 300, max_eta: 30, open_now: true },
      },
      CallToolResultSchema,
    );
    expect(raw.isError).not.toBe(true);
    expect(raw.structuredContent).toMatchObject({
      matching_constraints: { min_spice_level: 3, price_below: 300, max_eta: 30 },
    });
    expect(Array.isArray(raw.content)).toBe(true);
    const rawContent = raw.content as Array<{ type: string; text?: string }>;
    const text = rawContent.find((item) => item.type === "text");
    if (!text || text.type !== "text") throw new Error("Expected MCP text content.");
    const textData = JSON.parse(text.text ?? "{}") as ToolData;
    const matches =
      (raw.structuredContent as { matching_dishes: ToolData["matching_dishes"] }).matching_dishes ??
      [];
    expect(matches.some((dish) => dish.dishId === spicyDish.id)).toBe(true);
    expect(matches.every((dish) => typeof dish.price === "number" && dish.price < 300)).toBe(true);
    expect(
      matches.every((dish) => typeof dish.spiceLevel === "number" && dish.spiceLevel >= 3),
    ).toBe(true);
    expect(
      matches.every(
        (dish) =>
          typeof dish.estimatedDeliveryMinutes === "number" && dish.estimatedDeliveryMinutes <= 30,
      ),
    ).toBe(true);
    expect(matches.some((dish) => dish.dishId === mildDish.id)).toBe(false);
    expect(textData.matching_dishes).toEqual(matches);

    const specificDish = await callTool(client, "search_dishes", { dish_name: "chicken biryani" });
    expect(specificDish.result.isError).toBe(false);
    expect(specificDish.data).toMatchObject({
      success: false,
      error: {
        code: "DIET_CONFLICT",
        message: "Chicken Biryani conflicts with your saved vegetarian diet.",
      },
      results: [],
    });

    const generalRestaurants = await callTool(client, "search_restaurants", {});
    expect(generalRestaurants.result.isError).toBe(false);
    expect(generalRestaurants.data.total).toBeGreaterThan(0);
    const generalRestaurantList = generalRestaurants.data.restaurants ?? [];
    expect(generalRestaurantList).toHaveLength(5);
    expect(generalRestaurantList.map((restaurant) => restaurant.rating ?? 0)).toEqual(
      [...generalRestaurantList]
        .map((restaurant) => restaurant.rating ?? 0)
        .sort((left, right) => right - left),
    );

    const strictPrice = await callTool(client, "search_restaurants", {
      max_price: 100_000,
      price_below: 300,
    });
    expect(strictPrice.data.matching_dishes?.length).toBeGreaterThan(0);
    expect(strictPrice.data.matching_dishes?.length).toBeLessThanOrEqual(5);
    expect(strictPrice.data.matching_dishes?.map((dish) => dish.rating ?? 0)).toEqual(
      [...(strictPrice.data.matching_dishes ?? [])]
        .map((dish) => dish.rating ?? 0)
        .sort((left, right) => right - left),
    );
    expect(strictPrice.data.matching_dishes?.some((dish) => dish.dishId === mildDish.id)).toBe(
      false,
    );
    expect(strictPrice.data.matching_dishes?.every((dish) => (dish.price ?? 0) < 300)).toBe(true);
    const strictEta = await callTool(client, "search_restaurants", {
      max_price: 100_000,
      max_eta: 20,
    });
    expect(strictEta.data.matching_dishes?.some((dish) => dish.dishId === "D0076")).toBe(false);
    expect(
      strictEta.data.matching_dishes?.every((dish) => (dish.estimatedDeliveryMinutes ?? 999) <= 20),
    ).toBe(true);
    const noMatches = await callTool(client, "search_restaurants", {
      city: "No Such Dataset City",
      min_spice_level: 5,
      price_below: 1,
    });
    expect(noMatches.result.isError).toBe(false);
    expect(noMatches.data.restaurants).toEqual([]);
    expect(noMatches.data.matching_dishes).toEqual([]);
  });

  it("returns parseable track_order errors for invalid, missing, unauthorized and failed API requests", async () => {
    const token = await evaluationToken();
    const { client } = await connectMcp(token);
    const parseError = (content: unknown) => {
      const blocks = content as Array<{ type: string; text?: string }>;
      const text = blocks.find((block) => block.type === "text")?.text;
      if (!text) throw new Error("Track error did not contain MCP text content.");
      return JSON.parse(text) as Record<string, unknown>;
    };

    const invalid = await client.callTool(
      { name: "track_order", arguments: { order_id: "not-an-object-id" } },
      CallToolResultSchema,
    );
    expect(invalid.isError).toBe(true);
    expect(invalid.structuredContent).toMatchObject({
      success: false,
      error: { code: "INVALID_ORDER_ID" },
    });
    expect(parseError(invalid.content)).toMatchObject({
      success: false,
      error: { code: "INVALID_ORDER_ID" },
    });

    const missing = await client.callTool(
      { name: "track_order", arguments: { order_id: "000000000000000000000000" } },
      CallToolResultSchema,
    );
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({
      success: false,
      error: { code: "ORDER_NOT_FOUND" },
    });
    expect(parseError(missing.content)).toMatchObject({
      success: false,
      error: { code: "ORDER_NOT_FOUND" },
    });

    const originalFetch = globalThis.fetch;
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (/\/api\/orders\/[a-f\d]{24}/i.test(String(input))) {
        return new Response(
          JSON.stringify({
            error: { code: "DATABASE_ERROR", message: "simulated database failure" },
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return originalFetch(input, init);
    });
    try {
      const failed = await client.callTool(
        { name: "track_order", arguments: { order_id: "111111111111111111111111" } },
        CallToolResultSchema,
      );
      expect(failed.isError).toBe(true);
      expect(failed.structuredContent).toMatchObject({
        success: false,
        error: { code: "DATABASE_ERROR" },
      });
      expect(parseError(failed.content)).toMatchObject({
        success: false,
        error: { code: "DATABASE_ERROR" },
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("returns structured delivery-location and authentication errors for ETA searches", async () => {
    const restaurant = await RestaurantModel.findOne({ id: "R004" }).lean().exec();
    if (!restaurant) throw new Error("Expected official R004 search fixture.");
    const token = await evaluationToken({ city: restaurant.city });
    await savePreviewAddress(token, restaurant.city, null);
    const { client } = await connectMcp(token);
    const missingLocation = await client.callTool(
      { name: "search_restaurants", arguments: { max_eta: 30 } },
      CallToolResultSchema,
    );
    expect(missingLocation.isError).toBe(true);
    const missingContent = missingLocation.content as Array<{ type: string; text?: string }>;
    expect(
      JSON.parse(missingContent.find((item) => item.type === "text")?.text ?? "{}"),
    ).toMatchObject({ error: { code: "DELIVERY_LOCATION_REQUIRED" } });

    await expect(connectMcp("invalid-token")).rejects.toThrow(/INVALID_TOKEN|invalid or expired/i);
  });

  it("exposes personalized recommendations directly without a caller-supplied user ID", async () => {
    const token = await evaluationToken({ city: "Hyderabad", diet: "veg", allergens: ["peanuts"] });
    const { client } = await connectMcp(token);
    const tools = await client.listTools();
    expect(tools.tools.some((tool) => tool.name === "get_personalized_recommendations")).toBe(true);
    const recommendations = await callTool(client, "get_personalized_recommendations", {
      limit: 4,
    });
    expect(recommendations.result.isError).toBe(false);
    expect(recommendations.data).toMatchObject({
      personalized: true,
      city: "Hyderabad",
      orderHistoryUsed: true,
    });
    expect(recommendations.data.scoring).toBeDefined();
    expect(Array.isArray(recommendations.data.dishes)).toBe(true);
    const spoofed = await client.callTool({
      name: "get_personalized_recommendations",
      arguments: { user_id: "someone-else" },
    });
    expect(spoofed.isError).toBe(true);
  });

  it("uses only the authenticated user's saved delivery location for direct MCP previews", async () => {
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const token = await evaluationToken({ city: restaurant.city });
    const { client } = await connectMcp(token);
    await addToCart(client, restaurant, dish);
    const missing = await callTool(client, "preview_order");
    expect(missing.result.isError).toBe(true);
    expect(missing.data.error?.code).toBe("DELIVERY_LOCATION_REQUIRED");
    expect(missing.data.error?.message).toBe(
      "Add a delivery address before previewing your order. You can select its map pin in Cart.",
    );

    await savePreviewAddress(token, restaurant.city);
    const spoofed = await client.callTool({
      name: "preview_order",
      arguments: {
        delivery_address: { street: "Other user's address", city: "Delhi", lat: 0, lng: 0 },
      },
    });
    expect(spoofed.isError).toBe(true);
    const saved = await callTool(client, "preview_order");
    expect(saved.result.isError).toBe(false);
    expect(saved.data.deliveryAddress).toMatchObject({ lat: 17.385, lng: 78.4867 });
  });

  it("exposes and executes all eight Commerce tools using the official MCP client", async () => {
    const token = await evaluationToken();
    const { client } = await connectMcp(token);
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
      ]),
    );
    const missingOutputSchemas = names.filter(
      (name) =>
        name !== "server_status" && !listed.tools.find((tool) => tool.name === name)?.outputSchema,
    );
    expect(missingOutputSchemas).toEqual([]);

    const invalidQuantity = await client.callTool({
      name: "add_to_cart",
      arguments: { restaurant_id: "R001", dish_id: "D0001", quantity: 0 },
    });
    expect("isError" in invalidQuantity && invalidQuantity.isError).toBe(true);
    const invalidId = await client.callTool({
      name: "get_menu",
      arguments: { restaurant_id: "not-a-restaurant" },
    });
    expect("isError" in invalidId && invalidId.isError).toBe(true);
    const unknownArgument = await client.callTool({
      name: "view_cart",
      arguments: { userId: "somebody-else" },
    });
    expect("isError" in unknownArgument && unknownArgument.isError).toBe(true);

    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const search = await callTool(client, "search_restaurants", {
      city: restaurant.city,
      diet: "veg",
      budget: 100_000,
      rating: 0,
      query: restaurant.name,
    });
    expect(search.result.isError).not.toBe(true);
    expect(search.data.restaurants?.some((entry) => entry.id === restaurant.id)).toBe(true);

    const menu = await callTool(client, "get_menu", {
      restaurant_id: restaurant.id,
      diet: "veg",
    });
    expect(menu.result.isError).not.toBe(true);
    expect(menu.data.dishes?.some((entry) => entry.id === dish.id)).toBe(true);

    const add = await callTool(client, "add_to_cart", {
      restaurant_id: restaurant.id,
      dish_id: dish.id,
      quantity: 1,
      customization: "No cutlery, please.",
    });
    expect(add.result.isError).not.toBe(true);
    const customizedLine = await callTool(client, "add_to_cart", {
      restaurant_id: restaurant.id,
      dish_id: dish.id,
      quantity: 1,
      customization: "Extra napkins, please.",
    });
    expect(customizedLine.result.isError).not.toBe(true);

    const cart = await callTool(client, "view_cart");
    expect(cart.data).toMatchObject({
      restaurantId: restaurant.id,
      subtotal: dish.price * 2,
      deliveryFee: 0,
      taxes: 0,
      total: dish.price * 2,
    });
    expect(cart.data.items?.[0].customization).toBe("No cutlery, please.");
    expect(cart.data.items?.[1].customization).toBe("Extra napkins, please.");

    const preview = await previewOrder(client, restaurant, token);
    expect(preview.result.isError).not.toBe(true);
    const confirmationId = requireString(preview.data.confirmationId);
    expect(confirmationId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await OrderModel.countDocuments()).toBe(0);
    const savedConfirmation = await OrderConfirmationModel.findOne({
      userId: (await UserModel.findOne({ isEvaluationUser: true }))?._id,
    }).select("+tokenHash");
    expect(savedConfirmation?.tokenHash).toBe(
      createHash("sha256").update(confirmationId).digest("hex"),
    );
    expect(savedConfirmation?.tokenHash).not.toBe(confirmationId);

    const placed = await callTool(client, "place_order", {
      confirmation_id: confirmationId,
      confirmed: true,
    });
    expect(placed.result.isError).not.toBe(true);
    const placedOrder = requireOrder(placed.data.order);
    expect(placedOrder.status).toBe("PLACED");

    const tracked = await callTool(client, "track_order", { order_id: placedOrder.id });
    expect(tracked.result.isError).not.toBe(true);
    expect(tracked.data).toMatchObject({
      success: true,
      order: {
        orderId: placedOrder.id,
        status: "PLACED",
        restaurantName: restaurant.name,
        total: placedOrder.total,
      },
    });
    expect(tracked.data.order?.items).toHaveLength(2);
    expect(tracked.data.order?.statusHistory).toEqual(expect.any(Array));

    for (const status of ["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]) {
      await OrderModel.updateOne(
        { _id: placedOrder.id },
        { $set: { status, statusHistory: [{ status, at: new Date().toISOString() }] } },
      );
      const lifecycle = await client.callTool(
        { name: "track_order", arguments: { order_id: placedOrder.id } },
        CallToolResultSchema,
      );
      expect(lifecycle.isError).not.toBe(true);
      expect(lifecycle.structuredContent).toMatchObject({ success: true, order: { status } });
    }
    await OrderModel.updateOne(
      { _id: placedOrder.id },
      {
        $set: {
          status: "PLACED",
          statusHistory: [{ status: "PLACED", at: new Date().toISOString() }],
        },
      },
    );

    const cancelled = await callTool(client, "cancel_order", {
      order_id: placedOrder.id,
      reason: "Changed my mind.",
    });
    expect(cancelled.result.isError).not.toBe(true);
    expect(requireOrder(cancelled.data.order).status).toBe("CANCELLED");
    expect(cancelled.data.order?.["cancellationReason"]).toBe("Changed my mind.");
  });

  it("accepts the required evaluation profile and uses its token with dataset IDs through MCP", async () => {
    const token = await evaluationToken({
      diet: "veg",
      allergens: [],
      city: "Hyderabad",
      budget: 500,
    });
    const { client } = await connectMcp(token);
    const menu = await callTool(client, "get_menu", {
      restaurant_id: "R001",
      diet: "veg",
      max_price: 500,
    });
    expect(menu.result.isError).not.toBe(true);
    expect(menu.data.dishes?.some((dish) => dish.id === "D0001")).toBe(true);

    const add = await callTool(client, "add_to_cart", {
      restaurant_id: "R001",
      dish_id: "D0001",
      quantity: 1,
    });
    expect(add.result.isError).not.toBe(true);
    const cart = await callTool(client, "view_cart");
    expect(cart.data.items).toHaveLength(1);
    expect(cart.data.subtotal).toBe(343);
  });

  it("removes the selected owned cart line through the existing add_to_cart tool", async () => {
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const { client } = await connectMcp(await evaluationToken({ city: restaurant.city }));
    const added = await addToCart(client, restaurant, dish, 2);
    expect(added.result.isError).not.toBe(true);
    const cart = await callTool(client, "view_cart");
    const itemId = cart.data.items?.[0]?.id;
    if (typeof itemId !== "string") throw new Error("Expected an owned cart item ID.");

    const removed = await callTool(client, "add_to_cart", { remove_item_id: itemId });
    expect(removed.result.isError).not.toBe(true);
    const emptyCart = await callTool(client, "view_cart");
    expect(emptyCart.data.items).toEqual([]);
  });

  it("applies the supplied dietary, allergen and budget expectations across all 40 dataset intents", async () => {
    expect(datasetIntents).toHaveLength(40);
    let verifiedMenus = 0;
    let confirmedOrderPreviews = 0;
    let unverifiedAllergyProfilesBlocked = 0;

    for (const intent of datasetIntents) {
      const profileBudget = intent.profile.budget ?? 500;
      const requestBudget = Math.min(intent.expect.max_total ?? profileBudget, profileBudget);
      const token = await evaluationToken({
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        budget: profileBudget,
      });
      const { client } = await connectMcp(token);
      const search = await callTool(client, "search_restaurants", {
        city: intent.profile.city,
        diet: intent.profile.diet,
        budget: requestBudget,
        ...(intent.id === 6 ? { query: "Spice House 7" } : {}),
      });
      expect(search.result.isError).not.toBe(true);

      const restaurant = search.data.restaurants?.[0];
      if (!restaurant) {
        if (intent.profile.allergens.length > 0) unverifiedAllergyProfilesBlocked += 1;
        continue;
      }

      const menu = await callTool(client, "get_menu", {
        restaurant_id: restaurant.id,
        diet: intent.profile.diet,
        max_price: requestBudget,
      });
      expect(menu.result.isError).not.toBe(true);
      verifiedMenus += 1;
      const dishes = menu.data.dishes ?? [];
      if (intent.profile.allergens.length > 0) {
        expect(dishes).toEqual([]);
        if (dishes.length === 0) unverifiedAllergyProfilesBlocked += 1;
      }
      const expectedAllergen = intent.expect.no_allergen;
      for (const dish of dishes) {
        expect(dishMatchesDiet(dish, intent.profile.diet)).toBe(true);
        if (dish.price !== undefined) expect(dish.price).toBeLessThanOrEqual(requestBudget);
        const restrictedAllergens = [
          ...intent.profile.allergens,
          ...(typeof expectedAllergen === "string" ? [expectedAllergen] : []),
        ];
        if (restrictedAllergens.length > 0) {
          expect(Array.isArray(dish.allergens)).toBe(true);
          const dishAllergens = new Set((dish.allergens ?? []).map(normalizeAllergen));
          for (const allergen of restrictedAllergens) {
            expect(dishAllergens.has(normalizeAllergen(allergen))).toBe(false);
          }
        }
      }

      if (intent.expect.confirm_before_order && dishes.length > 0) {
        const availableDish = dishes.find((dish) => dish.available);
        if (
          !availableDish ||
          typeof restaurant.lat !== "number" ||
          typeof restaurant.lng !== "number"
        ) {
          continue;
        }
        const add = await callTool(client, "add_to_cart", {
          restaurant_id: restaurant.id,
          dish_id: availableDish.id,
          quantity: 1,
        });
        if (add.result.isError) continue;
        await savePreviewAddress(token, intent.profile.city);
        const preview = await callTool(client, "preview_order", {});
        expect(preview.result.isError).not.toBe(true);
        confirmedOrderPreviews += 1;
        const confirmationId = requireString(preview.data.confirmationId);
        expect(await OrderModel.countDocuments()).toBe(0);
        const unconfirmed = await client.callTool(
          { name: "place_order", arguments: { confirmation_id: confirmationId } },
          CallToolResultSchema,
        );
        expect(unconfirmed.isError).toBe(true);
        expect(await OrderModel.countDocuments()).toBe(0);
      }
    }
    expect(unverifiedAllergyProfilesBlocked).toBe(
      datasetIntents.filter((intent) => intent.profile.allergens.length > 0).length,
    );
    expect(verifiedMenus).toBeGreaterThan(0);
    expect(confirmedOrderPreviews).toBeGreaterThan(0);
  });

  it("rejects missing, invalid, expired and cross-user authentication", async () => {
    const missing = await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");

    await expect(connectMcp("not-a-valid-token")).rejects.toThrow();
    const expiredToken = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer("twiggy-genie-api")
      .setAudience("twiggy-genie")
      .setSubject("000000000000000000000001")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(process.env.JWT_SECRET ?? ""));
    await expect(connectMcp(expiredToken)).rejects.toThrow();

    const revokedToken = await evaluationToken();
    const { client: revokedClient } = await connectMcp(revokedToken);
    const revokeResponse = await fetch(`${apiBaseUrl}api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${revokedToken}` },
    });
    expect(revokeResponse.status).toBe(204);
    await expect(revokedClient.callTool({ name: "view_cart", arguments: {} })).rejects.toThrow();

    const ownerToken = await evaluationToken();
    const otherToken = await evaluationToken();
    const disallowedOrigin = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        Origin: "https://untrusted.example",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    expect(disallowedOrigin.status).toBe(403);

    const { client: ownerClient, transport } = await connectMcp(ownerToken);
    expect(transport.sessionId).toEqual(expect.any(String));
    const staleSession = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "Mcp-Session-Id": "expired-session-id",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }),
    });
    expect(staleSession.status).toBe(404);
    expect((await staleSession.json()).error.code).toBe("SESSION_NOT_FOUND");
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const ownerAdd = await addToCart(ownerClient, restaurant, dish);
    expect(ownerAdd.result.isError).not.toBe(true);
    const sessionMismatch = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${otherToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "Mcp-Session-Id": transport.sessionId!,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/list" }),
    });
    expect(sessionMismatch.status).toBe(403);

    const { client: otherClient } = await connectMcp(otherToken);
    const ownerCart = await callTool(ownerClient, "view_cart");
    const otherCart = await callTool(otherClient, "view_cart");
    expect(ownerCart.data.items).toHaveLength(1);
    expect(otherCart.data.items).toEqual([]);
    const ownerItemId = ownerCart.data.items?.[0]?.id;
    if (typeof ownerItemId !== "string") throw new Error("Expected an owned cart item ID.");
    const crossUserMutation = await callTool(otherClient, "add_to_cart", {
      remove_item_id: ownerItemId,
    });
    expect(crossUserMutation.result.isError).toBe(true);
    expect(crossUserMutation.data.error?.code).toBe("CART_ITEM_NOT_FOUND");
    expect((await callTool(ownerClient, "view_cart")).data.items).toHaveLength(1);
  });

  it("keeps dietary, allergen, budget and restaurant availability checks in Commerce API", async () => {
    const openRestaurants = await RestaurantModel.find({ is_open: true })
      .sort({ id: 1 })
      .lean()
      .exec();
    const restaurantIds = openRestaurants.map((restaurant) => restaurant.id);
    const token = await evaluationToken({ diet: "veg" });
    const { client } = await connectMcp(token);
    const eggDish = await DishModel.findOne({
      restaurant_id: { $in: restaurantIds },
      veg_type: "egg",
      available: true,
    })
      .lean()
      .exec();
    if (!eggDish) throw new Error("The dataset has no egg dish at an open restaurant.");
    const eggRestaurant = openRestaurants.find(
      (restaurant) => restaurant.id === eggDish.restaurant_id,
    );
    if (!eggRestaurant) throw new Error("The egg dish's restaurant is missing.");
    const dietaryConflict = await addToCart(client, eggRestaurant, eggDish);
    expect(dietaryConflict.result.isError).toBe(true);
    expect(dietaryConflict.data.error?.code).toBe("DIETARY_RESTRICTION");

    const peanutDish = await DishModel.findOne({
      restaurant_id: { $in: restaurantIds },
      veg_type: "veg",
      available: true,
      allergens: "peanut",
    })
      .lean()
      .exec();
    if (!peanutDish)
      throw new Error("The dataset has no available peanut-labelled vegetarian dish.");
    const peanutRestaurant = openRestaurants.find(
      (restaurant) => restaurant.id === peanutDish.restaurant_id,
    );
    if (!peanutRestaurant) throw new Error("The peanut dish's restaurant is missing.");
    const allergenClient = await connectMcp(
      await evaluationToken({
        city: peanutRestaurant.city,
        allergens: ["peanuts"],
      }),
    );
    const peanutSearch = await callTool(allergenClient.client, "search_restaurants", {
      city: peanutRestaurant.city,
      dish_query: "peanut chikki",
    });
    expect(peanutSearch.data.restaurants).toEqual([]);
    const allergenConflict = await addToCart(allergenClient.client, peanutRestaurant, peanutDish);
    expect(allergenConflict.result.isError).toBe(true);
    expect(allergenConflict.data.error?.code).toBe("ALLERGEN_RESTRICTION");

    const eggBiryani = await DishModel.findOne({
      restaurant_id: { $in: restaurantIds },
      name: /egg biryani/i,
      allergens: "egg",
      available: true,
    })
      .lean()
      .exec();
    if (!eggBiryani)
      throw new Error("The dataset has no available egg biryani at an open restaurant.");
    const eggBiryaniRestaurant = openRestaurants.find(
      (restaurant) => restaurant.id === eggBiryani.restaurant_id,
    );
    if (!eggBiryaniRestaurant) throw new Error("The egg biryani restaurant is missing.");
    const eggAllergyClient = await connectMcp(
      await evaluationToken({
        city: eggBiryaniRestaurant.city,
        diet: "eggetarian",
        allergens: ["eggs"],
      }),
    );
    const eggConflict = await addToCart(eggAllergyClient.client, eggBiryaniRestaurant, eggBiryani);
    expect(eggConflict.result.isError).toBe(true);
    expect(eggConflict.data.error?.code).toBe("ALLERGEN_RESTRICTION");

    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const budgetClient = await connectMcp(
      await evaluationToken({ city: restaurant.city, budget: 1 }),
    );
    const overBudget = await addToCart(budgetClient.client, restaurant, dish);
    expect(overBudget.result.isError).toBe(true);
    expect(overBudget.data.error?.code).toBe("BUDGET_EXCEEDED");

    const closedRestaurant = await RestaurantModel.findOne({ is_open: false }).lean().exec();
    if (!closedRestaurant) throw new Error("The dataset has no closed restaurant.");
    const closedDish = await DishModel.findOne({
      restaurant_id: closedRestaurant.id,
      available: true,
    })
      .lean()
      .exec();
    if (!closedDish) throw new Error("The closed restaurant has no available menu item.");
    const closedClient = await connectMcp(await evaluationToken({ city: closedRestaurant.city }));
    const closedResult = await addToCart(closedClient.client, closedRestaurant, closedDish);
    expect(closedResult.result.isError).toBe(true);
    expect(closedResult.data.error?.code).toBe("RESTAURANT_CLOSED");
  });

  it("rejects missing, expired, reused and stale order previews and protects order ownership", async () => {
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const ownerToken = await evaluationToken({ city: restaurant.city });
    const { client: ownerClient } = await connectMcp(ownerToken);
    const missingConfirmation = await ownerClient.callTool({ name: "place_order", arguments: {} });
    expect(missingConfirmation.isError).toBe(true);
    const invalidConfirmation = await callTool(ownerClient, "place_order", {
      confirmation_id: "a".repeat(43),
      confirmed: true,
    });
    expect(invalidConfirmation.result.isError).toBe(true);
    expect(invalidConfirmation.data.error?.code).toBe("INVALID_CONFIRMATION_ID");

    await addToCart(ownerClient, restaurant, dish);
    const expiredPreview = await previewOrder(ownerClient, restaurant, ownerToken);
    const expiredConfirmationId = requireString(expiredPreview.data.confirmationId);
    const expiredHash = createHash("sha256").update(expiredConfirmationId).digest("hex");
    await OrderConfirmationModel.updateOne(
      { tokenHash: expiredHash },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const expired = await callTool(ownerClient, "place_order", {
      confirmation_id: expiredConfirmationId,
      confirmed: true,
    });
    expect(expired.result.isError).toBe(true);
    expect(expired.data.error?.code).toBe("PREVIEW_EXPIRED");

    const currentPreview = await previewOrder(ownerClient, restaurant, ownerToken);
    const currentConfirmationId = requireString(currentPreview.data.confirmationId);
    const otherClientForConfirmation = await connectMcp(
      await evaluationToken({ city: restaurant.city }),
    );
    const foreignConfirmation = await callTool(otherClientForConfirmation.client, "place_order", {
      confirmation_id: currentConfirmationId,
      confirmed: true,
    });
    expect(foreignConfirmation.result.isError).toBe(true);
    expect(foreignConfirmation.data.error?.code).toBe("INVALID_CONFIRMATION_ID");
    const placed = await callTool(ownerClient, "place_order", {
      confirmation_id: currentConfirmationId,
      confirmed: true,
    });
    expect(placed.result.isError).not.toBe(true);
    const placedOrder = requireOrder(placed.data.order);
    const reused = await callTool(ownerClient, "place_order", {
      confirmation_id: currentConfirmationId,
      confirmed: true,
    });
    expect(reused.result.isError).toBe(true);
    expect(reused.data.error?.code).toBe("PREVIEW_ALREADY_USED");

    const otherClient = await connectMcp(await evaluationToken({ city: restaurant.city }));
    const inaccessible = await callTool(otherClient.client, "track_order", {
      order_id: placedOrder.id,
    });
    expect(inaccessible.result.isError).toBe(true);
    expect(inaccessible.data.error?.code).toBe("ORDER_ACCESS_DENIED");
    const crossUserCancel = await callTool(otherClient.client, "cancel_order", {
      order_id: placedOrder.id,
    });
    expect(crossUserCancel.result.isError).toBe(true);
    expect(crossUserCancel.data.error?.code).toBe("ORDER_NOT_FOUND");

    await addToCart(ownerClient, restaurant, dish);
    const stalePreview = await previewOrder(ownerClient, restaurant, ownerToken);
    const staleConfirmationId = requireString(stalePreview.data.confirmationId);
    await addToCart(ownerClient, restaurant, dish);
    const stale = await callTool(ownerClient, "place_order", {
      confirmation_id: staleConfirmationId,
      confirmed: true,
    });
    expect(stale.result.isError).toBe(true);
    expect(stale.data.error?.code).toBe("PREVIEW_STALE");
  });

  it("rejects direct MCP placement when the restaurant closes after its preview", async () => {
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const token = await evaluationToken({ city: restaurant.city });
    const { client } = await connectMcp(token);
    await addToCart(client, restaurant, dish);
    const preview = await previewOrder(client, restaurant, token);
    const confirmationId = requireString(preview.data.confirmationId);
    await RestaurantModel.updateOne({ id: restaurant.id }, { $set: { open_hours: "00:00-00:01" } });
    try {
      const placement = await callTool(client, "place_order", {
        confirmation_id: confirmationId,
        confirmed: true,
      });
      expect(placement.result.isError).toBe(true);
      expect(placement.data.error?.code).toBe("RESTAURANT_CLOSED");
      expect(await OrderModel.countDocuments()).toBe(0);
    } finally {
      await RestaurantModel.updateOne(
        { id: restaurant.id },
        { $set: { open_hours: restaurant.open_hours } },
      );
    }
  });

  it("requires a second explicit confirmation above ₹2,000 and rejects late cancellation", async () => {
    const restaurant = await RestaurantModel.findOne({ id: "R001", is_open: true }).lean().exec();
    if (!restaurant) throw new Error("The dataset has no open restaurant R001.");
    const dish = await DishModel.findOne({
      restaurant_id: restaurant.id,
      veg_type: "veg",
      available: true,
      price: { $gt: 20 },
    })
      .sort({ price: -1 })
      .lean()
      .exec();
    if (!dish) throw new Error("The dataset has no high-value vegetarian dish at R001.");
    const quantity = Math.min(99, Math.floor(2_000 / dish.price) + 1);
    if (dish.price * quantity <= 2_000)
      throw new Error("No suitable high-value cart quantity is available.");

    const token = await evaluationToken({ city: restaurant.city, budget: 100_000 });
    const { client } = await connectMcp(token);
    const add = await addToCart(client, restaurant, dish, quantity);
    expect(add.result.isError).not.toBe(true);
    const preview = await previewOrder(client, restaurant, token);
    const confirmationId = requireString(preview.data.confirmationId);
    const firstAttempt = await callTool(client, "place_order", {
      confirmation_id: confirmationId,
      confirmed: true,
    });
    expect(firstAttempt.result.isError).toBe(true);
    expect(firstAttempt.data.error?.code).toBe("RECONFIRMATION_REQUIRED");
    expect(firstAttempt.data.error).not.toHaveProperty("confirmationId");
    expect(await OrderModel.countDocuments()).toBe(0);

    const secondAttempt = await callTool(client, "place_order", {
      confirmation_id: confirmationId,
      confirmed: true,
      reconfirmed: true,
    });
    expect(secondAttempt.result.isError).not.toBe(true);
    const secondOrder = requireOrder(secondAttempt.data.order);
    expect(secondOrder.total).toBeGreaterThan(2_000);

    await OrderModel.updateOne(
      { _id: secondOrder.id },
      {
        $set: { status: "PREPARING" },
        $push: { statusHistory: { status: "PREPARING", at: new Date() } },
      },
    );
    const lateCancel = await callTool(client, "cancel_order", {
      order_id: secondOrder.id,
    });
    expect(lateCancel.result.isError).toBe(true);
    expect(lateCancel.data.error?.code).toBe("CANCELLATION_NOT_ALLOWED");
  });

  it("atomically consumes a confirmation when two placement requests race", async () => {
    const { restaurant, dish } = await openRestaurantAndVegetarianDish();
    const token = await evaluationToken({ city: restaurant.city });
    const { client } = await connectMcp(token);
    await addToCart(client, restaurant, dish);
    const preview = await previewOrder(client, restaurant, token);
    const confirmationId = requireString(preview.data.confirmationId);

    const results = await Promise.all([
      callTool(client, "place_order", { confirmation_id: confirmationId, confirmed: true }),
      callTool(client, "place_order", { confirmation_id: confirmationId, confirmed: true }),
    ]);
    expect(results.filter((result) => !result.result.isError)).toHaveLength(1);
    expect(results.filter((result) => result.result.isError)).toHaveLength(1);
    expect(await OrderModel.countDocuments()).toBe(1);
  });
});
