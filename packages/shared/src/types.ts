import { z } from "zod";
import type {
  dishSchema,
  restaurantFacetsSchema,
  restaurantMenuResponseSchema,
  restaurantSchema,
  restaurantSearchResponseSchema,
} from "./schemas.js";

export type Restaurant = z.infer<typeof restaurantSchema>;
export type Dish = z.infer<typeof dishSchema>;
export type RestaurantFacets = z.infer<typeof restaurantFacetsSchema>;
export type RestaurantSearchResponse = z.infer<typeof restaurantSearchResponseSchema>;
export type RestaurantMenuResponse = z.infer<typeof restaurantMenuResponseSchema>;

export interface RestaurantSearchFilters {
  q?: string;
  dish_query?: string;
  city?: string;
  cuisine?: string;
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  vegetarian?: boolean;
  is_open?: boolean;
  jain_friendly?: boolean;
  price_band?: number;
  min_rating?: number;
  max_delivery_minutes?: number;
  lat?: number;
  lng?: number;
  page?: number;
  page_size?: number;
}

export interface MenuSearchFilters {
  q?: string;
  veg_type?: Dish["veg_type"];
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  jain_friendly?: boolean;
  min_price?: number;
  max_price?: number;
  category?: string;
  available?: boolean;
}
