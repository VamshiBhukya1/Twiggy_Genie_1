import {
  restaurantFacetsSchema,
  restaurantMenuResponseSchema,
  restaurantSchema,
  restaurantSearchResponseSchema,
} from "@twiggy/shared";
import type {
  Dish,
  MenuSearchFilters,
  Restaurant,
  RestaurantFacets,
  RestaurantSearchFilters,
  RestaurantSearchResponse,
} from "@twiggy/shared";
import { normalizeSearchQuery } from "@twiggy/shared";
import { apiRequest } from "./apiClient";

function throwInvalidResponse(label: string, message: string): never {
  throw new Error(`Commerce API returned invalid ${label}: ${message}`);
}

export async function getRestaurantFacets(): Promise<RestaurantFacets> {
  const response = await apiRequest("/api/restaurants/filters");
  const result = restaurantFacetsSchema.safeParse(await response.json());
  if (!result.success) {
    throwInvalidResponse(
      "restaurant filter options",
      result.error.issues[0]?.message ?? "unknown validation error",
    );
  }
  return result.data;
}

export async function searchRestaurants(
  filters: RestaurantSearchFilters = {},
): Promise<RestaurantSearchResponse> {
  const params = new URLSearchParams();
  const query = filters.q
    ? normalizeSearchQuery(filters.q, filters.city ? [filters.city] : [])
    : "";
  const dishQuery = filters.dish_query
    ? normalizeSearchQuery(filters.dish_query, filters.city ? [filters.city] : [])
    : "";
  if (query) params.set("q", query);
  if (dishQuery) params.set("dish_query", dishQuery);
  if (filters.city) params.set("city", filters.city);
  if (filters.cuisine) params.set("cuisine", filters.cuisine);
  if (filters.vegetarian) params.set("vegetarian", "true");
  else if (filters.vegetarian === false) params.set("vegetarian", "false");
  if (filters.is_open !== undefined) params.set("is_open", String(filters.is_open));
  if (filters.jain_friendly) params.set("jain_friendly", "true");
  if (filters.price_band !== undefined) params.set("price_band", String(filters.price_band));
  if (filters.min_rating !== undefined) params.set("min_rating", String(filters.min_rating));
  if (filters.max_delivery_minutes !== undefined) {
    params.set("max_delivery_minutes", String(filters.max_delivery_minutes));
  }
  if (filters.page !== undefined) params.set("page", String(filters.page));
  if (filters.page_size !== undefined) params.set("page_size", String(filters.page_size));

  const searchParams = params.size > 0 ? `?${params.toString()}` : "";
  const response = await apiRequest(`/api/restaurants${searchParams}`);
  const result = restaurantSearchResponseSchema.safeParse(await response.json());
  if (!result.success) {
    throwInvalidResponse(
      "restaurant search results",
      result.error.issues[0]?.message ?? "unknown validation error",
    );
  }
  return result.data;
}

export async function getRestaurant(id: string): Promise<Restaurant> {
  const response = await apiRequest(`/api/restaurants/${encodeURIComponent(id)}`);
  const result = restaurantSchema.safeParse(await response.json());
  if (!result.success) {
    throwInvalidResponse(
      "restaurant details",
      result.error.issues[0]?.message ?? "unknown validation error",
    );
  }
  return result.data;
}

export async function getRestaurantMenu(
  restaurantId: string,
  filters: MenuSearchFilters = {},
): Promise<{ dishes: Dish[]; categories: string[] }> {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.veg_type) params.set("veg_type", filters.veg_type);
  if (filters.jain_friendly) params.set("jain_friendly", "true");
  if (filters.min_price !== undefined) params.set("min_price", String(filters.min_price));
  if (filters.max_price !== undefined) params.set("max_price", String(filters.max_price));
  if (filters.category) params.set("category", filters.category);

  const query = params.size > 0 ? `?${params.toString()}` : "";
  const response = await apiRequest(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${query}`,
  );
  const result = restaurantMenuResponseSchema.safeParse(await response.json());
  if (!result.success) {
    throwInvalidResponse(
      "restaurant menu",
      result.error.issues[0]?.message ?? "unknown validation error",
    );
  }
  return {
    dishes: result.data.dishes,
    categories: result.data.categories ?? [],
  };
}

export async function addDishToCart(
  dish: Pick<Dish, "id" | "restaurant_id">,
  quantity: number,
): Promise<void> {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error("Choose a quantity of at least one.");
  }

  await apiRequest("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({
      dishId: dish.id,
      restaurantId: dish.restaurant_id,
      quantity,
    }),
  });
}
