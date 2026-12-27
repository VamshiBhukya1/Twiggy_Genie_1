import {
  customerProfileInputSchema,
  customerUserSchema,
  evaluationProfileSchema,
} from "@twiggy/shared";
import type {
  CustomerUser as SharedCustomerUser,
  DeliveryAddress as SharedDeliveryAddress,
  EvaluationProfile,
} from "@twiggy/shared";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, "");
const PROFILE_STORAGE_KEY = "twiggy_guest_profile";
const LEGACY_GUEST_PROFILE_STORAGE_KEY = "twiggy_eval_profile";
const DEFAULT_PROFILE: EvaluationProfile = {
  diet: "veg",
  allergens: [],
  city: "Bengaluru",
  budget: 500,
};
let evaluationProfile: EvaluationProfile | null = null;
let customerToken: string | null = null;
let customerUser: CustomerUser | null = null;
let authMode: "guest" | "customer" = "guest";
const CUSTOMER_SESSION_KEY = "twiggy_customer_session";

export type CustomerAddress = SharedDeliveryAddress;
export type CustomerUser = SharedCustomerUser;
export type CustomerProfileInput = ReturnType<typeof customerProfileInputSchema.parse>;
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export interface GeocodedLocation {
  formattedAddress: string;
  lat: number;
  lng: number;
}

export interface PersonalizedRecommendation {
  dishId: string;
  restaurantId: string;
  dishName: string;
  restaurantName: string;
  city: string;
  cuisine: string;
  price: number;
  rating: number;
  imageUrl?: string;
  available: true;
  isRestaurantOpen: true;
  reasons: string[];
}
export interface RecommendationsResponse {
  personalized: boolean;
  city: string | null;
  budget: number | null;
  orderHistoryUsed: boolean;
  scoring: { method: string; hardFilters: string[]; weights: Record<string, number> };
  dishes: PersonalizedRecommendation[];
  restaurants: Array<{
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    isOpen: true;
    reasons: string[];
  }>;
  learningSummary: {
    completedOrdersAnalyzed: number;
    frequentCuisines: string[];
    frequentlyOrderedDishes: string[];
  } | null;
}

export async function getRecommendations(
  action: "list" | "refresh" = "list",
): Promise<RecommendationsResponse> {
  if (hasCustomerSession()) {
    const response =
      action === "refresh"
        ? await apiRequest("/api/recommendations/refresh", { method: "POST" })
        : await apiRequest("/api/recommendations");
    return (await response.json()) as RecommendationsResponse;
  }
  const baseUrl = assertApiBaseUrl();
  const response = await fetch(
    `${baseUrl}/api/recommendations${action === "refresh" ? "/refresh" : ""}`,
    { method: action === "refresh" ? "POST" : "GET", headers: { Accept: "application/json" } },
  );
  if (!response.ok)
    throw await apiResponseError(response, `Recommendations unavailable (${response.status}).`);
  return (await response.json()) as RecommendationsResponse;
}

export async function resetRecommendationLearning(): Promise<void> {
  await apiRequest("/api/recommendations/preferences", { method: "DELETE" });
}

