import type {
  DeliveryAddress,
  DishRecord,
  OrderStatus,
  OrderStatusEntry,
  RestaurantRecord,
  UserPreferences,
} from "@twiggy/database";
import { ApiError } from "./errors.js";

export const RESTAURANT_TIME_ZONE = "Asia/Kolkata";

/** The dataset's is_open flag is an operator availability switch; open_hours is the daily schedule. */
export function isRestaurantOpenNow(
  restaurant: Pick<RestaurantRecord, "is_open" | "open_hours">,
  now = new Date(),
): boolean {
  if (!restaurant.is_open) return false;
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(restaurant.open_hours.trim());
  if (!match) return false;
  const [, openHour, openMinute, closeHour, closeMinute] = match;
  const clockValues = [openHour, openMinute, closeHour, closeMinute].map(Number);
  if (
    clockValues.some((value) => !Number.isInteger(value)) ||
    Number(openHour) > 23 ||
    Number(closeHour) > 23 ||
    Number(openMinute) > 59 ||
    Number(closeMinute) > 59
  ) return false;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: RESTAURANT_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const current = part("hour") * 60 + part("minute");
  const opens = Number(openHour) * 60 + Number(openMinute);
  const closes = Number(closeHour) * 60 + Number(closeMinute);
  if ([current, opens, closes].some((value) => !Number.isFinite(value) || value >= 1440)) return false;
  return opens <= closes ? current >= opens && current < closes : current >= opens || current < closes;
}

export function hasDeliveryCoordinates(
  address: Pick<DeliveryAddress, "lat" | "lng"> | null | undefined,
): address is Pick<DeliveryAddress, "lat" | "lng"> & { lat: number; lng: number } {
  return (
    Number.isFinite(address?.lat) &&
    Number.isFinite(address?.lng) &&
    address!.lat! >= -90 &&
    address!.lat! <= 90 &&
    address!.lng! >= -180 &&
    address!.lng! <= 180
  );
}

export function normalizeAllergen(allergen: string): string {
  const normalized = allergen
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/s$/, "");
  const aliases: Record<string, string> = {
    egg: "egg",
    eggs: "egg",
    peanut: "peanut",
    peanuts: "peanut",
    sesame: "sesame",
    shellfish: "shellfish",
    milk: "dairy",
    lactose: "dairy",
    wheat: "gluten",
    barley: "gluten",
    rye: "gluten",
    soya: "soy",
    almond: "tree nut",
    cashew: "tree nut",
    walnut: "tree nut",
    pecan: "tree nut",
    pistachio: "tree nut",
    hazelnut: "tree nut",
    "brazil nut": "tree nut",
    macadamia: "tree nut",
    shrimp: "shellfish",
    prawn: "shellfish",
    crab: "shellfish",
    lobster: "shellfish",
  };
  return aliases[normalized] ?? normalized;
}

export function findDishAllergenConflict(dish: DishRecord, allergens: string[]): string | undefined {
  if (!Array.isArray(dish.allergens)) return undefined;
  const knownAllergens = new Set(dish.allergens.map(normalizeAllergen));
  for (const allergen of allergens) {
    if (knownAllergens.has(normalizeAllergen(allergen))) return allergen;
  }
  return undefined;
}

export function hasCompleteDishAllergenInformation(dish: DishRecord): boolean {
  return Array.isArray(dish.allergens);
}

export function assertValidSavedProfile(value: unknown): asserts value is UserPreferences {
  if (!value || typeof value !== "object") {
    throw new ApiError(428, "PROFILE_UPDATE_REQUIRED", "Please update your saved dietary profile before ordering food.");
  }
  const profile = value as Partial<UserPreferences>;
  if (
    !["veg", "nonveg", "eggetarian", "jain"].includes(profile.diet as string) ||
    !Array.isArray(profile.allergens) ||
    profile.allergens.some((allergen) => typeof allergen !== "string" || !allergen.trim()) ||
    typeof profile.city !== "string" || !profile.city.trim() ||
    typeof profile.budget !== "number" || !Number.isFinite(profile.budget) || profile.budget <= 0
  ) {
    throw new ApiError(428, "PROFILE_UPDATE_REQUIRED", "Please update your saved dietary profile before ordering food.");
  }
}

export function distanceInKilometers(
  origin: Pick<RestaurantRecord, "lat" | "lng">,
  destination: Pick<DeliveryAddress, "lat" | "lng"> & { lat: number; lng: number },
): number {
  const radians = (degrees: number) => degrees * (Math.PI / 180);
  const latitudeDelta = radians(destination.lat - origin.lat);
  const longitudeDelta = radians(destination.lng - origin.lng);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(origin.lat)) *
      Math.cos(radians(destination.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA));
}

