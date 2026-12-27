
import type { DishNutrition, Restaurant } from "@twiggy/shared";

export const CHAT_TOOL_NAMES = [
  "search_dishes",
  "search_restaurants",
  "get_menu",
  "get_personalized_recommendations",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type ChatToolName = (typeof CHAT_TOOL_NAMES)[number];
export type ChatToolStatus = "running" | "success" | "failed";

export interface ChatToolActivity {
  toolName: ChatToolName;
  status: ChatToolStatus;
  inputSummary: string;
  outputSummary: string;
  durationMs?: number;
}

export interface FoodRecommendation {
  dishId: string;
  restaurantId: string;
  dishName: string;
  restaurantName: string;
  price: number;
  dishRating?: number;
  estimatedDeliveryMinutes?: number;
  restaurantRating?: number;
  isRestaurantOpen: boolean;
  imageUrl?: string;
  nutrition?: DishNutrition;
  allergenInfoAvailable?: boolean;
  reasons?: string[];
}

export interface ChatResponse {
  assistantMessage: string;
  conversationId?: string;
  recommendations?: FoodRecommendation[];
  restaurants?: Restaurant[];
  toolActivities?: ChatToolActivity[];
}

export interface SendChatMessageInput {
  conversationId: string | null;
  message: string;
}

