import { useEffect, useState } from "react";
import { getRecommendations, hasCustomerSession, resetRecommendationLearning } from "../../services/apiClient";
import type { RecommendationsResponse } from "../../services/apiClient";

export function RecommendationsSection() {
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [resetDone, setResetDone] = useState(false);
  const load = (refresh = false) => {
    setBusy(true); setError("");
    void getRecommendations(refresh ? "refresh" : "list").then(setData).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Recommendations could not be loaded.")).finally(() => setBusy(false));
  };
  useEffect(() => { load(); }, []);
  const reset = async () => {
    try { await resetRecommendationLearning(); setResetDone(true); load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update recommendation preferences."); }
  };

  return <section className="recommendations-home section-pad" aria-labelledby="recommendations-title">
    <div className="section-heading">
      <div className="eyebrow"><span className="eyebrow-dot" /> THOUGHTFUL PICKS</div>
      <h2 id="recommendations-title">Recommended <span>for you.</span></h2>
      <p>{data?.personalized ? "Based on your saved preferences and available menu choices." : "Popular available picks to get you started."}</p>
    </div>
    <div className="recommendations-home-actions">
      <button className="button button-outline" type="button" disabled={busy} onClick={() => load(true)}>Refresh picks</button>
      {hasCustomerSession() && <a href="/profile">Update preferences</a>}
      {hasCustomerSession() && data?.orderHistoryUsed && <button className="recommendation-reset" type="button" onClick={() => void reset()}>{resetDone ? "Order history paused" : "Pause order history"}</button>}
    </div>
    {busy && <p role="status">Finding available picks…</p>}
    {error && <p className="recommendations-error" role="alert">{error} <button type="button" onClick={() => load()}>Try again</button></p>}
    {!busy && data?.dishes.length === 0 && <p>No matching dishes are available right now. Try refreshing in a moment.</p>}
    {!!data?.dishes.length && <div className="recommendations-home-grid">{data.dishes.slice(0, 8).map((dish) => <article className="recommendations-home-card" key={`${dish.restaurantId}-${dish.dishId}`}>
      {dish.imageUrl && <img src={dish.imageUrl} alt="" loading="lazy" />}
      <div className="recommendations-home-card-body"><span>{dish.restaurantName} · {dish.cuisine}</span><h3>{dish.dishName}</h3>
        <p className="recommendations-home-meta">₹{dish.price} · ★ {dish.rating.toFixed(1)} · Open now</p>
        <p>{dish.reasons.slice(0, 2).join(" ")}</p>
        <a href={`/restaurants/${encodeURIComponent(dish.restaurantId)}`}>View restaurant</a>
      </div>
    </article>)}</div>}
    {data?.learningSummary && <p className="recommendation-learning-note">Personalized from {data.learningSummary.completedOrdersAnalyzed} delivered order{data.learningSummary.completedOrdersAnalyzed === 1 ? "" : "s"}. {data.learningSummary.frequentCuisines.length ? `Often ordered: ${data.learningSummary.frequentCuisines.join(", ")}.` : ""}</p>}
    {hasCustomerSession() && data?.orderHistoryUsed === false && <p className="recommendation-learning-note">Order history is paused for recommendations.</p>}
  </section>;
}
