import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import type { Request } from "express";
import mongoose, { Types } from "mongoose";
import type { HydratedDocument } from "mongoose";
import {
  CartModel,
  DishModel,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  UserModel,
} from "@twiggy/database";
import { extractSearchCity, normalizeSearchQuery, rankByRating } from "@twiggy/shared";
import type {
  DeliveryAddress,
  CartRecord,
  DishRecord,
  OrderItemSnapshot,
  OrderPreviewSnapshot,
  RestaurantRecord,
  UserPreferences,
} from "@twiggy/database";
import { createAccessToken, assertJwtConfiguration, hashPassword, verifyPassword } from "./auth.js";
import { optionalAuth, requireAuth } from "./authMiddleware.js";
import type { AuthenticatedUser } from "./authMiddleware.js";
import { ApiError } from "./errors.js";
import { runGeminiChat } from "./chat.js";
import {
  assertOrderConstraints,
  assertValidSavedProfile,
  applyOrderStatusTransition,
  calculateDeliveryEta,
  dishMatchesDiet,
  findDishAllergenConflict,
  hasCompleteDishAllergenInformation,
  distanceInKilometers,
  deliverySpeedKmh,
  hasDeliveryCoordinates,
  isRestaurantOpenNow,
} from "./orderRules.js";
import {
  cartItemSchema,
  cartQuantitySchema,
  cancelOrderSchema,
  chatMessageSchema,
  customerProfileSchema,
  dishSearchSchema,
  evaluationTokenSchema,
  geocodeAddressSchema,
  loginSchema,
  menuSearchSchema,
  orderPreviewSchema,
  placeOrderSchema,
  restaurantSearchSchema,
  recommendationsQuerySchema,
  signupSchema,
} from "./validation.js";
import { geocodeDeliveryAddress } from "./geocoding.js";
import { getPersonalizedRecommendations } from "./recommendations.js";

const router = Router();
const confirmationLifetimeMs = 10 * 60 * 1000;
const highValueOrderThreshold = 2_000;

router.get("/recommendations", requireAuth, async (request, response) => {
  const parsed = recommendationsQuerySchema.safeParse(request.query);
  if (!parsed.success)
    throw new ApiError(400, "INVALID_RECOMMENDATION_QUERY", "Recommendation filters are invalid.");
  const user = await currentCommerceUser(request);
  response.json(
    await getPersonalizedRecommendations(
      user
        ? {
            id: user.id,
            preferences: user.preferences,
            recommendationsUseOrderHistory: user.recommendationsUseOrderHistory,
          }
        : null,
      parsed.data,
    ),
  );
});

router.post("/recommendations/refresh", requireAuth, async (request, response) => {
  if (request.user) {
    await UserModel.updateOne(
      { _id: request.user.id },
      { $set: { recommendationsUseOrderHistory: true } },
    );
    request.user.recommendationsUseOrderHistory = true;
  }
  const user = await currentCommerceUser(request);
  response.json(
    await getPersonalizedRecommendations(
      user
        ? {
            id: user.id,
            preferences: user.preferences,
            recommendationsUseOrderHistory: user.recommendationsUseOrderHistory,
          }
        : null,
    ),
  );
});

router.delete("/recommendations/preferences", requireAuth, async (request, response) => {
  await UserModel.updateOne(
    { _id: authUser(request).id },
    { $set: { recommendationsUseOrderHistory: false } },
  );
  response.json({ orderHistoryUsed: false });
});

function authUser(request: Request): AuthenticatedUser {
  if (!request.user) throw new ApiError(401, "AUTH_REQUIRED", "A bearer token is required.");
  return request.user;
}

async function currentCommerceUser(request: Request): Promise<AuthenticatedUser> {
  const authenticated = authUser(request);
  const user = await UserModel.findById(authenticated.id).lean().exec();
  if (!user)
    throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
  assertValidSavedProfile(user.preferences);
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    preferences: user.preferences,
    addresses: user.addresses,
    recommendationsUseOrderHistory: user.recommendationsUseOrderHistory,
  };
}

function getRouteParam(value: string | string[] | undefined, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, "INVALID_PARAMETER", `${label} is required.`);
  }
  return value;
}

function publicUser(user: {
  _id: Types.ObjectId;
  name: string;
  phone?: string;
  email: string;
  preferences: UserPreferences;
  addresses: DeliveryAddress[];
}): object {
  return {
    id: user._id.toString(),
    name: user.name,
    ...(user.phone ? { phone: user.phone } : {}),
    email: user.email,
    preferences: user.preferences,
    addresses: user.addresses,
  };
}

function restaurantDto(restaurant: RestaurantRecord, eta: number | null = null): object {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    open_hours: restaurant.open_hours,
    is_open: isRestaurantOpenNow(restaurant),
    price_band: restaurant.price_band,
    delivery_eta_minutes: eta,
    ...(restaurant.image_url ? { image_url: restaurant.image_url } : {}),
  };
}

function dishDto(dish: DishRecord): object {
  return {
    id: dish.id,
    restaurant_id: dish.restaurant_id,
    name: dish.name,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    allergens: Array.isArray(dish.allergens) ? dish.allergens : null,
    ...(dish.nutrition ? { nutrition: dish.nutrition } : {}),
    price: dish.price,
    prep_minutes: dish.prep_minutes,
    rating: dish.rating,
    ...(dish.description !== undefined ? { description: dish.description } : {}),
    ...(dish.image_url ? { image_url: dish.image_url } : {}),
    ...(dish.category ? { category: dish.category } : {}),
    available: dish.available,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function destinationFor(
  user: AuthenticatedUser | undefined,
  coordinates?: { lat?: number; lng?: number },
): DeliveryAddress | undefined {
  if (coordinates?.lat !== undefined && coordinates.lng !== undefined) {
    return {
      street: "",
      city: user?.preferences.city ?? "",
      lat: coordinates.lat,
      lng: coordinates.lng,
    };
  }
  return (
    user?.addresses.find((address) => address.label?.toLocaleLowerCase() === "default") ??
    user?.addresses[0]
  );
}

function matchesAllergens(dish: DishRecord, allergens: string[]): boolean {
  if (allergens.length === 0) return true;
  return hasCompleteDishAllergenInformation(dish) && !findDishAllergenConflict(dish, allergens);
}

function matchesDishCriteria(
  dish: DishRecord,
  diets: Array<UserPreferences["diet"] | undefined>,
  vegetarian: boolean | undefined,
  jainFriendly: boolean | undefined,
  allergens: string[],
): boolean {
  return (
    diets.every((diet) => diet === undefined || dishMatchesDiet(dish, diet)) &&
    (vegetarian === undefined ||
      (vegetarian ? dish.veg_type === "veg" : dish.veg_type === "nonveg")) &&
    (!jainFriendly || (dish.veg_type === "veg" && dish.jain_friendly)) &&
    matchesAllergens(dish, allergens)
  );
}

function dishQueryRequiresVegetarian(query: string | undefined): boolean {
  return (
    query !== undefined &&
    /(?:^|[^\p{L}\p{N}])(?:veg|vegetarian|vegetable)(?:$|[^\p{L}\p{N}])/iu.test(query)
  );
}

function normalizeDishSearchName(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/biriyani/g, "biryani")
    .replace(/dosai/g, "dosa")
    .replace(/idly/g, "idli")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokenEditDistance(left: string, right: string): number {
  if (Math.abs(left.length - right.length) > 1) return 2;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0]!;
    previous[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex]!;
      previous[rightIndex] = Math.min(
        previous[rightIndex]! + 1,
        previous[rightIndex - 1]! + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[right.length]!;
}

function dishNameFuzzyMatchesRequestedName(dishName: string, requestedName: string): boolean {
  const requestedTokens = normalizeDishSearchName(requestedName).split(" ").filter(Boolean);
  const dishTokens = normalizeDishSearchName(dishName).split(" ").filter(Boolean);
  if (requestedTokens.length === 0) return false;
  let cursor = 0;
  for (const dishToken of dishTokens) {
    const requestedToken = requestedTokens[cursor];
    if (
      requestedToken &&
      (requestedToken === dishToken ||
        (requestedToken.length >= 5 && tokenEditDistance(requestedToken, dishToken) === 1))
    ) {
      cursor += 1;
    }
    if (cursor === requestedTokens.length) return true;
  }
  return false;
}

function dishNameMatchesRequestedName(dishName: string, requestedName: string): boolean {
  const requestedTokens = normalizeDishSearchName(requestedName).split(" ").filter(Boolean);
  const dishTokens = normalizeDishSearchName(dishName).split(" ").filter(Boolean);
  if (requestedTokens.length === 0) return false;
  let cursor = 0;
  for (const token of dishTokens) {
    if (token === requestedTokens[cursor]) cursor += 1;
    if (cursor === requestedTokens.length) return true;
  }
  return false;
}

function formatDishName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase()
    .replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase());
}

