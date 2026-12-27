import { z } from "zod";

export const evaluationProfileSchema = z
  .object({
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: z.array(z.string().trim().min(1).max(80)).max(50),
    city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
    budget: z.number().finite().positive().max(1_000_000),
  })
  .strict();

export const deliveryAddressSchema = z
  .object({
    label: z.string().max(80).optional(),
    street: z.string().min(1).max(240),
    city: z.string().min(1).max(120),
    state: z.string().trim().max(120).optional(),
    postalCode: z.string().trim().max(20).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
  })
  .strict()
  .refine((address) => (address.lat === undefined) === (address.lng === undefined), {
    message: "Latitude and longitude must be supplied together.",
    path: ["lat"],
  });

export const customerPreferencesSchema = z
  .object({
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: z.array(z.string().min(1).max(80)).max(50),
    city: z.string().min(1).max(120),
    budget: z.number().finite().positive().max(1_000_000),
  })
  .strict();

export const customerProfileInputSchema = z
  .object({
    name: z.string().min(1).max(120),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(24)
      .regex(/^\+?[0-9()\s.-]+$/, "Enter a valid phone number.")
      .optional(),
    preferences: customerPreferencesSchema,
    addresses: z.array(deliveryAddressSchema).max(20),
  })
  .strict();

export const customerUserSchema = customerProfileInputSchema.extend({
  id: z.string().min(1),
  email: z.string().email(),
});

export type DeliveryAddress = z.infer<typeof deliveryAddressSchema>;
export type CustomerPreferences = z.infer<typeof customerPreferencesSchema>;
export type CustomerProfileInput = z.infer<typeof customerProfileInputSchema>;
export type CustomerUser = z.infer<typeof customerUserSchema>;

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  timestamp: z.string().datetime(),
  database: z.enum(["connected", "disconnected", "not-configured"]),
});

export const restaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
  delivery_eta_minutes: z.number().int().nonnegative().nullable().optional(),
  image_url: z.string().min(1).nullable().optional(),
});

export const nutritionValuesSchema = z.object({
  caloriesKcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbohydratesG: z.number().nonnegative(),
  totalFatG: z.number().nonnegative(),
  fiberG: z.number().nonnegative(),
  sugarG: z.number().nonnegative(),
  sodiumMg: z.number().nonnegative(),
});

export const dishNutritionSchema = z.object({
  servingSize: z.string().trim().min(1),
  status: z.enum(["verified", "estimated"]),
  source: z.string().trim().min(1),
  values: nutritionValuesSchema,
});

export const dishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()).nullable(),
  nutrition: dishNutritionSchema.nullable().optional(),
  price: z.number().nonnegative(),
  prep_minutes: z.number().int().nonnegative(),
  rating: z.number().min(0).max(5),
  description: z.string().nullable().optional(),
  image_url: z.string().min(1).nullable().optional(),
  category: z.string().min(1).nullable().optional(),
});

export const restaurantFacetsSchema = z.object({
  cities: z.array(z.string().min(1)),
  cuisines: z.array(z.string().min(1)),
  price_bands: z.array(z.number().int().min(1).max(4)),
});

export const restaurantSearchResponseSchema = z.object({
  restaurants: z.array(restaurantSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  page_size: z.number().int().positive(),
});

export const restaurantMenuResponseSchema = z.object({
  dishes: z.array(dishSchema),
  categories: z.array(z.string().min(1)).optional(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type EvaluationProfile = z.infer<typeof evaluationProfileSchema>;
