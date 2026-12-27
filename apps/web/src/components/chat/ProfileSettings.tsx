import { useState } from "react";
import { evaluationProfileSchema } from "@twiggy/shared";
import type { EvaluationProfile } from "@twiggy/shared";

const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;

interface ProfileSettingsProps {
  initialProfile: EvaluationProfile;
  isSaving: boolean;
  error: string;
  onClose: () => void;
  onSave: (profile: EvaluationProfile) => void;
}

export function ProfileSettings({
  initialProfile,
  isSaving,
  error,
  onClose,
  onSave,
}: ProfileSettingsProps) {
  const [diet, setDiet] = useState(initialProfile.diet);
  const [allergens, setAllergens] = useState(initialProfile.allergens.join(", "));
  const [city, setCity] = useState<EvaluationProfile["city"]>(initialProfile.city);
  const [budget, setBudget] = useState(String(initialProfile.budget));
  const [validationError, setValidationError] = useState("");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedBudget = Number(budget);
    const parsed = evaluationProfileSchema.safeParse({
      diet,
      allergens: [
        ...new Set(
          allergens
            .split(",")
            .map((allergen) => allergen.trim().toLowerCase())
            .filter(Boolean),
        ),
      ],
      city,
      budget: parsedBudget,
    });
    if (!parsed.success) {
      setValidationError("Enter a valid budget and up to 50 allergen names.");
      return;
    }
    setValidationError("");
    onSave(parsed.data);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section
        aria-labelledby="profile-settings-title"
        aria-modal="true"
        className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
        role="dialog"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Your food preferences
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900" id="profile-settings-title">
              Genie profile
            </h2>
          </div>
          <button
            aria-label="Close profile settings"
            className="rounded-full px-3 py-1 text-xl text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        <form className="space-y-5" onSubmit={submit}>
          <label className="block text-sm font-medium text-slate-700">
            Diet
            <select
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
              onChange={(event) => {
                const parsed = evaluationProfileSchema.shape.diet.safeParse(event.target.value);
                if (parsed.success) setDiet(parsed.data);
              }}
              value={diet}
            >
              {diets.map((option) => (
                <option key={option} value={option}>
                  {option === "nonveg"
                    ? "Non-vegetarian"
                    : option[0].toUpperCase() + option.slice(1)}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Allergens
            <input
              autoComplete="off"
              className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
              onChange={(event) => setAllergens(event.target.value)}
              placeholder="For example: peanut, dairy"
              value={allergens}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Separate allergen names with commas.
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              City
              <select
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
                onChange={(event) => {
                  const parsed = evaluationProfileSchema.shape.city.safeParse(event.target.value);
                  if (parsed.success) setCity(parsed.data);
                }}
                value={city}
              >
                {cities.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Budget (₹)
              <input
                className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
                min="1"
                onChange={(event) => setBudget(event.target.value)}
                required
                type="number"
                value={budget}
              />
            </label>
          </div>

          {(validationError || error) && (
            <p className="text-sm text-red-700" role="alert">
              {validationError || error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              className="rounded-xl px-4 py-3 font-medium text-slate-600 hover:bg-slate-100"
              disabled={isSaving}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Saving profile…" : "Save profile"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