router.get("/dishes/search", requireAuth, async (request, response) => {
  const filters = dishSearchSchema.parse(request.query);
  const user = await currentCommerceUser(request);
  const dishName = filters.dishName ?? filters.dish_name!;
  const availableCities = await RestaurantModel.distinct("city").exec();
  const city =
    filters.city ?? extractSearchCity(dishName, availableCities) ?? user.preferences.city;
  const requestedName = normalizeDishSearchName(normalizeSearchQuery(dishName, availableCities));
  const maxPrice = Math.min(
    filters.maxPrice ?? filters.max_price ?? Infinity,
    user.preferences.budget,
  );
  const maxEta = filters.maxDeliveryEta ?? filters.max_delivery_eta;
  const destination = destinationFor(user);
  if (maxEta !== undefined && !hasDeliveryCoordinates(destination)) {
    throw new ApiError(
      400,
      "DELIVERY_LOCATION_REQUIRED",
      "Add delivery coordinates to your saved address to filter by delivery time.",
    );
  }

  const restaurantQuery: Record<string, unknown> = {};
  restaurantQuery.city = new RegExp(`^${escapeRegex(city)}$`, "i");
  if (filters.cuisine)
    restaurantQuery.cuisine = new RegExp(`^${escapeRegex(filters.cuisine)}$`, "i");
  const restaurants = await RestaurantModel.find(restaurantQuery).lean().exec();
  const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
  const dishes = restaurantById.size
    ? await DishModel.find({ restaurant_id: { $in: [...restaurantById.keys()] }, available: true })
        .lean()
        .exec()
    : [];
  const exactMatches = dishes.filter((dish) =>
    dishNameMatchesRequestedName(dish.name, requestedName),
  );
  const candidates = exactMatches.length
    ? exactMatches
    : dishes.filter((dish) => dishNameFuzzyMatchesRequestedName(dish.name, requestedName));
  const excludedReasons: Array<{ dishId: string; reason: string }> = [];
  const results: Array<Record<string, unknown>> = [];
  let dishesAfterDiet = 0;
  let dishesAfterAllergenCheck = 0;
  let allergenInfoUnavailableCount = 0;

  for (const dish of candidates) {
    const restaurant = restaurantById.get(dish.restaurant_id);
    if (!restaurant) continue;
    if (!dishMatchesDiet(dish, user.preferences.diet)) {
      excludedReasons.push({ dishId: dish.id, reason: "DIET_CONFLICT" });
      continue;
    }
    dishesAfterDiet += 1;
    let allergenInfoAvailable = true;
    if (user.preferences.allergens.length > 0) {
      if (!Array.isArray(dish.allergens)) {
        excludedReasons.push({ dishId: dish.id, reason: "ALLERGEN_INFORMATION_UNAVAILABLE" });
        allergenInfoUnavailableCount += 1;
        allergenInfoAvailable = false;
      } else if (findDishAllergenConflict(dish, user.preferences.allergens)) {
        excludedReasons.push({ dishId: dish.id, reason: "ALLERGEN_CONFLICT" });
        continue;
      }
    }
    dishesAfterAllergenCheck += 1;
    if (dish.price > maxPrice) {
      excludedReasons.push({ dishId: dish.id, reason: "PRICE_LIMIT" });
      continue;
    }
    const estimatedDeliveryMinutes = hasDeliveryCoordinates(destination)
      ? calculateDeliveryEta(dish.prep_minutes, distanceInKilometers(restaurant, destination))
      : null;
    if (
      maxEta !== undefined &&
      (estimatedDeliveryMinutes === null || estimatedDeliveryMinutes > maxEta)
    ) {
      excludedReasons.push({ dishId: dish.id, reason: "DELIVERY_ETA_LIMIT" });
      continue;
    }
    results.push({
      dish: dishDto(dish),
      restaurant: restaurantDto(restaurant, estimatedDeliveryMinutes),
      estimatedDeliveryMinutes,
      allergenInfoAvailable,
    });
  }

  const rankedResults = rankByRating(
    results.map((entry) => {
      const dish = entry.dish as Record<string, unknown>;
      return { entry, rating: typeof dish.rating === "number" ? dish.rating : 0 };
    }),
    5,
  ).map(({ entry }) => entry);

  const appliedFilters = {
    dishName: requestedName,
    city,
    cuisine: filters.cuisine ?? null,
    diet: user.preferences.diet,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
    maxDeliveryEta: maxEta ?? null,
    allergens: user.preferences.allergens,
  };
  const diagnostic =
    process.env.NODE_ENV !== "production"
      ? {
          event: "dish_search_diagnostics",
          datasetRestaurants: await RestaurantModel.countDocuments(),
          datasetDishes: await DishModel.countDocuments(),
          restaurantsAfterCity: restaurants.length,
          dishesAfterCity: dishes.length,
          dishesAfterNameMatch: candidates.length,
          dishesAfterDiet,
          dishesAfterAllergenCheck,
          allergenInfoUnavailableCount,
          finalResults: rankedResults.length,
          normalizedDishName: requestedName,
          city,
          citySource: filters.city ? "request" : "saved_profile",
          diet: user.preferences.diet,
          savedAllergenCount: user.preferences.allergens.length,
          budgetFilterActive: Number.isFinite(maxPrice),
          maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
        }
      : undefined;
  if (
    rankedResults.length === 0 &&
    excludedReasons.some((entry) => entry.reason === "DIET_CONFLICT")
  ) {
    response.json({
      success: false,
      error: {
        code: "DIET_CONFLICT",
        message: `${formatDishName(dishName)} conflicts with your saved ${user.preferences.diet === "veg" ? "vegetarian" : user.preferences.diet} diet.`,
      },
      results: [],
    });
    return;
  }
  if (
    rankedResults.length === 0 &&
    excludedReasons.some((entry) => entry.reason === "ALLERGEN_CONFLICT")
  ) {
    response.json({
      success: false,
      error: {
        code: "ALLERGEN_CONFLICT",
        message: "This dish contains an allergen in your saved profile.",
      },
      results: [],
    });
    return;
  }
  if (rankedResults.length === 0 && allergenInfoUnavailableCount > 0) {
    if (diagnostic) console.info(JSON.stringify(diagnostic));
    response.json({
      success: false,
      error: {
        code: "ALLERGEN_INFORMATION_UNAVAILABLE",
        message: `I found ${allergenInfoUnavailableCount} ${formatDishName(dishName)} menu match(es) in ${city}, but the official dataset has no ingredient lists to verify against your saved allergy restrictions. I can't recommend or add these dishes safely.`,
      },
      results: [],
      unverifiedResultCount: allergenInfoUnavailableCount,
      appliedFilters,
    });
    return;
  }
  if (diagnostic) console.info(JSON.stringify(diagnostic));
  response.json({
    success: true,
    results: rankedResults,
    total: rankedResults.length,
    allergenInfoUnavailableCount,
    appliedFilters,
    excludedReasons,
  });
});

