import { DishModel, OrderModel, RestaurantModel } from "@twiggy/database";
import type { DishRecord, UserPreferences } from "@twiggy/database";
import {
  dishMatchesDiet,
  findDishAllergenConflict,
  hasCompleteDishAllergenInformation,
  isRestaurantOpenNow,
} from "./orderRules.js";

export interface RecommendationUser {
  id: string;
  preferences: UserPreferences;
  recommendationsUseOrderHistory?: boolean;
}

export interface RecommendationOptions {
  city?: string;
  budget?: number;
  cuisine?: string;
  limit?: number;
}

export interface RecommendationDish {
  dishId: string;
  restaurantId: string;
  dishName: string;
  restaurantName: string;
  city: string;
  cuisine: string;
  price: number;
  rating: number;
  imageUrl?: string;
  nutrition?: DishRecord["nutrition"];
  available: true;
  isRestaurantOpen: true;
  reasons: string[];
}

export interface RecommendationRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  imageUrl?: string;
  isOpen: true;
  reasons: string[];
}

export interface RecommendationResponse {
  personalized: boolean;
  city: string | null;
  budget: number | null;
  orderHistoryUsed: boolean;
  scoring: { method: string; hardFilters: string[]; weights: Record<string, number> };
  dishes: RecommendationDish[];
  restaurants: RecommendationRestaurant[];
  learningSummary: {
    completedOrdersAnalyzed: number;
    frequentCuisines: string[];
    frequentlyOrderedDishes: string[];
  } | null;
}

interface HistorySignals {
  orderCount: number;
  restaurants: Map<string, number>;
  cuisines: Map<string, number>;
  dishes: Map<string, number>;
  frequentCuisines: string[];
  frequentDishes: string[];
}

const defaultWeights = {
  rating: 40,
  dishHistory: 25,
  restaurantHistory: 20,
  cuisine: 15,
};

function weight(name: keyof typeof defaultWeights): number {
  const configured = Number(process.env[`RECOMMENDATION_WEIGHT_${name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}`]);
  return Number.isFinite(configured) && configured >= 0 && configured <= 100
    ? configured
    : defaultWeights[name];
}

function hasKnownAllergens(dish: DishRecord, allergens: string[]): boolean {
  if (!Array.isArray(dish.allergens)) return false;
  if (allergens.length === 0) return true;
  return hasCompleteDishAllergenInformation(dish) && !findDishAllergenConflict(dish, allergens);
}

async function readHistory(userId: string): Promise<HistorySignals> {
  const orders = await OrderModel.find({ userId, status: "DELIVERED" })
    .sort({ placedAt: -1 })
    .limit(500)
    .select("restaurantId items.dishId items.name items.quantity")
    .lean()
    .exec();
  const restaurants = new Map<string, number>();
  const dishes = new Map<string, number>();
  for (const order of orders) {
    restaurants.set(order.restaurantId, (restaurants.get(order.restaurantId) ?? 0) + 1);
    for (const item of order.items) {
      dishes.set(item.dishId, (dishes.get(item.dishId) ?? 0) + item.quantity);
    }
  }
  const restaurantRows = restaurants.size
    ? await RestaurantModel.find({ id: { $in: [...restaurants.keys()] } }).select("id cuisine").lean().exec()
    : [];
  const cuisines = new Map<string, number>();
  for (const restaurant of restaurantRows) {
    cuisines.set(restaurant.cuisine, (cuisines.get(restaurant.cuisine) ?? 0) + (restaurants.get(restaurant.id) ?? 0));
  }
  const dishRows = dishes.size
    ? await DishModel.find({ id: { $in: [...dishes.keys()] } }).select("id name").lean().exec()
    : [];
  const dishNames = new Map(dishRows.map((dish) => [dish.id, dish.name]));
  return {
    orderCount: orders.length,
    restaurants,
    cuisines,
    dishes,
    frequentCuisines: [...cuisines].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([cuisine]) => cuisine),
    frequentDishes: [...dishes]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([dishId]) => dishNames.get(dishId))
      .filter((name): name is string => Boolean(name)),
  };
}

