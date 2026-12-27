import { describe, expect, it } from "@jest/globals";
import {
  dishNutritionSchema,
  dishSchema,
  calculateCartNutrition,
  compareDishNutrition,
  nutritionDisplayRows,
  sortDishesByNutrition,
} from "@twiggy/shared";
import type { DishNutrition } from "@twiggy/shared";
import { extractNutritionDishQuery, formatDishNutritionAnswer } from "./chat.js";

const verifiedNutrition: DishNutrition = {
  servingSize: "1 bowl (300 g)",
  status: "verified",
  source: "Test fixture source",
  values: {
    caloriesKcal: 350,
    proteinG: 12,
    carbohydratesG: 48,
    totalFatG: 10,
    fiberG: 4,
    sugarG: 5,
    sodiumMg: 620,
  },
};

describe("nutrition feature", () => {
  it("extracts exact dish names from direct nutrition questions while leaving comparisons for the assistant", () => {
    expect(extractNutritionDishQuery("How many calories are in veg biryani?")).toBe("veg biryani");
    expect(extractNutritionDishQuery("How much protein is in paneer dosa?")).toBe("paneer dosa");
    expect(extractNutritionDishQuery("Compare calories in dosa and idli")).toBeUndefined();
  });

  it("accepts optional backward-compatible nutrition and distinguishes verified from estimated data", () => {
    expect(
      dishSchema.safeParse({
        id: "D-test",
        restaurant_id: "R-test",
        name: "Test dish",
        veg_type: "veg",
        jain_friendly: false,
        spice_level: 1,
        allergens: [],
        price: 100,
        prep_minutes: 10,
        rating: 4,
      }).success,
    ).toBe(true);
    expect(dishNutritionSchema.safeParse(verifiedNutrition).success).toBe(true);
    expect(
      dishNutritionSchema.parse({ ...verifiedNutrition, status: "estimated", source: "Test estimation fixture" }).status,
    ).toBe("estimated");
    expect(dishNutritionSchema.safeParse(undefined).success).toBe(false);
  });

  it("formats available facts with serving and source, and clearly reports missing facts", () => {
    expect(nutritionDisplayRows(null)).toBeNull();
    expect(nutritionDisplayRows(verifiedNutrition)).toEqual(
      expect.arrayContaining([
        { label: "Calories", value: 350, unit: "kcal" },
        { label: "Protein", value: 12, unit: "g" },
        { label: "Sodium", value: 620, unit: "mg" },
      ]),
    );
    expect(
      formatDishNutritionAnswer([
        { dishId: "d1", restaurantId: "r1", dishName: "Veg Biryani", restaurantName: "Cafe", price: 200, isRestaurantOpen: true, nutrition: verifiedNutrition },
        { dishId: "d2", restaurantId: "r1", dishName: "Idli", restaurantName: "Cafe", price: 80, isRestaurantOpen: true },
      ]),
    ).toContain("Veg Biryani (1 bowl (300 g)): 350 kcal, 12 g protein");
    expect(formatDishNutritionAnswer([{ dishId: "d2", restaurantId: "r1", dishName: "Idli", restaurantName: "Cafe", price: 80, isRestaurantOpen: true }])).toContain("Nutrition information unavailable");
  });

  it("compares dishes and sorts high-protein or lower-calorie dishes only when values exist", () => {
    const dishes = [
      { name: "Biryani", nutrition: verifiedNutrition },
      { name: "Dosa", nutrition: { ...verifiedNutrition, values: { ...verifiedNutrition.values, proteinG: 7, caloriesKcal: 280 } } },
      { name: "Idli", nutrition: null },
    ];
    expect(compareDishNutrition(dishes[0]!, dishes[1]!, "caloriesKcal")).toContain("Biryani has more calories");
    expect(sortDishesByNutrition(dishes, "proteinG", "descending").map((dish) => dish.name)).toEqual(["Biryani", "Dosa"]);
    expect(sortDishesByNutrition(dishes, "caloriesKcal", "ascending").map((dish) => dish.name)).toEqual(["Dosa", "Biryani"]);
  });

  it("multiplies per-serving cart nutrition by quantities and marks partial totals unavailable", () => {
    const result = calculateCartNutrition([
      { dishName: "Veg Biryani", quantity: 2, nutrition: verifiedNutrition },
    ]);
    expect(result.totals?.caloriesKcal).toBe(700);
    expect(result.totals?.proteinG).toBe(24);
    expect(calculateCartNutrition([
      { dishName: "Veg Biryani", quantity: 2, nutrition: verifiedNutrition },
      { dishName: "Idli", quantity: 1 },
    ])).toEqual({ totals: null, missingDishNames: ["Idli"] });
  });
});