function cartSnapshotKey(
  items: Array<{ dishId: string; quantity: number; customization?: string }>,
): string {
  return JSON.stringify(
    items
      .map((item) => [item.dishId, item.quantity, item.customization ?? ""])
      .sort(([dishA, , customizationA], [dishB, , customizationB]) =>
        `${dishA}:${customizationA}`.localeCompare(`${dishB}:${customizationB}`),
      ),
  );
}

async function validateCart(
  user: AuthenticatedUser,
  cart: HydratedDocument<CartRecord>,
  budgetLimit?: number,
): Promise<number> {
  const restaurant = await RestaurantModel.findOne({ id: cart.restaurantId }).lean().exec();
  if (!restaurant) throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found.");
  const dishes = await DishModel.find({
    id: { $in: [...new Set(cart.items.map((item) => item.dishId))] },
    restaurant_id: cart.restaurantId,
  })
    .lean()
    .exec();
  const dishById = new Map(dishes.map((dish) => [dish.id, dish]));
  if (dishById.size !== new Set(cart.items.map((item) => item.dishId)).size) {
    throw new ApiError(
      409,
      "CART_ITEM_UNAVAILABLE",
      "One or more cart dishes are no longer available.",
    );
  }
  const lines = cart.items.map((item) => {
    const dish = dishById.get(item.dishId);
    if (!dish)
      throw new ApiError(409, "CART_ITEM_UNAVAILABLE", "A cart dish is no longer available.");
    return { dish, quantity: item.quantity };
  });
  return assertOrderConstraints(restaurant, lines, {
    ...user.preferences,
    budget: Math.min(user.preferences.budget, budgetLimit ?? Infinity),
  }, true);
}

async function persistCartRevision(
  cart: HydratedDocument<CartRecord>,
  expectedRevision: number,
): Promise<boolean> {
  const result = await CartModel.updateOne(
    { _id: cart._id, revision: expectedRevision },
    {
      $set: { restaurantId: cart.restaurantId, items: cart.items },
      $inc: { revision: 1 },
    },
  ).exec();
  return result.modifiedCount === 1;
}

function isDuplicateCartCreation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

router.post("/eval/token", async (request, response) => {
  const input = evaluationTokenSchema.parse(request.body);
  assertJwtConfiguration();
  const user = await UserModel.create({
    name: "Evaluation user",
    email: `eval-${randomUUID()}@users.twiggy-genie.invalid`,
    isEvaluationUser: true,
    preferences: input,
    addresses: [],
  });
  const token = await createAccessToken(user._id.toString(), user.tokenVersion);
  response.status(201).json({ token });
});

router.post("/chat", requireAuth, async (request, response) => {
  const input = chatMessageSchema.parse(request.body);
  const user = authUser(request);
  const match = /^Bearer\s+([^\s]+)$/i.exec(request.header("authorization") ?? "");
  if (!match) throw new ApiError(401, "AUTH_REQUIRED", "A bearer token is required.");

  try {
    const startedAt = Date.now();
    const result = await runGeminiChat(user, match[1], input.conversationId ?? null, input.message);
    console.info(
      JSON.stringify({
        event: "genie_request_complete",
        requestId: response.locals.requestId ?? null,
        conversationId: result.conversationId,
        userId: user.id,
        selectedTools: result.toolActivities.map((activity) => activity.toolName),
        sanitizedArgumentKeys: result.toolActivities.map((activity) => {
          try {
            const parsed = JSON.parse(activity.inputSummary) as unknown;
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? Object.keys(parsed)
              : [];
          } catch {
            return [];
          }
        }),
        durationMs: Date.now() - startedAt,
        resultCount: result.recommendations.length,
        errorCode:
          result.toolActivities.find((activity) => activity.status === "failed")?.errorCode ?? null,
      }),
    );
    response.json(result);
  } catch (error) {
    let safeMessage = error instanceof Error ? error.message : "unknown failure";
    for (const secret of [process.env.GEMINI_API_KEY, match[1], input.message]) {
      if (secret) safeMessage = safeMessage.split(secret).join("[redacted]");
    }
    safeMessage = safeMessage
      .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, "[redacted-uri]")
      .replace(/AIza[0-9A-Za-z_-]+/g, "[redacted-key]");
    const details =
      error && typeof error === "object"
        ? {
            type: error instanceof Error ? error.name : "UnknownError",
            ...("status" in error ? { status: error.status } : {}),
            ...("code" in error ? { code: error.code } : {}),
            detail: safeMessage.slice(0, 300),
          }
        : { type: "UnknownError", detail: safeMessage.slice(0, 300) };
    console.error(
      JSON.stringify({
        event: "genie_request_failed",
        requestId: response.locals.requestId ?? null,
        conversationId: input.conversationId ?? null,
        userId: user.id,
        errorCode: details.code ?? details.type,
        errorType: details.type,
        ...(details.status !== undefined ? { providerStatus: details.status } : {}),
        ...(details.code !== undefined ? { providerCode: details.code } : {}),
        detail: details.detail,
      }),
    );
    if (error instanceof Error) {
      if (/quota|429|resource exhausted/i.test(error.message)) {
        throw new ApiError(
          429,
          "GEMINI_QUOTA_EXCEEDED",
          "Gemini quota is temporarily unavailable. No order was placed.",
        );
      }
      if (/GEMINI_API_KEY/i.test(error.message)) {
        throw new ApiError(
          503,
          "GEMINI_NOT_CONFIGURED",
          "Gemini is not configured. Set GEMINI_API_KEY in the backend environment.",
        );
      }
      if (
        "status" in error &&
        typeof error.status === "number" &&
        (error.status === 503 || error.status === 504)
      ) {
        throw new ApiError(
          503,
          "GEMINI_TEMPORARILY_UNAVAILABLE",
          "Genie is temporarily busy. Please retry in a moment. No order was placed.",
        );
      }
    }
    throw new ApiError(
      502,
      "AI_PROVIDER_UNAVAILABLE",
      "The AI service could not complete this request. No order was placed.",
    );
  }
});

