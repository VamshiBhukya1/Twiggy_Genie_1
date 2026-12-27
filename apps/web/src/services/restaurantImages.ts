import restaurant1 from "../../../../images/res1.webp";
import restaurant2 from "../../../../images/res2.webp";
import restaurant3 from "../../../../images/res3.jpg";
import restaurant4 from "../../../../images/res4.webp";
import restaurant5 from "../../../../images/res5.webp";
import restaurant6 from "../../../../images/res6.webp";
import restaurant7 from "../../../../images/res7.webp";
import restaurant8 from "../../../../images/res8.webp";
import restaurant9 from "../../../../images/res9.avif";

/** Local restaurant photos named by their matching dataset restaurant number. */
export const restaurantImages: Readonly<Record<string, string>> = {
  R001: restaurant1,
  R002: restaurant2,
  R003: restaurant3,
  R004: restaurant4,
  R005: restaurant5,
  R006: restaurant6,
  R007: restaurant7,
  R008: restaurant8,
  R009: restaurant9,
};

const restaurantPhotoVariants = [
  restaurant1,
  restaurant2,
  restaurant3,
  restaurant4,
  restaurant5,
  restaurant6,
  restaurant7,
  restaurant8,
  restaurant9,
];

export function getRestaurantImage(id: string | undefined, datasetImageUrl?: string | null) {
  const mappedImage = id ? restaurantImages[id] : undefined;
  if (mappedImage) return mappedImage;

  const numericId = id ? Number(/(\d+)$/.exec(id)?.[1]) : 0;
  if (Number.isInteger(numericId) && numericId > 0) {
    return restaurantPhotoVariants[(numericId - 1) % restaurantPhotoVariants.length];
  }

  return datasetImageUrl;
}
