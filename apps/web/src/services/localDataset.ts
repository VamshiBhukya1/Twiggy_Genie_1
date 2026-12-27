import restaurantData from "../../../../twiggy_genie_v1/restaurants.json";
import dishData from "../../../../twiggy_genie_v1/dishes.json";
import { dishSchema, restaurantSchema } from "@twiggy/shared";
import type { Dish, Restaurant } from "@twiggy/shared";

// The bundled source is the existing canonical dataset (120 restaurants / 3,000 dishes).
const restaurants = restaurantData.map((entry) => restaurantSchema.parse(entry));
const dishes = dishData.map((entry) => dishSchema.parse(entry));

export const localRestaurantFacets = {
  cities: [...new Set(restaurants.map((entry) => entry.city))].sort(),
  cuisines: [...new Set(restaurants.map((entry) => entry.cuisine))].sort(),
  price_bands: [...new Set(restaurants.map((entry) => entry.price_band))].sort(),
};

export function getLocalRestaurants(): Restaurant[] {
  return restaurants;
}

export function getLocalRestaurant(id: string): Restaurant | undefined {
  return restaurants.find((entry) => entry.id === id);
}

export function getLocalMenu(id: string): Dish[] {
  return dishes.filter((entry) => entry.restaurant_id === id);
}

export function getLocalDishes(): Dish[] {
  return dishes;
}