router.post("/auth/signup", async (request, response) => {
  const input = signupSchema.parse(request.body);
  assertJwtConfiguration();
  const passwordHash = await hashPassword(input.password);
  const user = await UserModel.create({
    name: input.name,
    phone: input.phone,
    email: input.email,
    passwordHash,
    isEvaluationUser: false,
    preferences: input.preferences,
    addresses: input.addresses,
  });
  response.status(201).json({
    token: await createAccessToken(user._id.toString(), user.tokenVersion),
    user: publicUser(user),
  });
});

router.post("/auth/login", async (request, response) => {
  const input = loginSchema.parse(request.body);
  const user = await UserModel.findOne({ email: input.email }).select("+passwordHash");
  if (!user?.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  response.json({
    token: await createAccessToken(user._id.toString(), user.tokenVersion),
    user: publicUser(user),
  });
});

router.post("/auth/logout", requireAuth, async (request, response) => {
  const user = authUser(request);
  await UserModel.updateOne({ _id: user.id }, { $inc: { tokenVersion: 1 } });
  response.status(204).end();
});

router.get("/auth/me", requireAuth, async (request, response) => {
  const user = authUser(request);
  const record = await UserModel.findById(user.id);
  if (!record)
    throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
  response.json({ user: publicUser(record) });
});

router.post("/locations/geocode", requireAuth, async (request, response) => {
  const input = geocodeAddressSchema.parse(request.body);
  const locations = await geocodeDeliveryAddress(input);
  response.json({ locations });
});

router.patch("/auth/me", requireAuth, async (request, response) => {
  const user = authUser(request);
  const input = customerProfileSchema.parse(request.body);
  const updated = await UserModel.findByIdAndUpdate(
    user.id,
    {
      $set: {
        name: input.name,
        preferences: input.preferences,
        addresses: input.addresses,
        ...(input.phone ? { phone: input.phone } : {}),
      },
      ...(!input.phone ? { $unset: { phone: 1 } } : {}),
    },
    { new: true, runValidators: true },
  );
  if (!updated)
    throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
  response.json({ user: publicUser(updated) });
});

router.get("/restaurants/filters", async (_request, response) => {
  const [cities, cuisines, priceBands] = await Promise.all([
    RestaurantModel.distinct("city"),
    RestaurantModel.distinct("cuisine"),
    RestaurantModel.distinct("price_band"),
  ]);
  response.json({
    cities: cities.sort(),
    cuisines: cuisines.sort(),
    price_bands: priceBands.sort((left, right) => left - right),
  });
});

router.get("/restaurants", optionalAuth, async (request, response) => {
  const filters = restaurantSearchSchema.parse(request.query);
  const user = request.user ? await currentCommerceUser(request) : undefined;
  const destination = destinationFor(user, filters);
  if (filters.max_delivery_minutes !== undefined && !destination) {
    throw new ApiError(
      400,
      "DELIVERY_LOCATION_REQUIRED",
      "Provide lat and lng, or save a delivery address, to filter by delivery time.",
    );
  }
  if (filters.max_delivery_minutes !== undefined && !hasDeliveryCoordinates(destination)) {
    throw new ApiError(
      400,
      "DELIVERY_LOCATION_REQUIRED",
      "Add delivery coordinates to your saved address to filter by delivery time.",
    );
  }

  const filter: Record<string, unknown> = {};
  if (filters.city) filter.city = new RegExp(`^${escapeRegex(filters.city)}$`, "i");
  if (filters.cuisine) filter.cuisine = new RegExp(`^${escapeRegex(filters.cuisine)}$`, "i");
  if (filters.price_band !== undefined) filter.price_band = { $lte: filters.price_band };
  if (filters.min_rating !== undefined) filter.rating = { $gte: filters.min_rating };
  // Opening hours are evaluated at request time in the restaurant's local timezone below.
  // Strip common request words before treating free text as a restaurant/cuisine search.
  const normalizedQuery = normalizeSearchQuery(filters.q ?? "")
    .replace(
      /\b(?:restaurants?|restarnauts|resturants|places?|near|around|me|please|show|find|the|in|with|and|for)\b/gi,
      " ",
    )
    .replace(/\b(?:veg|vegetarian)\b/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (normalizedQuery) {
    const expression = new RegExp(escapeRegex(normalizedQuery), "i");
    filter.$or = [{ name: expression }, { cuisine: expression }];
  }

  const candidates = await RestaurantModel.find(filter).sort({ rating: -1, id: 1 }).lean().exec();
  const diets = [
    user?.preferences.diet,
    filters.diet,
    dishQueryRequiresVegetarian(filters.dish_query) ? ("veg" as const) : undefined,
  ];
  const allergens = user?.preferences.allergens ?? [];
  const maxPrice = Math.min(filters.max_price ?? Infinity, user?.preferences.budget ?? Infinity);
  const requiresDishFilter =
    filters.diet !== undefined ||
    filters.vegetarian !== undefined ||
    filters.jain_friendly === true ||
    filters.dish_query !== undefined ||
    filters.min_spice_level !== undefined ||
    filters.price_below !== undefined ||
    filters.max_delivery_minutes !== undefined ||
    filters.max_price !== undefined;
  const candidateIds = candidates.map((restaurant) => restaurant.id);
  const dishQuery: Record<string, unknown> = {
    restaurant_id: { $in: candidateIds },
    available: true,
  };
  if (filters.dish_query) {
    const requestedTokens =
      filters.dish_query
        .normalize("NFKC")
        .toLocaleLowerCase()
        .replace(/vegetarian/g, "veg")
        .match(/[\p{L}\p{N}]+/gu) ?? [];
    if (requestedTokens.length > 0) {
      dishQuery.$and = requestedTokens.map((token) => ({
        name: { $regex: escapeRegex(token), $options: "i" },
      }));
    }
  }
  if (Number.isFinite(maxPrice) || filters.price_below !== undefined) {
    dishQuery.price = {
      ...(Number.isFinite(maxPrice) ? { $lte: maxPrice } : {}),
      ...(filters.price_below !== undefined ? { $lt: filters.price_below } : {}),
    };
  }
  if (filters.min_spice_level !== undefined) {
    dishQuery.spice_level = { $gte: filters.min_spice_level };
  }
  const dishes = candidateIds.length > 0 ? await DishModel.find(dishQuery).lean().exec() : [];
  const matchingDishes = dishes.filter(
    (dish) =>
      (filters.dish_query === undefined ||
        dishNameMatchesRequestedName(dish.name, filters.dish_query)) &&
      matchesDishCriteria(dish, diets, filters.vegetarian, filters.jain_friendly, allergens),
  );
  const restaurantsWithConstraintMatches = new Set(
    dishes
      .filter(
        (dish) =>
          (filters.dish_query === undefined ||
            dishNameMatchesRequestedName(dish.name, filters.dish_query)) &&
          matchesDishCriteria(dish, diets, filters.vegetarian, filters.jain_friendly, []),
      )
      .map((dish) => dish.restaurant_id),
  );
  let filtered = candidates;
  if (filters.is_open !== undefined) {
    filtered = filtered.filter((restaurant) => isRestaurantOpenNow(restaurant) === filters.is_open);
  }
  const candidatesAfterOpenFilter = filtered.length;

  const etaByRestaurant = new Map<string, number>();
  const restaurantById = new Map(filtered.map((restaurant) => [restaurant.id, restaurant]));
  let resultDishes = matchingDishes.flatMap((dish) => {
    const restaurant = restaurantById.get(dish.restaurant_id);
    if (!restaurant) return [];
    const estimatedDeliveryMinutes = hasDeliveryCoordinates(destination)
      ? calculateDeliveryEta(dish.prep_minutes, distanceInKilometers(restaurant, destination))
      : null;
    if (
      filters.max_delivery_minutes !== undefined &&
      (estimatedDeliveryMinutes === null || estimatedDeliveryMinutes > filters.max_delivery_minutes)
    ) {
      return [];
    }
    if (estimatedDeliveryMinutes !== null) {
      etaByRestaurant.set(
        restaurant.id,
        Math.min(etaByRestaurant.get(restaurant.id) ?? Infinity, estimatedDeliveryMinutes),
      );
    }
    return [{ dish, restaurant, estimatedDeliveryMinutes }];
  });
  if (requiresDishFilter) {
    const matchingRestaurantIds =
      filters.dish_query !== undefined || filters.max_delivery_minutes !== undefined
        ? new Set(resultDishes.map(({ restaurant }) => restaurant.id))
        : restaurantsWithConstraintMatches;
    filtered = filtered.filter((restaurant) => matchingRestaurantIds.has(restaurant.id));
  }
  if (filters.max_delivery_minutes !== undefined) {
    const matchingRestaurantIds = new Set(resultDishes.map(({ restaurant }) => restaurant.id));
    filtered = filtered.filter((restaurant) => matchingRestaurantIds.has(restaurant.id));
  }

  const total = filtered.length;
  const start = (filters.page - 1) * filters.page_size;
  const pageRestaurants = filtered.slice(start, start + filters.page_size);
  const pageRestaurantIds = new Set(pageRestaurants.map((restaurant) => restaurant.id));
  resultDishes = resultDishes.filter(({ restaurant }) => pageRestaurantIds.has(restaurant.id));
  const restaurants = pageRestaurants.map((restaurant) =>
    restaurantDto(restaurant, etaByRestaurant.get(restaurant.id) ?? null),
  );
  if (process.env.NODE_ENV !== "production") {
    console.info(
      JSON.stringify({
        event: "restaurant_search_diagnostics",
        datasetRestaurants: await RestaurantModel.countDocuments(),
        candidatesAfterBasicFilters: candidates.length,
        candidatesAfterOpenFilter,
        candidateDishes: dishes.length,
        dishesAfterDietAndAllergenChecks: matchingDishes.length,
        finalRestaurants: restaurants.length,
        finalMatchingDishes: resultDishes.length,
        city: filters.city ?? user?.preferences.city ?? null,
        citySource: filters.city ? "request" : "saved_profile",
        normalizedQuery: normalizedQuery || null,
        cuisine: filters.cuisine ?? null,
        diet: user?.preferences.diet ?? filters.diet ?? null,
        savedAllergenCount: allergens.length,
        budgetFilterActive: Number.isFinite(maxPrice),
        maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
        dishFilterActive: requiresDishFilter,
      }),
    );
  }
  response.json({
    restaurants,
    total,
    page: filters.page,
    page_size: filters.page_size,
    matching_dishes: rankByRating(
      resultDishes.map((match) => ({ ...match, rating: match.dish.rating })),
      5,
    ).map(({ restaurant, dish, estimatedDeliveryMinutes }) => ({
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      dishId: dish.id,
      dishName: dish.name,
      price: dish.price,
      rating: dish.rating,
      spiceLevel: dish.spice_level,
      prepMinutes: dish.prep_minutes,
      estimatedDeliveryMinutes,
      ...(dish.nutrition ? { nutrition: dish.nutrition } : {}),
    })),
  });
});

router.get("/restaurants/:id/menu", requireAuth, async (request, response) => {
  const restaurantId = getRouteParam(request.params.id, "restaurant id");
  const filters = menuSearchSchema.parse(request.query);
  const restaurant = await RestaurantModel.findOne({ id: restaurantId }).lean().exec();
  if (!restaurant) throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found.");

  const query: Record<string, unknown> = { restaurant_id: restaurantId };
  if (filters.available !== undefined) query.available = filters.available;
  if (filters.q) {
    const expression = new RegExp(escapeRegex(filters.q), "i");
    query.$or = [{ name: expression }, { description: expression }];
  }
  if (filters.dish_name) {
    const requestedTokens =
      filters.dish_name
        .normalize("NFKC")
        .toLocaleLowerCase()
        .replace(/vegetarian/g, "veg")
        .match(/[\p{L}\p{N}]+/gu) ?? [];
    if (requestedTokens.length > 0) {
      query.$and = requestedTokens.map((token) => ({
        name: { $regex: escapeRegex(token), $options: "i" },
      }));
    }
  }
  if (filters.veg_type) query.veg_type = filters.veg_type;
  if (filters.vegetarian === true) query.veg_type = "veg";
  if (filters.jain_friendly) query.jain_friendly = true;
  const user = await currentCommerceUser(request);
  const maxPrice = Math.min(filters.max_price ?? Infinity, user?.preferences.budget ?? Infinity);
  if (filters.min_price !== undefined || Number.isFinite(maxPrice)) {
    query.price = {
      ...(filters.min_price !== undefined ? { $gte: filters.min_price } : {}),
      ...(Number.isFinite(maxPrice) ? { $lte: maxPrice } : {}),
    };
  }
  if (filters.category) query.category = new RegExp(`^${escapeRegex(filters.category)}$`, "i");

  const dishes = await DishModel.find(query).sort({ category: 1, name: 1 }).lean().exec();
  const diets = [
    user?.preferences.diet,
    filters.diet,
    dishQueryRequiresVegetarian(filters.dish_name) ? ("veg" as const) : undefined,
  ];
  const visibleDishes = dishes.filter(
    (dish) =>
      (filters.dish_name === undefined ||
        dishNameMatchesRequestedName(dish.name, filters.dish_name)) &&
      matchesDishCriteria(
        dish,
        diets,
        filters.vegetarian,
        filters.jain_friendly,
        user?.preferences.allergens ?? [],
      ),
  );
  const categories = await DishModel.distinct("category", {
    restaurant_id: restaurantId,
    category: { $type: "string", $ne: "" },
  });
  response.json({ dishes: visibleDishes.map(dishDto), categories: categories.sort() });
});

router.get("/restaurants/:id", optionalAuth, async (request, response) => {
  const id = getRouteParam(request.params.id, "restaurant id");
  const restaurant = await RestaurantModel.findOne({ id }).lean().exec();
  if (!restaurant) throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found.");
  let eta: number | null = null;
  const destination = destinationFor(request.user);
  if (hasDeliveryCoordinates(destination)) {
    const fastestDish = await DishModel.findOne({ restaurant_id: id, available: true })
      .sort({ prep_minutes: 1 })
      .select("prep_minutes")
      .lean()
      .exec();
    if (fastestDish) {
      eta = calculateDeliveryEta(
        fastestDish.prep_minutes,
        distanceInKilometers(restaurant, destination),
      );
    }
  }
  response.json(restaurantDto(restaurant, eta));
});

router.get("/cart", requireAuth, async (request, response) => {
  const user = authUser(request);
  const cart = await CartModel.findOne({ userId: user.id }).lean().exec();
  if (!cart) {
    response.json({
      id: null,
      restaurantId: null,
      restaurant: null,
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      total: 0,
    });
    return;
  }
  const [dishes, restaurant] = await Promise.all([
    DishModel.find({ id: { $in: cart.items.map((item) => item.dishId) } })
      .lean()
      .exec(),
    RestaurantModel.findOne({ id: cart.restaurantId }).lean().exec(),
  ]);
  const dishById = new Map(dishes.map((dish) => [dish.id, dish]));
  const items = cart.items.flatMap((item) => {
    const dish = dishById.get(item.dishId);
    if (!dish) return [];
    return [
      {
        id: item._id?.toString() ?? item.dishId,
        dish: dishDto(dish),
        quantity: item.quantity,
        ...(item.customization ? { customization: item.customization } : {}),
        lineTotal: dish.price * item.quantity,
      },
    ];
  });
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  response.json({
    id: cart._id.toString(),
    restaurantId: cart.restaurantId,
    restaurant: restaurant ? restaurantDto(restaurant) : null,
    items,
    subtotal,
    deliveryFee: 0,
    taxes: 0,
    total: subtotal,
  });
});

router.post("/cart/items", requireAuth, async (request, response) => {
  const user = await currentCommerceUser(request);
  const input = cartItemSchema.parse(request.body);
  const restaurant = await RestaurantModel.findOne({ id: input.restaurantId }).lean().exec();
  if (!restaurant) throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found.");
  if (!isRestaurantOpenNow(restaurant))
    throw new ApiError(409, "RESTAURANT_CLOSED", "This restaurant is closed.");
  const dish = await DishModel.findOne({ id: input.dishId, restaurant_id: input.restaurantId })
    .lean()
    .exec();
  if (!dish) throw new ApiError(404, "DISH_NOT_FOUND", "Dish was not found in this restaurant.");
  if (!dish.available)
    throw new ApiError(409, "DISH_UNAVAILABLE", "This dish is currently unavailable.");

  const customization = input.customization || undefined;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let cart = await CartModel.findOne({ userId: user.id });
    if (!cart) {
      cart = new CartModel({
        userId: new Types.ObjectId(user.id),
        restaurantId: input.restaurantId,
        items: [
          {
            dishId: input.dishId,
            quantity: input.quantity,
            ...(customization ? { customization } : {}),
          },
        ],
      });
      const subtotal = await validateCart(user, cart, input.budgetLimit);
      try {
        await cart.save();
      } catch (error) {
        if (isDuplicateCartCreation(error)) continue;
        throw error;
      }
      response
        .status(201)
        .json({ message: "Item added to cart.", cartId: cart._id.toString(), subtotal });
      return;
    }
    if (cart.restaurantId !== input.restaurantId) {
      throw new ApiError(
        409,
        "CART_RESTAURANT_MISMATCH",
        "A cart can contain dishes from one restaurant at a time.",
      );
    }
    const expectedRevision = cart.revision;
    const item = cart.items.find(
      (entry) =>
        entry.dishId === input.dishId && (entry.customization ?? "") === (customization ?? ""),
    );
    if (item) {
      if (item.quantity + input.quantity > 99) {
        throw new ApiError(400, "INVALID_QUANTITY", "A cart item quantity cannot exceed 99.");
      }
      item.quantity += input.quantity;
    } else {
      cart.items.push({
        dishId: input.dishId,
        quantity: input.quantity,
        ...(customization ? { customization } : {}),
      });
    }
    const subtotal = await validateCart(user, cart, input.budgetLimit);
    if (!(await persistCartRevision(cart, expectedRevision))) continue;
    response
      .status(201)
      .json({ message: "Item added to cart.", cartId: cart._id.toString(), subtotal });
    return;
  }
  throw new ApiError(
    409,
    "CART_BUSY",
    "Your cart changed while this item was being added. Please retry.",
  );
});

router.patch("/cart/items/:itemId", requireAuth, async (request, response) => {
  const user = await currentCommerceUser(request);
  const itemId = getRouteParam(request.params.itemId, "cart item id");
  if (!mongoose.isValidObjectId(itemId))
    throw new ApiError(400, "INVALID_CART_ITEM_ID", "Cart item id is invalid.");
  const input = cartQuantitySchema.parse(request.body);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const cart = await CartModel.findOne({ userId: user.id });
    const item = cart?.items.find((entry) => entry._id?.toString() === itemId);
    if (!cart || !item) throw new ApiError(404, "CART_ITEM_NOT_FOUND", "Cart item was not found.");
    const expectedRevision = cart.revision;
    const dish = await DishModel.findOne({ id: item.dishId, restaurant_id: cart.restaurantId })
      .lean()
      .exec();
    const restaurant = await RestaurantModel.findOne({ id: cart.restaurantId }).lean().exec();
    if (!dish || !restaurant)
      throw new ApiError(409, "CART_ITEM_UNAVAILABLE", "The cart item is no longer available.");
    if (!isRestaurantOpenNow(restaurant))
      throw new ApiError(409, "RESTAURANT_CLOSED", "This restaurant is closed.");
    if (!dish.available)
      throw new ApiError(409, "DISH_UNAVAILABLE", "This dish is currently unavailable.");
    if (input.dishId) {
      const replacement = await DishModel.findOne({
        id: input.dishId,
        restaurant_id: cart.restaurantId,
      })
        .lean()
        .exec();
      if (!replacement)
        throw new ApiError(
          404,
          "DISH_NOT_FOUND",
          "Replacement dish was not found in this restaurant.",
        );
      if (!replacement.available)
        throw new ApiError(409, "DISH_UNAVAILABLE", "Replacement dish is currently unavailable.");
      item.dishId = replacement.id;
      item.customization = undefined;
    }
    item.quantity = input.quantity;
    await validateCart(user, cart, input.budgetLimit);
    if (!(await persistCartRevision(cart, expectedRevision))) continue;
    response.json({ message: "Cart quantity updated." });
    return;
  }
  throw new ApiError(
    409,
    "CART_BUSY",
    "Your cart changed while it was being updated. Please retry.",
  );
});