export function calculateDeliveryEta(prepMinutes: number, distanceKm: number): number {
  const averageDeliverySpeedKmh = deliverySpeedKmh();
  const travelMinutes = Math.ceil((distanceKm / averageDeliverySpeedKmh) * 60);
  return prepMinutes + travelMinutes;
}

export function deliverySpeedKmh(): number {
  const configuredSpeed = process.env.DELIVERY_SPEED_KMH;
  const speed = configuredSpeed === undefined ? 20 : Number(configuredSpeed);
  if (!Number.isFinite(speed) || speed <= 0 || speed > 100) {
    throw new ApiError(
      503,
      "ETA_NOT_CONFIGURED",
      "DELIVERY_SPEED_KMH must be a value greater than 0 and no greater than 100.",
    );
  }
  return speed;
}

export function dishMatchesDiet(dish: DishRecord, diet: UserPreferences["diet"]): boolean {
  const menuText = `${dish.name} ${dish.description ?? ""}`.normalize("NFKC");
  const explicitlyMeat = /\b(?:chicken|mutton|lamb|beef|pork|fish|prawn|shrimp|crab|lobster|meat)\b/i.test(menuText);
  const explicitlyVegetarian = /\b(?:vegetarian|veg)\b/i.test(dish.name);
  if (dish.veg_type === "veg" && explicitlyMeat) return false;
  if (dish.veg_type !== "veg" && explicitlyVegetarian) return false;
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
  return false;
}

export function assertOrderConstraints(
  restaurant: RestaurantRecord,
  items: Array<{ dish: DishRecord; quantity: number }>,
  preferences: UserPreferences,
  allowUnknownAllergenInformation = false,
): number {
  if (!isRestaurantOpenNow(restaurant)) {
    throw new ApiError(
      409,
      "RESTAURANT_CLOSED",
      "This restaurant is closed and cannot accept orders.",
    );
  }
  if (items.length === 0) {
    throw new ApiError(400, "EMPTY_ORDER", "Add at least one dish before previewing an order.");
  }

  let subtotal = 0;
  for (const { dish, quantity } of items) {
    if (dish.restaurant_id !== restaurant.id) {
      throw new ApiError(
        400,
        "RESTAURANT_MISMATCH",
        "All order items must belong to the selected restaurant.",
      );
    }
    if (!dish.available) {
      throw new ApiError(409, "DISH_UNAVAILABLE", `${dish.name} is currently unavailable.`);
    }
    if (!dishMatchesDiet(dish, preferences.diet)) {
      throw new ApiError(
        422,
        "DIETARY_RESTRICTION",
        `${dish.name} does not meet the saved dietary preference.`,
      );
    }
    if (preferences.diet === "jain" && !dish.jain_friendly) {
      throw new ApiError(
        422,
        "DIETARY_RESTRICTION",
        `${dish.name} is not verified as Jain-friendly.`,
      );
    }

    if (preferences.allergens.length > 0) {
      const conflict = findDishAllergenConflict(dish, preferences.allergens);
      if (conflict) {
        throw new ApiError(
          422,
          "ALLERGEN_RESTRICTION",
          `${dish.name} contains ${conflict}, which conflicts with the allergy saved in your profile.`,
        );
      }
      if (
        !allowUnknownAllergenInformation &&
        !Array.isArray(dish.allergens)
      ) {
        throw new ApiError(
          422,
          "ALLERGEN_INFORMATION_UNAVAILABLE",
          `Allergen information for ${dish.name} is unavailable, so it cannot be ordered safely.`,
        );
      }
    }

    subtotal += dish.price * quantity;
  }

  if (subtotal > preferences.budget) {
    throw new ApiError(
      422,
      "BUDGET_EXCEEDED",
      `The order total ₹${subtotal.toFixed(2)} exceeds the saved budget of ₹${preferences.budget.toFixed(2)}.`,
    );
  }
  return subtotal;
}

const allowedOrderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function assertOrderStatusTransition(current: OrderStatus, next: OrderStatus): void {
  if (!allowedOrderTransitions[current].includes(next)) {
    throw new ApiError(
      409,
      "INVALID_ORDER_TRANSITION",
      `An order cannot transition from ${current} to ${next}.`,
    );
  }
}

export function applyOrderStatusTransition(
  order: { status: OrderStatus; statusHistory: OrderStatusEntry[] },
  next: OrderStatus,
  at = new Date(),
  reason?: string,
): void {
  assertOrderStatusTransition(order.status, next);
  order.status = next;
  order.statusHistory.push({ status: next, at, ...(reason ? { reason } : {}) });
}
