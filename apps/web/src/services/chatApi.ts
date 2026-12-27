import { restaurantSchema } from "@twiggy/shared";
import { CHAT_TOOL_NAMES } from "../types/chat";
import type {
  ChatResponse,
  ChatToolActivity,
  ChatToolName,
  FoodRecommendation,
  SendChatMessageInput,
} from "../types/chat";
import { apiRequest } from "./apiClient";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isChatToolName(value: unknown): value is ChatToolName {
  return CHAT_TOOL_NAMES.some((toolName) => toolName === value);
}

function isToolStatus(value: unknown): value is ChatToolActivity["status"] {
  return value === "running" || value === "success" || value === "failed";
}

function parseRecommendation(value: unknown): FoodRecommendation {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.dishId) ||
    !isNonEmptyString(value.restaurantId) ||
    !isNonEmptyString(value.dishName) ||
    !isNonEmptyString(value.restaurantName) ||
    typeof value.price !== "number" ||
    !Number.isFinite(value.price) ||
    value.price < 0 ||
    (value.dishRating !== undefined &&
      (typeof value.dishRating !== "number" ||
        !Number.isFinite(value.dishRating) ||
        value.dishRating < 0 ||
        value.dishRating > 5)) ||
    (value.estimatedDeliveryMinutes !== undefined &&
      (typeof value.estimatedDeliveryMinutes !== "number" ||
        !Number.isFinite(value.estimatedDeliveryMinutes) ||
        value.estimatedDeliveryMinutes < 0)) ||
    (value.restaurantRating !== undefined &&
      (typeof value.restaurantRating !== "number" ||
        !Number.isFinite(value.restaurantRating) ||
        value.restaurantRating < 0 ||
        value.restaurantRating > 5)) ||
    typeof value.isRestaurantOpen !== "boolean" ||
    (value.imageUrl !== undefined && typeof value.imageUrl !== "string") ||
    (value.allergenInfoAvailable !== undefined && typeof value.allergenInfoAvailable !== "boolean")
  ) {
    throw new Error("The Commerce API returned an invalid food recommendation.");
  }

  return {
    dishId: value.dishId,
    restaurantId: value.restaurantId,
    dishName: value.dishName,
    restaurantName: value.restaurantName,
    price: value.price,
    isRestaurantOpen: value.isRestaurantOpen,
    ...(typeof value.estimatedDeliveryMinutes === "number"
      ? { estimatedDeliveryMinutes: value.estimatedDeliveryMinutes }
      : {}),
    ...(typeof value.restaurantRating === "number"
      ? { restaurantRating: value.restaurantRating }
      : {}),
    ...(typeof value.dishRating === "number" ? { dishRating: value.dishRating } : {}),
    ...(typeof value.imageUrl === "string" ? { imageUrl: value.imageUrl } : {}),
    ...(typeof value.allergenInfoAvailable === "boolean"
      ? { allergenInfoAvailable: value.allergenInfoAvailable }
      : {}),
    ...(Array.isArray(value.reasons)
      ? { reasons: value.reasons.filter((reason): reason is string => typeof reason === "string") }
      : {}),
  };
}

function parseToolActivity(value: unknown): ChatToolActivity {
  if (
    !isRecord(value) ||
    !isChatToolName(value.toolName) ||
    !isToolStatus(value.status) ||
    typeof value.inputSummary !== "string" ||
    typeof value.outputSummary !== "string" ||
    (value.durationMs !== undefined &&
      (typeof value.durationMs !== "number" ||
        !Number.isFinite(value.durationMs) ||
        value.durationMs < 0))
  ) {
    throw new Error("The Commerce API returned invalid MCP tool activity.");
  }

  return {
    toolName: value.toolName,
    status: value.status,
    inputSummary: value.inputSummary,
    outputSummary: value.outputSummary,
    ...(typeof value.durationMs === "number" ? { durationMs: value.durationMs } : {}),
  };
}

function parseChatResponse(value: unknown): ChatResponse {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.assistantMessage) ||
    (value.conversationId !== undefined && typeof value.conversationId !== "string") ||
    (value.recommendations !== undefined && !Array.isArray(value.recommendations)) ||
    (value.restaurants !== undefined && !Array.isArray(value.restaurants)) ||
    (value.toolActivities !== undefined && !Array.isArray(value.toolActivities))
  ) {
    throw new Error("The Commerce API returned an invalid chat response.");
  }

  return {
    assistantMessage: value.assistantMessage,
    ...(typeof value.conversationId === "string" ? { conversationId: value.conversationId } : {}),
    ...(Array.isArray(value.recommendations)
      ? { recommendations: value.recommendations.map(parseRecommendation) }
      : {}),
    ...(Array.isArray(value.restaurants)
      ? {
          restaurants: value.restaurants.map((restaurant) => {
            const parsed = restaurantSchema.safeParse(restaurant);
            if (!parsed.success) {
              throw new Error("The Commerce API returned an invalid restaurant card.");
            }
            return parsed.data;
          }),
        }
      : {}),
    ...(Array.isArray(value.toolActivities)
      ? { toolActivities: value.toolActivities.map(parseToolActivity) }
      : {}),
  };
}

async function postJson(path: string, payload: unknown): Promise<Response> {
  return apiRequest(path, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function sendChatMessage(input: SendChatMessageInput): Promise<ChatResponse> {
  const response = await postJson("/api/chat", input);
  return parseChatResponse(await response.json());
}

export async function addRecommendationToCart(recommendation: FoodRecommendation): Promise<void> {
  await postJson("/api/cart/items", {
    dishId: recommendation.dishId,
    restaurantId: recommendation.restaurantId,
    quantity: 1,
  });
}
