import type { DeliveryAddress } from "@twiggy/database";
import { ApiError } from "./errors.js";
import { hasDeliveryCoordinates } from "./orderRules.js";

interface GoogleGeocodeResponse {
  status?: string;
  results?: Array<{
    formatted_address?: string;
    geometry?: { location?: { lat?: number; lng?: number } };
  }>;
}

export interface GeocodedLocation {
  formattedAddress: string;
  lat: number;
  lng: number;
}

export async function geocodeDeliveryAddress(
  address: Pick<DeliveryAddress, "street" | "city" | "state" | "postalCode">,
  apiKey = process.env.GOOGLE_MAPS_GEOCODING_API_KEY?.trim(),
): Promise<GeocodedLocation[]> {
  if (!apiKey) {
    throw new ApiError(
      503,
      "GEOCODING_NOT_CONFIGURED",
      "Address lookup is not configured. Please try again later or contact support.",
    );
  }
  const query = [address.street, address.city, address.state ?? "", address.postalCode ?? ""]
    .filter((part) => Boolean(part.trim()))
    .join(", ");
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", query);
  url.searchParams.set("key", apiKey);
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new ApiError(502, "GEOCODING_UNAVAILABLE", "Address lookup failed. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new ApiError(502, "GEOCODING_UNAVAILABLE", "Address lookup failed. Please try again.");
  }
  let payload: GoogleGeocodeResponse;
  try {
    payload = (await response.json()) as GoogleGeocodeResponse;
  } catch {
    throw new ApiError(502, "GEOCODING_INVALID_RESPONSE", "Address lookup returned an invalid response.");
  }
  if (payload.status === "ZERO_RESULTS") return [];
  if (payload.status !== "OK" || !Array.isArray(payload.results)) {
    throw new ApiError(502, "GEOCODING_UNAVAILABLE", "Address lookup is temporarily unavailable. Please try again.");
  }
  return payload.results.flatMap((result) => {
    const point = result.geometry?.location;
    const candidate = {
      street: address.street,
      city: address.city,
      ...(address.state ? { state: address.state } : {}),
      ...(address.postalCode ? { postalCode: address.postalCode } : {}),
      lat: point?.lat,
      lng: point?.lng,
    };
    return hasDeliveryCoordinates(candidate)
      ? [{ formattedAddress: result.formatted_address ?? query, lat: candidate.lat, lng: candidate.lng }]
      : [];
  });
}
