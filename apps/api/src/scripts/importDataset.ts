import "../config.js";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseCsv } from "csv-parse/sync";
import type { Model } from "mongoose";
import { connectDatabase, DishModel, RestaurantModel, getDatabaseStatus } from "@twiggy/database";
import type { DishRecord, RestaurantRecord } from "@twiggy/database";
import { dishSchema, restaurantSchema } from "@twiggy/shared";
import type { Dish, Restaurant } from "@twiggy/shared";

interface ImportCounts {
  inserted: number;
  updated: number;
  skipped: number;
  invalid: number;
}

export interface DatasetImportReport {
  restaurants: ImportCounts;
  dishes: ImportCounts;
}

interface CsvRecord {
  [key: string]: string;
}

const restaurantFields: Array<keyof Restaurant> = [
  "id",
  "name",
  "city",
  "cuisine",
  "description",
  "lat",
  "lng",
  "rating",
  "open_hours",
  "is_open",
  "price_band",
];
const dishFields: Array<keyof Dish> = [
  "id",
  "restaurant_id",
  "name",
  "veg_type",
  "jain_friendly",
  "spice_level",
  "allergens",
  "nutrition",
  "price",
  "prep_minutes",
  "rating",
];

function counts(): ImportCounts {
  return { inserted: 0, updated: 0, skipped: 0, invalid: 0 };
}

function parseBoolean(value: string | undefined): boolean {
  const normalized = value?.trim().toLocaleLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  throw new Error("Expected a CSV boolean value of true or false.");
}

function csvObject<T>(record: CsvRecord, kind: "restaurant" | "dish"): T {
  const common = {
    id: record.id?.trim(),
    name: record.name?.trim(),
  };
  if (kind === "restaurant") {
    return {
      ...common,
      city: record.city?.trim(),
      cuisine: record.cuisine?.trim(),
      description: record.description ?? "",
      lat: Number(record.lat),
      lng: Number(record.lng),
      rating: Number(record.rating),
      open_hours: record.open_hours ?? "",
      is_open: parseBoolean(record.is_open),
      price_band: Number(record.price_band),
    } as T;
  }
  const nutrientKeys = [
    "calories_kcal",
    "protein_g",
    "carbohydrates_g",
    "total_fat_g",
    "fiber_g",
    "sugar_g",
    "sodium_mg",
  ] as const;
  const nutritionPresent =
    record.nutrition_serving_size?.trim() &&
    record.nutrition_status?.trim() &&
    record.nutrition_source?.trim() &&
    nutrientKeys.every((key) => record[key]?.trim());
  const nutrition = nutritionPresent
    ? {
        servingSize: record.nutrition_serving_size!.trim(),
        status: record.nutrition_status!.trim(),
        source: record.nutrition_source!.trim(),
        values: {
          caloriesKcal: Number(record.calories_kcal),
          proteinG: Number(record.protein_g),
          carbohydratesG: Number(record.carbohydrates_g),
          totalFatG: Number(record.total_fat_g),
          fiberG: Number(record.fiber_g),
          sugarG: Number(record.sugar_g),
          sodiumMg: Number(record.sodium_mg),
        },
      }
    : undefined;
  return {
    ...common,
    restaurant_id: record.restaurant_id?.trim(),
    veg_type: record.veg_type?.trim(),
    jain_friendly: parseBoolean(record.jain_friendly),
    spice_level: Number(record.spice_level),
    allergens: record.allergens
      ? record.allergens
          .split(";")
          .map((item) => item.trim())
          .filter(Boolean)
      : [],
    ...(nutrition ? { nutrition } : {}),
    price: Number(record.price),
    prep_minutes: Number(record.prep_minutes),
    rating: Number(record.rating),
  } as T;
}