try {
  const saved = globalThis.localStorage?.getItem(CUSTOMER_SESSION_KEY);
  if (saved) {
    const parsed: unknown = JSON.parse(saved);
    if (isRecord(parsed) && typeof parsed.token === "string") {
      const user = customerUserSchema.safeParse(parsed.user);
      if (user.success) {
        customerToken = parsed.token;
        customerUser = user.data;
        authMode = "customer";
      }
    }
  }
} catch {
  /* Browser storage may be unavailable. */
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertApiBaseUrl(): string {
  if (!API_BASE_URL) throw new Error("VITE_API_BASE_URL is not configured.");
  return API_BASE_URL;
}

async function publicApiRequest(path: string, body: unknown): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`${assertApiBaseUrl()}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("The API could not be reached. Check the API service and try again.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const apiError = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    const message =
      typeof apiError?.message === "string"
        ? apiError.message
        : `Authentication request failed (${response.status}).`;
    const validationDetails =
      apiError?.code === "VALIDATION_ERROR" && Array.isArray(apiError.details)
        ? apiError.details
            .map((detail) => {
              if (!isRecord(detail) || typeof detail.message !== "string") return null;
              const path = typeof detail.path === "string" ? detail.path : "";
              return path ? `${path}: ${detail.message}` : detail.message;
            })
            .filter((detail): detail is string => detail !== null)
        : [];
    throw new Error([message, ...validationDetails].join(" "));
  }
  if (!isRecord(payload)) throw new Error("Authentication response was invalid.");
  return payload;
}

function customerResponse(payload: Record<string, unknown>): {
  token: string;
  user: CustomerUser;
} {
  const parsedUser = customerUserSchema.safeParse(payload.user);
  if (typeof payload.token !== "string" || !parsedUser.success) {
    throw new Error("Authentication response did not contain a valid customer session.");
  }
  return { token: payload.token, user: parsedUser.data };
}

export async function registerCustomer(
  input: CustomerProfileInput & { email: string; password: string },
): Promise<CustomerUser> {
  const result = customerResponse(await publicApiRequest("/api/auth/signup", input));
  setCustomerSession(result.token, result.user);
  return result.user;
}

export async function loginCustomer(email: string, password: string): Promise<CustomerUser> {
  const result = customerResponse(await publicApiRequest("/api/auth/login", { email, password }));
  setCustomerSession(result.token, result.user);
  return result.user;
}

export async function startDemoSession(): Promise<CustomerUser> {
  const demoProfile: EvaluationProfile = {
    diet: "veg",
    allergens: [],
    city: "Bengaluru",
    budget: 100_000,
  };
  const result = await publicApiRequest("/api/eval/token", demoProfile);
  if (typeof result.token !== "string") {
    throw new Error("The demo session could not be started.");
  }
  let response: Response;
  try {
    response = await fetch(`${assertApiBaseUrl()}/api/auth/me`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${result.token}` },
    });
  } catch {
    throw new Error("The demo session could not be verified because the API is unavailable.");
  }
  if (!response.ok) throw await apiResponseError(response, "The demo session could not be verified.");
  const payload: unknown = await response.json();
  const parsed = isRecord(payload) ? customerUserSchema.safeParse(payload.user) : null;
  if (!parsed?.success) throw new Error("The demo session returned an invalid profile.");
  setCustomerSession(result.token, parsed.data);
  return parsed.data;
}

export function setCustomerSession(token: string, user: CustomerUser): void {
  customerToken = token;
  customerUser = user;
  authMode = "customer";
  try {
    globalThis.localStorage?.setItem(CUSTOMER_SESSION_KEY, JSON.stringify({ token, user }));
  } catch {
    /* Keep the tab session active. */
  }
}

export function hasCustomerSession(): boolean {
  return authMode === "customer" && customerToken !== null;
}

export function getCustomerUser(): CustomerUser | null {
  return customerUser;
}

export async function refreshCustomerSession(): Promise<CustomerUser | null> {
  if (!customerToken) return null;
  try {
    const response = await fetch(`${assertApiBaseUrl()}/api/auth/me`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${customerToken}` },
    });
    if (response.status === 401 || response.status === 403) {
      logoutCustomer();
      return null;
    }
    if (!response.ok) throw await apiResponseError(response, "Could not verify the saved session.");
    const payload: unknown = await response.json();
    const parsed = isRecord(payload) ? customerUserSchema.safeParse(payload.user) : null;
    if (!parsed?.success) {
      logoutCustomer();
      return null;
    }
    customerUser = parsed.data;
    try {
      globalThis.localStorage?.setItem(
        CUSTOMER_SESSION_KEY,
        JSON.stringify({ token: customerToken, user: customerUser }),
      );
    } catch {
      /* Keep the tab session active. */
    }
    return customerUser;
  } catch (error) {
    if (error instanceof Error && error.message.includes("(HTTP ")) throw error;
    throw new Error("Could not verify the saved session because the API is unavailable.");
  }
}

export function logoutCustomer(): void {
  const tokenToRevoke = customerToken;
  if (tokenToRevoke) {
    try {
      void fetch(`${assertApiBaseUrl()}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      /* Local logout must still complete if the API is unavailable. */
    }
  }
  customerToken = null;
  customerUser = null;
  authMode = "guest";
  try {
    globalThis.localStorage?.removeItem(CUSTOMER_SESSION_KEY);
  } catch {
    /* Ignore storage errors. */
  }
}

export function continueAsGuest(): void {
  customerToken = null;
  customerUser = null;
  authMode = "guest";
  try {
    globalThis.localStorage?.removeItem(CUSTOMER_SESSION_KEY);
  } catch {
    /* Ignore storage errors. */
  }
}

