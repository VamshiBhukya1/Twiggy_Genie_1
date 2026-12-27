import { apiRequest } from "./apiClient";
import type { CustomerAddress } from "./apiClient";
import type { DishNutrition } from "@twiggy/shared";

export interface CartLine {
  id: string;
  dish: {
    id: string;
    name: string;
    price: number;
    image_url?: string | null;
    nutrition?: DishNutrition | null;
  };
  quantity: number;
  lineTotal: number;
}

export interface CartSnapshot {
  id: string | null;
  restaurantId: string | null;
  restaurant: { id?: string; name: string; image_url?: string | null; cuisine?: string } | null;
  items: CartLine[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
}

export interface OrderPreview {
  confirmationId: string;
  restaurant: { name: string };
  deliveryAddress: CustomerAddress;
  items: Array<{ dishId: string; name: string; quantity: number; unitPrice: number; nutrition?: DishNutrition | null }>;
  distanceKm: number | null;
  estimatedDeliveryMinutes: number | null;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  requires_reconfirmation: boolean;
}

export interface CustomerOrder {
  id: string;
  status: string;
  restaurantId: string;
  deliveryAddress: CustomerAddress;
  items: Array<{ dishId: string; name: string; quantity: number; unitPrice: number; nutrition?: DishNutrition | null }>;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  estimatedDeliveryMinutes: number | null;
  placedAt: string;
  statusHistory: Array<{ status: string; at: string }>;
}

async function readJson<T>(response: Response): Promise<T> {
  const result: unknown = await response.json();
  return result as T;
}

export async function getCart(): Promise<CartSnapshot> {
  return readJson<CartSnapshot>(await apiRequest("/api/cart"));
}

export async function updateCartQuantity(itemId: string, quantity: number): Promise<void> {
  await apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export async function removeCartItem(itemId: string): Promise<void> {
  await apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

export async function previewOrder(): Promise<OrderPreview> {
  return readJson<OrderPreview>(
    await apiRequest("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  );
}

export async function placeOrder(
  confirmationId: string,
  reconfirmed: boolean,
): Promise<{ order: CustomerOrder }> {
  return readJson<{ order: CustomerOrder }>(
    await apiRequest("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmationId, confirmed: true, reconfirmed }),
    }),
  );
}

export async function getOrders(): Promise<CustomerOrder[]> {
  const result = await readJson<{ orders: CustomerOrder[] }>(await apiRequest("/api/orders"));
  return result.orders;
}

export async function trackOrder(orderId: string): Promise<CustomerOrder> {
  const result = await readJson<{ order: CustomerOrder }>(
    await apiRequest(`/api/orders/${encodeURIComponent(orderId)}`),
  );
  return result.order;
}

export async function cancelOrder(orderId: string): Promise<CustomerOrder> {
  const result = await readJson<{ order: CustomerOrder }>(
    await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "Cancelled by customer" }),
    }),
  );
  return result.order;
}