router.delete("/cart/items/:itemId", requireAuth, async (request, response) => {
  const user = authUser(request);
  const itemId = getRouteParam(request.params.itemId, "cart item id");
  if (!mongoose.isValidObjectId(itemId))
    throw new ApiError(400, "INVALID_CART_ITEM_ID", "Cart item id is invalid.");
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const cart = await CartModel.findOne({ userId: user.id });
    const itemIndex = cart?.items.findIndex((entry) => entry._id?.toString() === itemId) ?? -1;
    if (!cart || itemIndex < 0)
      throw new ApiError(404, "CART_ITEM_NOT_FOUND", "Cart item was not found.");
    const expectedRevision = cart.revision;
    cart.items.splice(itemIndex, 1);
    if (cart.items.length === 0) {
      const result = await CartModel.deleteOne({
        _id: cart._id,
        userId: user.id,
        revision: expectedRevision,
      }).exec();
      if (result.deletedCount !== 1) continue;
    } else if (!(await persistCartRevision(cart, expectedRevision))) {
      continue;
    }
    response.status(204).end();
    return;
  }
  throw new ApiError(
    409,
    "CART_BUSY",
    "Your cart changed while an item was being removed. Please retry.",
  );
});

router.post("/orders/preview", requireAuth, async (request, response) => {
  const user = await currentCommerceUser(request);
  const input = orderPreviewSchema.parse(request.body);
  const defaultAddressIndex = user.addresses.findIndex(
    (address) => address.label?.toLocaleLowerCase() === "default",
  );
  const deliveryAddressIndex = defaultAddressIndex >= 0 ? defaultAddressIndex : 0;
  let deliveryAddress = user.addresses[deliveryAddressIndex];
  if (!hasDeliveryCoordinates(deliveryAddress)) {
    if (!deliveryAddress) {
      throw new ApiError(
        400,
        "DELIVERY_LOCATION_REQUIRED",
        "Add a delivery address before previewing your order. You can select its map pin in Cart.",
        { fields: ["addresses"] },
      );
    }
    const locations = await geocodeDeliveryAddress(deliveryAddress);
    const selectedLocation = locations[0];
    if (!selectedLocation) {
      throw new ApiError(
        422,
        "DELIVERY_LOCATION_UNRESOLVED",
        "We couldn't find a map pin for your saved delivery address. Review the address and select a location in Cart.",
        { fields: ["addresses"] },
      );
    }
    const resolvedAddress: DeliveryAddress = {
      ...(deliveryAddress.label ? { label: deliveryAddress.label } : {}),
      street: deliveryAddress.street,
      city: deliveryAddress.city,
      ...(deliveryAddress.state ? { state: deliveryAddress.state } : {}),
      ...(deliveryAddress.postalCode ? { postalCode: deliveryAddress.postalCode } : {}),
      lat: selectedLocation.lat,
      lng: selectedLocation.lng,
    };
    deliveryAddress = resolvedAddress;
    const savedAddresses = user.addresses.map((address, index) =>
      index === deliveryAddressIndex ? resolvedAddress : address,
    );
    const updatedUser = await UserModel.findByIdAndUpdate(
      user.id,
      { $set: { addresses: savedAddresses } },
      { new: true, runValidators: true },
    );
    if (!updatedUser)
      throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
    user.addresses = updatedUser.addresses;
  }
  if (!hasDeliveryCoordinates(deliveryAddress)) {
    throw new ApiError(
      500,
      "DELIVERY_LOCATION_INVALID",
      "The saved delivery location could not be resolved.",
    );
  }
  const resolvedDeliveryAddress = deliveryAddress;
  const cart = await CartModel.findOne({ userId: user.id }).lean().exec();
  if (!cart || cart.items.length === 0)
    throw new ApiError(400, "EMPTY_CART", "Add dishes to your cart first.");
  const restaurant = await RestaurantModel.findOne({ id: cart.restaurantId }).lean().exec();
  if (!restaurant) throw new ApiError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found.");
  const dishIds = cart.items.map((item) => item.dishId);
  const dishes = await DishModel.find({ id: { $in: dishIds }, restaurant_id: cart.restaurantId })
    .lean()
    .exec();
  const dishById = new Map(dishes.map((dish) => [dish.id, dish]));
  if (dishById.size !== new Set(cart.items.map((item) => item.dishId)).size) {
    throw new ApiError(
      409,
      "CART_ITEM_UNAVAILABLE",
      "One or more cart dishes are no longer available.",
    );
  }
  const lines = cart.items.map((item) => {
    const dish = dishById.get(item.dishId);
    if (!dish)
      throw new ApiError(409, "CART_ITEM_UNAVAILABLE", "A cart dish is no longer available.");
    return { dish, quantity: item.quantity, customization: item.customization };
  });
  const budgetLimit = Math.min(user.preferences.budget, input.budgetLimit ?? Infinity);
  const subtotal = assertOrderConstraints(restaurant, lines, {
    ...user.preferences,
    budget: budgetLimit,
  });
  const distanceKm = distanceInKilometers(restaurant, resolvedDeliveryAddress);
  const prepMinutes = Math.max(...lines.map(({ dish }) => dish.prep_minutes));
  const estimatedDeliveryMinutes = calculateDeliveryEta(prepMinutes, distanceKm);
  const speedKmh = deliverySpeedKmh();
  const travelMinutes = estimatedDeliveryMinutes - prepMinutes;
  const previewItems: OrderItemSnapshot[] = lines.map(({ dish, quantity, customization }) => ({
    dishId: dish.id,
    name: dish.name,
    quantity,
    unitPrice: dish.price,
    prepMinutes: dish.prep_minutes,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    allergens: dish.allergens,
    ...(dish.nutrition ? { nutrition: dish.nutrition } : {}),
    ...(customization ? { customization } : {}),
  }));
  const deliveryFee = 0;
  const taxes = 0;
  const preview: OrderPreviewSnapshot = {
    restaurantId: restaurant.id,
    deliveryAddress: resolvedDeliveryAddress,
    items: previewItems,
    subtotal,
    deliveryFee,
    taxes,
    total: subtotal + deliveryFee + taxes,
    distanceKm,
    estimatedDeliveryMinutes,
  };
  const confirmationId = randomBytes(32).toString("base64url");
  const confirmation = await OrderConfirmationModel.create({
    tokenHash: createHash("sha256").update(confirmationId).digest("hex"),
    userId: new Types.ObjectId(user.id),
    cartId: cart._id,
    cartRevision: cart.revision,
    ...(input.budgetLimit !== undefined ? { budgetLimit } : {}),
    preview,
    status: "awaiting_confirmation",
    expiresAt: new Date(Date.now() + confirmationLifetimeMs),
  });
  response.status(201).json({
    confirmationId,
    restaurant: restaurantDto(restaurant, estimatedDeliveryMinutes),
    ...preview,
    eta_calculation: {
      preparation_minutes: prepMinutes,
      distance_km: distanceKm,
      travel_speed_kmh: speedKmh,
      travel_minutes: travelMinutes,
      formula: "preparation_minutes + ceil(distance_km / travel_speed_kmh * 60)",
    },
    requires_reconfirmation: preview.total > highValueOrderThreshold,
    expiresAt: confirmation.expiresAt,
  });
});

