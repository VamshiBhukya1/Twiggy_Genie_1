export interface NutritionValues {
  caloriesKcal: number;
  proteinG: number;
  carbohydratesG: number;
  totalFatG: number;
  fiberG: number;
  sugarG: number;
  sodiumMg: number;
}

export interface DishNutrition {
  servingSize: string;
  status: "verified" | "estimated";
  source: string;
  values: NutritionValues;
}

export interface NutritionCartLine {
  dishName: string;
  quantity: number;
  nutrition?: DishNutrition | null;
}

export function nutritionDisplayRows(nutrition?: DishNutrition | null): Array<{
  label: string;
  value: number;
  unit: string;
}> | null {
  if (!nutrition) return null;
  return [
    { label: "Calories", value: nutrition.values.caloriesKcal, unit: "kcal" },
    { label: "Protein", value: nutrition.values.proteinG, unit: "g" },
    { label: "Carbohydrates", value: nutrition.values.carbohydratesG, unit: "g" },
    { label: "Total fat", value: nutrition.values.totalFatG, unit: "g" },
    { label: "Fiber", value: nutrition.values.fiberG, unit: "g" },
    { label: "Sugar", value: nutrition.values.sugarG, unit: "g" },
    { label: "Sodium", value: nutrition.values.sodiumMg, unit: "mg" },
  ];
}

export function sortDishesByNutrition<T extends { nutrition?: DishNutrition | null }>(
  dishes: T[],
  nutrient: keyof NutritionValues,
  direction: "ascending" | "descending",
): T[] {
  return dishes
    .filter((dish): dish is T & { nutrition: DishNutrition } => Boolean(dish.nutrition))
    .sort((left, right) => {
      const delta = left.nutrition.values[nutrient] - right.nutrition.values[nutrient];
      return direction === "ascending" ? delta : -delta;
    });
}

export function compareDishNutrition(
  left: { name: string; nutrition?: DishNutrition | null },
  right: { name: string; nutrition?: DishNutrition | null },
  nutrient: keyof NutritionValues,
): string {
  const label = nutrient === "caloriesKcal" ? "calories" : nutrient === "proteinG" ? "protein" : nutrient;
  if (!left.nutrition || !right.nutrition) {
    return `Cannot compare ${label}: nutrition information is unavailable for ${[
      !left.nutrition ? left.name : undefined,
      !right.nutrition ? right.name : undefined,
    ]
      .filter(Boolean)
      .join(" and ")}.`;
  }
  const leftValue = left.nutrition.values[nutrient];
  const rightValue = right.nutrition.values[nutrient];
  const winner = leftValue === rightValue ? "have the same" : leftValue > rightValue ? "has more" : "has less";
  const unit = nutrient === "caloriesKcal" ? "kcal" : nutrient === "sodiumMg" ? "mg" : "g";
  return `${left.name} ${winner} ${label}: ${leftValue} ${unit} per ${left.nutrition.servingSize}; ${right.name}: ${rightValue} ${unit} per ${right.nutrition.servingSize}.`;
}

export function calculateCartNutrition(items: NutritionCartLine[]): {
  totals: NutritionValues | null;
  missingDishNames: string[];
} {
  const missingDishNames = items
    .filter((item) => !item.nutrition)
    .map((item) => item.dishName);
  if (missingDishNames.length > 0) return { totals: null, missingDishNames };

  const totals: NutritionValues = {
    caloriesKcal: 0,
    proteinG: 0,
    carbohydratesG: 0,
    totalFatG: 0,
    fiberG: 0,
    sugarG: 0,
    sodiumMg: 0,
  };
  for (const item of items) {
    const values = item.nutrition!.values;
    totals.caloriesKcal += values.caloriesKcal * item.quantity;
    totals.proteinG += values.proteinG * item.quantity;
    totals.carbohydratesG += values.carbohydratesG * item.quantity;
    totals.totalFatG += values.totalFatG * item.quantity;
    totals.fiberG += values.fiberG * item.quantity;
    totals.sugarG += values.sugarG * item.quantity;
    totals.sodiumMg += values.sodiumMg * item.quantity;
  }
  return { totals, missingDishNames: [] };
}