function csvRows(content: string): CsvRecord[] {
  return parseCsv(content, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as CsvRecord[];
}

function sameFields<T extends object>(left: T, right: T, fields: readonly string[]): boolean {
  return fields.every(
    (field) =>
      JSON.stringify(Reflect.get(left, field)) === JSON.stringify(Reflect.get(right, field)),
  );
}

function addCsvRecords<T>(
  rows: CsvRecord[],
  kind: "restaurant" | "dish",
  schema: typeof restaurantSchema | typeof dishSchema,
  invalid: Set<string>,
): Map<string, T> {
  const map = new Map<string, T>();
  const duplicateIds = new Set<string>();
  for (const row of rows) {
    const id = row.id?.trim();
    if (!id || map.has(id)) {
      if (id) duplicateIds.add(id);
      continue;
    }
    try {
      const parsed = schema.safeParse(csvObject<unknown>(row, kind));
      if (parsed.success) map.set(id, parsed.data as T);
      else invalid.add(id);
    } catch {
      invalid.add(id || `${kind}-csv-row-${invalid.size + 1}`);
    }
  }
  for (const id of duplicateIds) {
    map.delete(id);
    invalid.add(id);
  }
  return map;
}

async function loadVerifiedRecords(
  directory: string,
): Promise<{ restaurants: Restaurant[]; dishes: DishRecord[]; report: DatasetImportReport }> {
  const [restaurantsJsonText, restaurantsCsvText, dishesJsonText, dishesCsvText] =
    await Promise.all([
      readFile(resolve(directory, "restaurants.json"), "utf8"),
      readFile(resolve(directory, "restaurants.csv"), "utf8"),
      readFile(resolve(directory, "dishes.json"), "utf8"),
      readFile(resolve(directory, "dishes.csv"), "utf8"),
    ]);
  const rawRestaurants: unknown = JSON.parse(restaurantsJsonText);
  const rawDishes: unknown = JSON.parse(dishesJsonText);
  if (!Array.isArray(rawRestaurants) || !Array.isArray(rawDishes)) {
    throw new Error("Dataset JSON files must contain arrays.");
  }

  const report: DatasetImportReport = { restaurants: counts(), dishes: counts() };
  const invalidRestaurantIds = new Set<string>();
  const invalidDishIds = new Set<string>();
  const restaurantsCsv = addCsvRecords<Restaurant>(
    csvRows(restaurantsCsvText),
    "restaurant",
    restaurantSchema,
    invalidRestaurantIds,
  );
  const dishesCsv = addCsvRecords<Dish>(csvRows(dishesCsvText), "dish", dishSchema, invalidDishIds);
  const restaurants: Restaurant[] = [];
  const jsonRestaurantIds = new Set<string>();
  const duplicateRestaurantIds = new Set<string>();

  for (const raw of rawRestaurants) {
    const parsed = restaurantSchema.safeParse(raw);
    if (!parsed.success) {
      report.restaurants.invalid += 1;
      continue;
    }
    const restaurant = parsed.data;
    if (jsonRestaurantIds.has(restaurant.id)) duplicateRestaurantIds.add(restaurant.id);
    jsonRestaurantIds.add(restaurant.id);
  }
  for (const raw of rawRestaurants) {
    const parsed = restaurantSchema.safeParse(raw);
    if (!parsed.success) continue;
    const restaurant = parsed.data;
    const csvRestaurant = restaurantsCsv.get(restaurant.id);
    if (
      duplicateRestaurantIds.has(restaurant.id) ||
      invalidRestaurantIds.has(restaurant.id) ||
      !csvRestaurant ||
      !sameFields(restaurant, csvRestaurant, restaurantFields)
    ) {
      report.restaurants.invalid += 1;
      continue;
    }
    restaurants.push(restaurant);
  }
  for (const id of restaurantsCsv.keys()) {
    if (!jsonRestaurantIds.has(id)) report.restaurants.invalid += 1;
  }
  for (const id of invalidRestaurantIds) {
    if (!jsonRestaurantIds.has(id)) report.restaurants.invalid += 1;
  }

  const validRestaurantIds = new Set(restaurants.map((restaurant) => restaurant.id));
  const jsonDishIds = new Set<string>();
  const duplicateDishIds = new Set<string>();
  const parsedDishes: Dish[] = [];
  for (const raw of rawDishes) {
    const parsed = dishSchema.safeParse(raw);
    if (!parsed.success) {
      report.dishes.invalid += 1;
      continue;
    }
    if (jsonDishIds.has(parsed.data.id)) duplicateDishIds.add(parsed.data.id);
    jsonDishIds.add(parsed.data.id);
    parsedDishes.push(parsed.data);
  }
  const dishes: DishRecord[] = [];
  for (const dish of parsedDishes) {
    const csvDish = dishesCsv.get(dish.id);
    if (
      duplicateDishIds.has(dish.id) ||
      invalidDishIds.has(dish.id) ||
      !csvDish ||
      !sameFields(dish, csvDish, dishFields)
    ) {
      report.dishes.invalid += 1;
      continue;
    }
    if (!validRestaurantIds.has(dish.restaurant_id)) {
      report.dishes.invalid += 1;
      continue;
    }
    dishes.push({ ...dish, available: true });
  }
  for (const id of dishesCsv.keys()) {
    if (!jsonDishIds.has(id)) report.dishes.invalid += 1;
  }
  for (const id of invalidDishIds) {
    if (!jsonDishIds.has(id)) report.dishes.invalid += 1;
  }

  return { restaurants, dishes, report };
}

function sameStoredFields<T extends object>(
  existing: T,
  incoming: T,
  fields: readonly string[],
): boolean {
  return sameFields(existing, incoming, fields);
}

async function upsertRecords<T extends { id: string }>(
  model: Model<T>,
  incoming: T[],
  fields: readonly string[],
): Promise<Pick<ImportCounts, "inserted" | "updated" | "skipped">> {
  const current = await model
    .find({ id: { $in: incoming.map((record) => record.id) } })
    .lean()
    .exec();
  const currentById = new Map(current.map((record) => [record.id, record as unknown as T]));
  const operations: Array<{
    updateOne: { filter: { id: string }; update: { $set: T }; upsert: true };
  }> = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const record of incoming) {
    const existing = currentById.get(record.id);
    if (existing && sameStoredFields(existing, record, fields)) {
      skipped += 1;
      continue;
    }
    if (existing) updated += 1;
    else inserted += 1;
    operations.push({
      updateOne: { filter: { id: record.id }, update: { $set: record }, upsert: true },
    });
  }
  if (operations.length > 0) {
    await model.bulkWrite(operations as Parameters<Model<T>["bulkWrite"]>[0], { ordered: true });
  }
  return { inserted, updated, skipped };
}

