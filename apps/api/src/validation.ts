import { z } from "zod";

const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
const queryBooleanSchema = z.enum(["true", "false"]).transform((value) => value === "true");
const addressSchema = z
  .object({
    label: z.string().trim().max(80).optional(),
    street: z.string().trim().min(1).max(240),
    city: z.string().trim().min(1).max(120),
    state: z.string().trim().min(1).max(120).optional(),
    postalCode: z.string().trim().min(3).max(20).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
  })
  .strict()
  .refine((address) => (address.lat === undefined) === (address.lng === undefined), {
    message: "Latitude and longitude must be supplied together.",
    path: ["lat"],
  });
const preferencesSchema = z
  .object({
    diet: dietSchema,
    allergens: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    city: z.string().trim().min(1).max(120),
    budget: z.number().finite().positive().max(1_000_000),
  })
  .strict();

export const evaluationTokenSchema = z
  .object({
    diet: dietSchema,
    allergens: z.array(z.string().trim().min(1).max(80)).max(50),
    city: z.string().trim().min(1).max(120),
    budget: z.number().finite().positive().max(1_000_000),
  })
  .strict();

export const signupSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(24)
      .regex(/^\+?[0-9()\s.-]+$/, "Enter a valid phone number.")
      .optional(),
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((email) => email.toLocaleLowerCase()),
    password: z.string().min(12).max(128),
    preferences: preferencesSchema,
    addresses: z.array(addressSchema).max(20).default([]),
  })
  .strict();

export const customerProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(24)
      .regex(/^\+?[0-9()\s.-]+$/, "Enter a valid phone number.")
      .optional(),
    preferences: preferencesSchema,
    addresses: z.array(addressSchema).max(20),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((email) => email.toLocaleLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();

export const chatMessageSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(128).nullable().optional(),
    message: z.string().trim().min(1).max(4_000),
  })
  .strict();

export const restaurantSearchSchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    dish_query: z.string().trim().min(1).max(120).optional(),
    city: z.string().trim().min(1).max(120).optional(),
    cuisine: z.string().trim().min(1).max(120).optional(),
    diet: dietSchema.optional(),
    vegetarian: queryBooleanSchema.optional(),
    jain_friendly: queryBooleanSchema.optional(),
    min_spice_level: z.coerce.number().int().min(0).max(5).optional(),
    price_band: z.coerce.number().int().min(1).max(4).optional(),
    max_price: z.coerce.number().finite().nonnegative().max(1_000_000).optional(),
    price_below: z.coerce.number().finite().positive().max(1_000_000).optional(),
    min_rating: z.coerce.number().min(0).max(5).optional(),
    max_delivery_minutes: z.coerce.number().int().positive().max(240).optional(),
    is_open: queryBooleanSchema.optional(),
    lat: z.coerce.number().finite().min(-90).max(90).optional(),
    lng: z.coerce.number().finite().min(-180).max(180).optional(),
    page: z.coerce.number().int().positive().default(1),
    page_size: z.coerce.number().int().positive().max(100).default(5),
  })
  .strict()
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
    message: "lat and lng must be supplied together.",
    path: ["lat"],
  });

export const menuSearchSchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    dish_name: z.string().trim().min(1).max(120).optional(),
    veg_type: z.enum(["veg", "egg", "nonveg"]).optional(),
    vegetarian: queryBooleanSchema.optional(),
    diet: dietSchema.optional(),
    jain_friendly: queryBooleanSchema.optional(),
    min_price: z.coerce.number().min(0).optional(),
    max_price: z.coerce.number().min(0).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    available: queryBooleanSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.min_price === undefined ||
      value.max_price === undefined ||
      value.min_price <= value.max_price,
    {
      message: "min_price cannot be greater than max_price.",
      path: ["min_price"],
    },
  );

export const dishSearchSchema = z
  .object({
    dishName: z.string().trim().min(1).max(120).optional(),
    dish_name: z.string().trim().min(1).max(120).optional(),
    city: z.string().trim().min(1).max(120).optional(),
    cuisine: z.string().trim().min(1).max(120).optional(),
    maxPrice: z.coerce.number().finite().nonnegative().max(1_000_000).optional(),
    max_price: z.coerce.number().finite().nonnegative().max(1_000_000).optional(),
    maxDeliveryEta: z.coerce.number().int().positive().max(240).optional(),
    max_delivery_eta: z.coerce.number().int().positive().max(240).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.dishName ?? value.dish_name), {
    message: "dishName is required.",
    path: ["dishName"],
  });

export const cartItemSchema = z
  .object({
    dishId: z.string().trim().min(1).max(64),
    restaurantId: z.string().trim().min(1).max(64),
    quantity: z.number().int().min(1).max(99),
    customization: z.string().trim().max(500).optional(),
    budgetLimit: z.number().finite().positive().max(1_000_000).optional(),
  })
  .strict();

export const cartQuantitySchema = z
  .object({
    quantity: z.number().int().min(1).max(99),
    dishId: z.string().trim().min(1).max(64).optional(),
    budgetLimit: z.number().finite().positive().max(1_000_000).optional(),
  })
  .strict();

export const orderPreviewSchema = z
  .object({
    deliveryAddress: addressSchema.optional(),
    budgetLimit: z.number().finite().positive().max(1_000_000).optional(),
  })
  .strict();

export const geocodeAddressSchema = z
  .object({
    street: z.string().trim().min(3).max(240),
    city: z.string().trim().min(2).max(120),
    state: z.string().trim().min(2).max(120),
    postalCode: z.string().trim().min(3).max(20),
  })
  .strict();

export const placeOrderSchema = z
  .object({
    confirmationId: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    confirmed: z.boolean(),
    reconfirmed: z.boolean().optional(),
  })
  .strict();

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const recommendationsQuerySchema = z
  .object({
    city: z.string().trim().min(1).max(120).optional(),
    budget: z.coerce.number().finite().positive().max(1_000_000).optional(),
    cuisine: z.string().trim().min(1).max(120).optional(),
    limit: z.coerce.number().int().min(1).max(20).optional(),
  })
  .strict();