export async function getPersonalizedRecommendations(
  user: RecommendationUser | null,
  options: RecommendationOptions = {},
): Promise<RecommendationResponse> {
  const personalized = user !== null;
  const city = user ? user.preferences.city : options.city;
  const budget = user
    ? Math.min(user.preferences.budget, options.budget ?? Infinity)
    : options.budget;
  const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? 8)));
  const orderHistoryUsed = Boolean(user && user.recommendationsUseOrderHistory !== false);
  const scoring = {
    method: "Weighted ranking after safety, availability, opening, city, cuisine, and budget filters.",
    hardFilters: ["saved city", "requested cuisine", "saved diet", "saved allergens", "available dish", "open restaurant", "budget"],
    weights: Object.fromEntries(Object.keys(defaultWeights).map((key) => [key, weight(key as keyof typeof defaultWeights)])),
  };
  const history = user && orderHistoryUsed
    ? await readHistory(user.id)
    : { orderCount: 0, restaurants: new Map(), cuisines: new Map(), dishes: new Map(), frequentCuisines: [], frequentDishes: [] };

  const restaurantQuery: Record<string, unknown> = {};
  if (city) restaurantQuery.city = new RegExp(`^${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  if (options.cuisine) restaurantQuery.cuisine = new RegExp(`^${options.cuisine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const restaurants = await RestaurantModel.find(restaurantQuery).lean().exec();
  const openRestaurants = restaurants.filter((restaurant) => isRestaurantOpenNow(restaurant));
  const restaurantById = new Map(openRestaurants.map((restaurant) => [restaurant.id, restaurant]));
  if (restaurantById.size === 0) {
    return {
      personalized,
      city: city ?? null,
      budget: budget ?? null,
      orderHistoryUsed,
      scoring,
      dishes: [],
      restaurants: [],
      learningSummary: personalized && orderHistoryUsed
        ? { completedOrdersAnalyzed: history.orderCount, frequentCuisines: history.frequentCuisines, frequentlyOrderedDishes: history.frequentDishes }
        : null,
    };
  }

  const query: Record<string, unknown> = {
    restaurant_id: { $in: [...restaurantById.keys()] },
    available: true,
  };
  if (budget !== undefined) query.price = { $lte: budget };
  const dishes = await DishModel.find(query).lean().exec();
  const eligible = dishes.filter((dish) =>
    Array.isArray(dish.allergens) &&
    (!user || dishMatchesDiet(dish, user.preferences.diet)) &&
    (!user || hasKnownAllergens(dish, user.preferences.allergens)),
  );

  const ranked = eligible.map((dish) => {
    const restaurant = restaurantById.get(dish.restaurant_id)!;
    const priorDishCount = history.dishes.get(dish.id) ?? 0;
    const priorRestaurantCount = history.restaurants.get(restaurant.id) ?? 0;
    const priorCuisineCount = history.cuisines.get(restaurant.cuisine) ?? 0;
    const score =
      (Math.max(0, Math.min(5, restaurant.rating)) / 5) * weight("rating") +
      Math.min(1, priorDishCount) * weight("dishHistory") +
      Math.min(1, priorCuisineCount / 5) * weight("cuisine") +
      Math.min(1, priorRestaurantCount / 5) * weight("restaurantHistory");
    const reasons: string[] = [];
    if (city) reasons.push(`Available in ${restaurant.city}.`);
    if (user) {
      const dietLabel = user.preferences.diet === "nonveg"
        ? "non-vegetarian"
        : user.preferences.diet === "eggetarian"
          ? "eggetarian"
          : user.preferences.diet === "jain"
            ? "Jain"
            : "vegetarian";
      reasons.push(`Matches your ${dietLabel} preference.`);
    }
    if (budget !== undefined) reasons.push(`Within your ₹${budget} budget.`);
    if (priorDishCount > 0) reasons.push(`A dish you have ordered before (${priorDishCount} times).`);
    if (priorRestaurantCount > 0) reasons.push("From a restaurant you have ordered from before.");
    if (priorCuisineCount > 0) reasons.push(`Matches a cuisine you order often: ${restaurant.cuisine}.`);
    reasons.push(`Rated ${restaurant.rating.toFixed(1)} out of 5.`);
    reasons.push("Available now; restaurant is open.");
    const item: RecommendationDish = {
      dishId: dish.id,
      restaurantId: restaurant.id,
      dishName: dish.name,
      restaurantName: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      price: dish.price,
      rating: restaurant.rating,
      available: true,
      isRestaurantOpen: true,
      reasons,
      ...(dish.image_url ? { imageUrl: dish.image_url } : {}),
      ...(dish.nutrition ? { nutrition: dish.nutrition } : {}),
    };
    return { item, restaurant, score, priorDishCount, priorRestaurantCount, priorCuisineCount };
  });
  ranked.sort((left, right) => right.score - left.score || right.restaurant.rating - left.restaurant.rating || left.item.price - right.item.price || left.item.dishId.localeCompare(right.item.dishId));
  const selected = ranked.slice(0, limit);
  const restaurantRanks = new Map<string, typeof selected[number]>();
  for (const row of selected) {
    const previous = restaurantRanks.get(row.restaurant.id);
    if (!previous || row.score > previous.score) restaurantRanks.set(row.restaurant.id, row);
  }
  const recommendedRestaurants = [...restaurantRanks.values()]
    .sort((a, b) => b.score - a.score || b.restaurant.rating - a.restaurant.rating)
    .slice(0, Math.min(6, limit))
    .map(({ restaurant, priorRestaurantCount, priorCuisineCount }) => ({
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      isOpen: true as const,
      reasons: [
        ...(city ? [`Available in ${restaurant.city}.`] : []),
        ...(priorRestaurantCount > 0 ? ["From a restaurant you have ordered from before."] : []),
        ...(priorCuisineCount > 0 ? [`Matches a cuisine you order often: ${restaurant.cuisine}.`] : []),
        `Rated ${restaurant.rating.toFixed(1)} out of 5.`,
        "Open now.",
      ],
      ...(restaurant.image_url ? { imageUrl: restaurant.image_url } : {}),
    }));
  return {
    personalized,
    city: city ?? null,
    budget: budget ?? null,
    orderHistoryUsed,
    scoring,
    dishes: selected.map(({ item }) => item),
    restaurants: recommendedRestaurants,
    learningSummary: personalized && orderHistoryUsed
      ? { completedOrdersAnalyzed: history.orderCount, frequentCuisines: history.frequentCuisines, frequentlyOrderedDishes: history.frequentDishes }
      : null,
  };
}