export async function updateCustomerProfile(input: CustomerProfileInput): Promise<CustomerUser> {
  const validatedInput = customerProfileInputSchema.parse(input);
  const response = await apiRequest("/api/auth/me", {
    method: "PATCH",
    body: JSON.stringify(validatedInput),
  });
  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("user" in payload) ||
    typeof payload.user !== "object" ||
    payload.user === null
  ) {
    throw new Error("Profile update response was invalid.");
  }
  const parsedUser = customerUserSchema.safeParse(payload.user);
  if (!parsedUser.success) throw new Error("Profile update response was invalid.");
  customerUser = parsedUser.data;
  if (customerToken) setCustomerSession(customerToken, customerUser);
  return customerUser;
}

export async function geocodeCustomerAddress(
  address: Pick<CustomerAddress, "street" | "city" | "state" | "postalCode">,
): Promise<GeocodedLocation[]> {
  const response = await apiRequest("/api/locations/geocode", {
    method: "POST",
    body: JSON.stringify(address),
  });
  const payload: unknown = await response.json();
  if (!isRecord(payload) || !Array.isArray(payload.locations)) {
    throw new Error("Address lookup returned an invalid response.");
  }
  return payload.locations.flatMap((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry.formattedAddress !== "string" ||
      typeof entry.lat !== "number" ||
      !Number.isFinite(entry.lat) ||
      entry.lat < -90 ||
      entry.lat > 90 ||
      typeof entry.lng !== "number" ||
      !Number.isFinite(entry.lng) ||
      entry.lng < -180 ||
      entry.lng > 180
    )
      return [];
    return [{ formattedAddress: entry.formattedAddress, lat: entry.lat, lng: entry.lng }];
  });
}

export function getStoredEvaluationProfile(): EvaluationProfile {
  if (evaluationProfile) return evaluationProfile;
  try {
    const stored =
      globalThis.sessionStorage?.getItem(PROFILE_STORAGE_KEY) ??
      globalThis.sessionStorage?.getItem(LEGACY_GUEST_PROFILE_STORAGE_KEY);
    if (!stored) return DEFAULT_PROFILE;
    const parsed: unknown = JSON.parse(stored);
    const result = evaluationProfileSchema.safeParse(parsed);
    return result.success ? result.data : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export async function saveGuestProfile(profile: EvaluationProfile): Promise<void> {
  const validated = evaluationProfileSchema.parse(profile);
  try {
    globalThis.sessionStorage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(validated));
  } catch {
    throw new Error("The browser could not save the selected profile for this session.");
  }
  evaluationProfile = validated;
  continueAsGuest();
}

export async function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const baseUrl = assertApiBaseUrl();
  const isPublicRestaurantRead =
    (init.method ?? "GET").toLocaleUpperCase() === "GET" &&
    /^\/api\/restaurants(?:\/filters|\/[^/]+)?(?:\?.*)?$/.test(path);
  if (!hasCustomerSession() && !isPublicRestaurantRead) {
    throw new Error("Sign in to use Genie chat, cart, orders, and profile services.");
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (hasCustomerSession()) headers.set("Authorization", `Bearer ${customerToken}`);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  } catch {
    throw new Error("The API could not be reached. Check the API service and try again.");
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      logoutCustomer();
    }
    throw await apiResponseError(response, `API request failed (${response.status}).`);
  }

  return response;
}

async function apiResponseError(response: Response, fallback: string): Promise<Error> {
  const payload: unknown = await response.json().catch(() => null);
  const message =
    isRecord(payload) && isRecord(payload.error) && typeof payload.error.message === "string"
      ? payload.error.message
      : fallback;
  const code =
    isRecord(payload) && isRecord(payload.error) && typeof payload.error.code === "string"
      ? payload.error.code
      : undefined;
  return new ApiRequestError(`${message} (HTTP ${response.status})`, response.status, code);
}

export function resolveApiImageUrl(imageUrl: string | null | undefined): string | undefined {
  if (!imageUrl) return undefined;

  // Local images imported by Vite use root-relative URLs in development and
  // production. Keep them on the frontend origin instead of sending them to
  // the Commerce API, which would return a 404.
  if (imageUrl.startsWith("/")) return imageUrl;

  try {
    const url = new URL(imageUrl, API_BASE_URL);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    return undefined;
  }

  return undefined;
}
