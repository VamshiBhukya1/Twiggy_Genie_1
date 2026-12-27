import mongoose, { Schema, model } from "mongoose";
import type { Model, Types } from "mongoose";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type OrderStatus =
  "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type ConfirmationStatus = "awaiting_confirmation" | "awaiting_reconfirmation" | "consumed";

export interface DeliveryAddress {
  label?: string;
  street: string;
  city: string;
  state?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
}

export interface UserPreferences {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

export interface UserRecord {
  name: string;
  phone?: string;
  email: string;
  passwordHash?: string;
  isEvaluationUser: boolean;
  tokenVersion: number;
  preferences: UserPreferences;
  addresses: DeliveryAddress[];
  recommendationsUseOrderHistory?: boolean;
}

export interface RestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  delivery_eta_minutes?: number | null;
  image_url?: string | null;
}

export interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  nutrition?: {
    servingSize: string;
    status: "verified" | "estimated";
    source: string;
    values: {
      caloriesKcal: number;
      proteinG: number;
      carbohydratesG: number;
      totalFatG: number;
      fiberG: number;
      sugarG: number;
      sodiumMg: number;
    };
  } | null;
  price: number;
  prep_minutes: number;
  rating: number;
  description?: string | null;
  image_url?: string | null;
  category?: string | null;
  available: boolean;
}

export interface CartItemRecord {
  _id?: Types.ObjectId;
  dishId: string;
  quantity: number;
  customization?: string;
}

export interface CartRecord {
  userId: Types.ObjectId;
  restaurantId: string;
  revision: number;
  items: CartItemRecord[];
}

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  prepMinutes: number;
  veg_type: DishRecord["veg_type"];
  jain_friendly: boolean;
  allergens: string[] | null;
  nutrition?: DishRecord["nutrition"];
  customization?: string;
}

export interface OrderPreviewSnapshot {
  restaurantId: string;
  deliveryAddress: DeliveryAddress;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  distanceKm: number | null;
  estimatedDeliveryMinutes: number | null;
}

export interface OrderRecord extends OrderPreviewSnapshot {
  userId: Types.ObjectId;
  confirmationId: Types.ObjectId;
  status: OrderStatus;
  statusHistory: OrderStatusEntry[];
  placedAt: Date;
  cancellationReason?: string;
}

export interface ConversationMessageRecord {
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

export interface ConversationRecord {
  userId: Types.ObjectId;
  messages: ConversationMessageRecord[];
  agentState?: {
    city?: string;
    restaurantId?: string;
    dishId?: string;
    requestedBudget?: number;
    searchQuery?: string;
    searchType?: "dish" | "restaurant";
    cartItems?: Array<{
      dishId: string;
      restaurantId: string;
      name: string;
      quantity: number;
      customization?: string;
    }>;
  };
  pendingConfirmationHash?: string;
  pendingConfirmationRequiresReconfirmation?: boolean;
}

export interface OrderStatusEntry {
  status: OrderStatus;
  at: Date;
  reason?: string;
}

export interface OrderConfirmationRecord {
  tokenHash: string;
  userId: Types.ObjectId;
  cartId: Types.ObjectId;
  cartRevision: number;
  budgetLimit?: number;
  preview: OrderPreviewSnapshot;
  status: ConfirmationStatus;
  expiresAt: Date;
}

const addressSchema = new Schema<DeliveryAddress>(
  {
    label: { type: String, trim: true },
    street: { type: String, required: true, trim: true, minlength: 1 },
    city: { type: String, required: true, trim: true, minlength: 1 },
    state: { type: String, trim: true, maxlength: 120 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 },
  },
  { _id: false },
);

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    phone: {
      type: String,
      trim: true,
      minlength: 7,
      maxlength: 24,
      match: /^\+?[0-9()\s.-]+$/,
    },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true, index: true },
    passwordHash: { type: String, select: false },
    isEvaluationUser: { type: Boolean, default: false, required: true },
    tokenVersion: { type: Number, default: 0, min: 0, required: true },
    preferences: {
      diet: { type: String, enum: ["veg", "jain", "eggetarian", "nonveg"], required: true },
      allergens: { type: [String], default: [], required: true },
      city: { type: String, required: true, trim: true },
      budget: { type: Number, required: true, min: 0 },
    },
    addresses: { type: [addressSchema], default: [] },
    recommendationsUseOrderHistory: { type: Boolean, default: true, required: true },
  },
  { timestamps: true, collection: "users" },
);

const restaurantSchema = new Schema<RestaurantRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    city: { type: String, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    description: { type: String, required: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    rating: { type: Number, required: true, min: 0, max: 5, index: true },
    open_hours: { type: String, required: true },
    is_open: { type: Boolean, required: true, index: true },
    price_band: { type: Number, required: true, min: 1, max: 4, index: true },
    delivery_eta_minutes: { type: Number, min: 0 },
    image_url: { type: String },
  },
  { timestamps: true, collection: "restaurants" },
);