router.post("/orders", requireAuth, async (request, response) => {
  const user = await currentCommerceUser(request);
  const input = placeOrderSchema.parse(request.body);
  if (!input.confirmed) {
    throw new ApiError(
      428,
      "CONFIRMATION_REQUIRED",
      "Explicitly confirm the order preview before placing it.",
    );
  }
  const tokenHash = createHash("sha256").update(input.confirmationId).digest("hex");
  const session = await mongoose.startSession();
  let placedOrder: object | undefined;
  let reconfirmationRequired = false;
  try {
    await session.withTransaction(async () => {
      placedOrder = undefined;
      reconfirmationRequired = false;
      const confirmation = await OrderConfirmationModel.findOne({
        tokenHash,
        userId: user.id,
      }).session(session);
      if (!confirmation)
        throw new ApiError(404, "PREVIEW_NOT_FOUND", "Order preview was not found.");
      if (confirmation.expiresAt.getTime() <= Date.now()) {
        throw new ApiError(
          410,
          "PREVIEW_EXPIRED",
          "Order preview expired. Create a new preview before ordering.",
        );
      }
      if (confirmation.status === "consumed") {
        throw new ApiError(
          409,
          "PREVIEW_ALREADY_USED",
          "This order preview has already been used.",
        );
      }
      if (confirmation.preview.total > highValueOrderThreshold) {
        if (confirmation.status === "awaiting_confirmation") {
          confirmation.status = "awaiting_reconfirmation";
          await confirmation.save({ session });
          reconfirmationRequired = true;
          return;
        }
        if (confirmation.status !== "awaiting_reconfirmation" || input.reconfirmed !== true) {
          reconfirmationRequired = true;
          return;
        }
      }

      const cart = await CartModel.findOne({ userId: user.id }).session(session).lean().exec();
      if (
        !cart ||
        cart._id.toString() !== confirmation.cartId.toString() ||
        cart.revision !== confirmation.cartRevision ||
        cart.restaurantId !== confirmation.preview.restaurantId ||
        cartSnapshotKey(cart.items) !== cartSnapshotKey(confirmation.preview.items)
      ) {
        throw new ApiError(
          409,
          "PREVIEW_STALE",
          "Your cart changed after this preview. Create a new order preview.",
        );
      }
      const restaurant = await RestaurantModel.findOne({ id: confirmation.preview.restaurantId })
        .session(session)
        .lean()
        .exec();
      if (!restaurant)
        throw new ApiError(409, "RESTAURANT_UNAVAILABLE", "The restaurant is no longer available.");
      const currentUser = await UserModel.findById(user.id).session(session).lean().exec();
      if (!currentUser)
        throw new ApiError(401, "INVALID_TOKEN", "The token does not identify an active user.");
      assertValidSavedProfile(currentUser.preferences);
      const dishIds = confirmation.preview.items.map((item) => item.dishId);
      const currentDishes = await DishModel.find({
        id: { $in: dishIds },
        restaurant_id: restaurant.id,
      })
        .session(session)
        .lean()
        .exec();
      const currentById = new Map(currentDishes.map((dish) => [dish.id, dish]));
      const currentLines = confirmation.preview.items.map((item) => {
        const dish = currentById.get(item.dishId);
        if (!dish)
          throw new ApiError(
            409,
            "DISH_UNAVAILABLE",
            "A dish in this preview is no longer available.",
          );
        if (
          dish.price !== item.unitPrice ||
          dish.name !== item.name ||
          dish.prep_minutes !== item.prepMinutes ||
          dish.veg_type !== item.veg_type ||
          dish.jain_friendly !== item.jain_friendly ||
          JSON.stringify(dish.allergens) !== JSON.stringify(item.allergens)
        ) {
          throw new ApiError(
            409,
            "PREVIEW_STALE",
            "Menu details changed. Create a new order preview.",
          );
        }
        return { dish, quantity: item.quantity };
      });
      const latestSubtotal = assertOrderConstraints(restaurant, currentLines, {
        ...currentUser.preferences,
        budget: Math.min(currentUser.preferences.budget, confirmation.budgetLimit ?? Infinity),
      });
      if (latestSubtotal !== confirmation.preview.total) {
        throw new ApiError(
          409,
          "PREVIEW_STALE",
          "The order total changed. Create a new order preview.",
        );
      }

      const consumed = await OrderConfirmationModel.findOneAndUpdate(
        {
          _id: confirmation._id,
          tokenHash,
          userId: user.id,
          status: confirmation.status,
          expiresAt: { $gt: new Date() },
        },
        { $set: { status: "consumed" } },
        { returnDocument: "after", session },
      );
      if (!consumed) {
        throw new ApiError(
          409,
          "PREVIEW_ALREADY_USED",
          "This order preview has already been used.",
        );
      }
      const [order] = await OrderModel.create(
        [
          {
            userId: new Types.ObjectId(user.id),
            confirmationId: confirmation._id,
            status: "PLACED",
            statusHistory: [{ status: "PLACED", at: new Date() }],
            ...confirmation.toObject().preview,
            placedAt: new Date(),
          },
        ],
        { session },
      );
      await CartModel.deleteOne({ userId: user.id }, { session });
      placedOrder = serializeOrder(order);
    });
  } finally {
    await session.endSession();
  }
  if (reconfirmationRequired) {
    response.status(428).json({
      error: {
        code: "RECONFIRMATION_REQUIRED",
        message: "This order exceeds ₹2,000. Review the preview and explicitly confirm it again.",
      },
    });
    return;
  }
  if (!placedOrder) throw new ApiError(500, "ORDER_NOT_CREATED", "The order could not be created.");
  response.status(201).json({ order: placedOrder });
});