export async function importDatasetFromDirectory(directory: string): Promise<DatasetImportReport> {
  const { restaurants, dishes, report } = await loadVerifiedRecords(directory);
  const restaurantCounts = await upsertRecords<RestaurantRecord>(
    RestaurantModel,
    restaurants,
    restaurantFields,
  );
  const dishCounts = await upsertRecords<DishRecord>(DishModel, dishes, dishFields);
  report.restaurants = { ...restaurantCounts, invalid: report.restaurants.invalid };
  report.dishes = { ...dishCounts, invalid: report.dishes.invalid };
  return report;
}

function findDatasetDirectory(): string {
  const configured = process.env.DATASET_DIR;
  const candidates = configured
    ? [resolve(process.cwd(), configured)]
    : [
        resolve(process.cwd(), "dataset"),
        resolve(process.cwd(), "twiggy_genie_v1"),
        resolve(process.cwd(), "../../dataset"),
        resolve(process.cwd(), "../../twiggy_genie_v1"),
      ];
  const directory = candidates.find(
    (candidate) =>
      existsSync(resolve(candidate, "restaurants.json")) &&
      existsSync(resolve(candidate, "restaurants.csv")) &&
      existsSync(resolve(candidate, "dishes.json")) &&
      existsSync(resolve(candidate, "dishes.csv")),
  );
  if (!directory) {
    throw new Error(
      "Dataset files were not found. Set DATASET_DIR or place the official files in dataset/.",
    );
  }
  return directory;
}

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not configured. Set it in the local .env before importing.");
  }
  try {
    await connectDatabase(uri);
  } catch {
    throw new Error(
      "MongoDB connection failed. Check MONGODB_URI and Atlas network/access settings.",
    );
  }
  if (getDatabaseStatus() !== "connected") {
    throw new Error("MongoDB did not connect; the dataset was not imported.");
  }
  const report = await importDatasetFromDirectory(findDatasetDirectory());
  console.log("Dataset import complete:", JSON.stringify(report));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main()
    .catch((error: unknown) => {
      console.error(
        "Dataset import failed:",
        error instanceof Error ? error.message : "unknown error",
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      const { disconnectDatabase } = await import("@twiggy/database");
      await disconnectDatabase();
    });
}