const dishSchema = new Schema<DishRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    restaurant_id: { type: String, required: true, index: true },
    name: { type: String, required: true },
    veg_type: { type: String, required: true, enum: ["veg", "egg", "nonveg"], index: true },
    jain_friendly: { type: Boolean, required: true, index: true },
    spice_level: { type: Number, required: true, min: 0, max: 5 },
    allergens: { type: [String], required: false },
    nutrition: {
      type: new Schema(
        {
          servingSize: { type: String, required: true },
          status: { type: String, enum: ["verified", "estimated"], required: true },
          source: { type: String, required: true },
          values: {
            caloriesKcal: { type: Number, min: 0, required: true },
            proteinG: { type: Number, min: 0, required: true },
            carbohydratesG: { type: Number, min: 0, required: true },
            totalFatG: { type: Number, min: 0, required: true },
            fiberG: { type: Number, min: 0, required: true },
            sugarG: { type: Number, min: 0, required: true },
            sodiumMg: { type: Number, min: 0, required: true },
          },
        },
        { _id: false },
      ),
      required: false,
    },
    price: { type: Number, required: true, min: 0, index: true },
    prep_minutes: { type: Number, required: true, min: 0 },
    rating: { type: Number, required: true, min: 0, max: 5 },
    description: { type: String },
    image_url: { type: String },
    category: { type: String },
    available: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, collection: "dishes" },
);
dishSchema.index({ restaurant_id: 1, veg_type: 1, jain_friendly: 1 });

const cartItemSchema = new Schema<CartItemRecord>(
  {
    dishId: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 99 },
    customization: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

const cartSchema = new Schema<CartRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    restaurantId: { type: String, required: true },
    revision: { type: Number, required: true, min: 0, default: 0 },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true, collection: "carts" },
);

const orderItemSchema = new Schema<OrderItemSnapshot>(
  {
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    prepMinutes: { type: Number, required: true, min: 0 },
    veg_type: { type: String, required: true, enum: ["veg", "egg", "nonveg"] },
    jain_friendly: { type: Boolean, required: true },
    allergens: { type: [String], required: false },
    customization: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const previewSnapshotSchema = new Schema<OrderPreviewSnapshot>(
  {
    restaurantId: { type: String, required: true },
    deliveryAddress: { type: addressSchema, required: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0, default: 0 },
    taxes: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    distanceKm: { type: Number, default: null, min: 0 },
    estimatedDeliveryMinutes: { type: Number, default: null, min: 0 },
  },
  { _id: false },
);

const orderConfirmationSchema = new Schema<OrderConfirmationRecord>(
  {
    tokenHash: { type: String, required: true, select: false },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    cartId: { type: Schema.Types.ObjectId, ref: "Cart", required: true },
    cartRevision: { type: Number, required: true, min: 0 },
    budgetLimit: { type: Number, min: 0 },
    preview: { type: previewSnapshotSchema, required: true },
    status: {
      type: String,
      enum: ["awaiting_confirmation", "awaiting_reconfirmation", "consumed"],
      default: "awaiting_confirmation",
      required: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "order_confirmations" },
);
orderConfirmationSchema.index(
  { tokenHash: 1 },
  { unique: true, partialFilterExpression: { tokenHash: { $type: "string" } } },
);
orderConfirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const orderSchema = new Schema<OrderRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    confirmationId: {
      type: Schema.Types.ObjectId,
      ref: "OrderConfirmation",
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
      default: "PLACED",
      required: true,
    },
    statusHistory: {
      type: [
        {
          _id: false,
          status: {
            type: String,
            enum: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
            required: true,
          },
          at: { type: Date, required: true },
          reason: { type: String, trim: true, maxlength: 500 },
        },
      ],
      default: [],
      required: true,
    },
    restaurantId: { type: String, required: true, index: true },
    deliveryAddress: { type: addressSchema, required: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0, default: 0 },
    taxes: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    distanceKm: { type: Number, default: null, min: 0 },
    estimatedDeliveryMinutes: { type: Number, default: null, min: 0 },
    placedAt: { type: Date, required: true, default: Date.now, index: true },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true, collection: "orders" },
);
orderSchema.index({ userId: 1, placedAt: -1 });
orderSchema.index({ status: 1, placedAt: -1 });

const conversationSchema = new Schema<ConversationRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    messages: {
      type: [
        {
          _id: false,
          role: { type: String, enum: ["user", "assistant"], required: true },
          content: { type: String, required: true, maxlength: 20_000 },
          createdAt: { type: Date, required: true, default: Date.now },
        },
      ],
      default: [],
    },
    agentState: {
      city: { type: String, trim: true, maxlength: 120 },
      restaurantId: { type: String, trim: true, maxlength: 64 },
      dishId: { type: String, trim: true, maxlength: 64 },
      requestedBudget: { type: Number, min: 0, max: 1_000_000 },
      searchQuery: { type: String, trim: true, maxlength: 120 },
      searchType: { type: String, enum: ["dish", "restaurant"] },
      cartItems: {
        type: [
          {
            dishId: String,
            restaurantId: String,
            name: String,
            quantity: Number,
            customization: String,
          },
        ],
        default: [],
      },
    },
    pendingConfirmationHash: { type: String, select: false },
    pendingConfirmationRequiresReconfirmation: { type: Boolean, default: false, select: false },
  },
  { timestamps: true, collection: "conversations" },
);

function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  const existing = mongoose.models[name];
  return existing ? (existing as Model<T>) : model<T>(name, schema);
}

export const UserModel = getModel("User", userSchema);
export const RestaurantModel = getModel("Restaurant", restaurantSchema);
export const DishModel = getModel("Dish", dishSchema);
export const CartModel = getModel("Cart", cartSchema);
export const OrderModel = getModel("Order", orderSchema);
export const OrderConfirmationModel = getModel("OrderConfirmation", orderConfirmationSchema);
export const ConversationModel = getModel("Conversation", conversationSchema);