function serializeOrder(order: {
  _id: Types.ObjectId;
  status: string;
  statusHistory: Array<{ status: string; at: Date }>;
  restaurantId: string;
  deliveryAddress: DeliveryAddress;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  distanceKm: number | null;
  estimatedDeliveryMinutes: number | null;
  placedAt: Date;
  cancellationReason?: string;
}): object {
  return {
    id: order._id.toString(),
    status: order.status,
    statusHistory: order.statusHistory,
    restaurantId: order.restaurantId,
    deliveryAddress: order.deliveryAddress,
    items: order.items,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    distanceKm: order.distanceKm,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    placedAt: order.placedAt,
    ...(order.cancellationReason ? { cancellationReason: order.cancellationReason } : {}),
  };
}

router.get("/orders", requireAuth, async (request, response) => {
  const user = authUser(request);
  const orders = await OrderModel.find({ userId: user.id }).sort({ placedAt: -1 }).lean().exec();
  response.json({ orders: orders.map(serializeOrder) });
});

router.get("/orders/:id", requireAuth, async (request, response) => {
  const user = authUser(request);
  const id = getRouteParam(request.params.id, "order id");
  if (!mongoose.isValidObjectId(id))
    throw new ApiError(400, "INVALID_ORDER_ID", "The order ID is invalid.");
  const order = await OrderModel.findOne({ _id: id, userId: user.id }).lean().exec();
  if (!order) {
    const exists = await OrderModel.exists({ _id: id });
    if (exists)
      throw new ApiError(403, "ORDER_ACCESS_DENIED", "This order belongs to another user.");
    throw new ApiError(404, "ORDER_NOT_FOUND", "Order was not found.");
  }
  response.json({ order: serializeOrder(order) });
});

router.post("/orders/:id/cancel", requireAuth, async (request, response) => {
  const user = authUser(request);
  const { reason } = cancelOrderSchema.parse(request.body ?? {});
  const id = getRouteParam(request.params.id, "order id");
  if (!mongoose.isValidObjectId(id))
    throw new ApiError(404, "ORDER_NOT_FOUND", "Order was not found.");
  const order = await OrderModel.findOne({ _id: id, userId: user.id });
  if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order was not found.");
  applyOrderStatusTransition(order, "CANCELLED", new Date(), reason);
  if (reason) order.cancellationReason = reason;
  await order.save();
  response.json({ order: serializeOrder(order) });
});

export default router;
