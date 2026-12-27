import { useEffect, useState } from "react";
import { resolveApiImageUrl } from "../../services/apiClient";
import { ChatIcon } from "../chat/ChatIcon";

export function RestaurantImage({
  imageUrl,
  fallbackUrl,
  fallbackLabel,
  alt,
  className = "",
}: {
  imageUrl?: string | null;
  fallbackUrl?: string;
  fallbackLabel?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);
  const source = resolveApiImageUrl(imageUrl);

  useEffect(() => {
    setFailed(false);
    setUsingFallback(false);
  }, [source, fallbackUrl]);

  if ((!source && !fallbackUrl) || failed) {
    return (
      <div
        aria-label={`${alt}, ${fallbackLabel ?? "restaurant"} cuisine illustration`}
        className={`restaurant-image-fallback ${className} cuisine-${(fallbackLabel ?? "food").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
        role="img"
      >
        <span aria-hidden="true">
          <ChatIcon name="restaurant" />
        </span>
        <small>{fallbackLabel ?? "Local favourite"}</small>
      </div>
    );
  }

  return (
    <img
      alt={alt}
      className={`restaurant-image ${className}`}
      src={usingFallback || !source ? fallbackUrl : source}
      onError={() => {
        if (!usingFallback && source && fallbackUrl && fallbackUrl !== source) setUsingFallback(true);
        else setFailed(true);
      }}
    />
  );
}
