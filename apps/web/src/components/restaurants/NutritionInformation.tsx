import { nutritionDisplayRows } from "@twiggy/shared";
import type { DishNutrition } from "@twiggy/shared";

export function NutritionInformation({ nutrition }: { nutrition?: DishNutrition | null }) {
  return (
    <section aria-label="Nutrition information" className="nutrition-information">
      <h3>Nutrition information</h3>
      {!nutrition ? (
        <p>Nutrition information unavailable</p>
      ) : (
        <>
          <p className="nutrition-serving">Per serving: {nutrition.servingSize}</p>
          <dl className="nutrition-grid">
            {nutritionDisplayRows(nutrition)!.map(({ label, value, unit }) => (
              <div className="nutrition-item" key={label}>
                <dt>{label}</dt>
                <dd>
                  {value} {unit}
                </dd>
              </div>
            ))}
          </dl>
          <p className={`nutrition-source nutrition-${nutrition.status}`}>
            {nutrition.status === "verified" ? "Verified" : "Estimate"} · {nutrition.source}
          </p>
        </>
      )}
    </section>
  );
}
