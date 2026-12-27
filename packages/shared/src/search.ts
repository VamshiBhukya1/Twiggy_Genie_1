export function normalizeSearchQuery(value: string, cities: string[] = []): string {
  let normalized = value
    .normalize("NFKC")
    .replace(
      /\b(?:please|show\s+me|show|find\s+me|find|search(?:\s+for)?|look(?:ing)?\s+for|i\s+want|give\s+me|order\s+me|order|recommend|suggest|get\s+me)\b/gi,
      " ",
    )
    .replace(
      /\b(?:under|below|less\s+than|within|up\s+to)\s*(?:₹|rs\.?|inr)?\s*\d+(?:[.,]\d+)?/gi,
      " ",
    )
    .replace(/(?:₹|rs\.?|inr)\s*\d+(?:[.,]\d+)?/gi, " ")
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const city = extractSearchCity(value, cities);
  if (city) {
    const pattern = city
      .trim()
      .split(/\s+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    normalized = normalized.replace(new RegExp(`(?:\\bin\\s+|\\bonly\\s+)${pattern}`, "iu"), " ");
  }
  return normalized.replace(/\s+/g, " ").trim();
}

export function extractSearchCity(message: string, cities: string[]): string | undefined {
  const normalized = message.normalize("NFKC");
  const aliases: Record<string, string[]> = { Bengaluru: ["Bangalore"] };
  const candidates = cities.flatMap((city) =>
    [city, ...(aliases[city] ?? [])].map((alias) => ({ city, alias })),
  );
  return candidates
    .sort((left, right) => right.alias.length - left.alias.length)
    .find(({ alias }) => {
      const pattern = alias
        .trim()
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("\\s+");
      return new RegExp(`(?:\\bin\\s+|\\bonly\\s+)${pattern}(?=$|[^\\p{L}\\p{N}])`, "iu").test(
        normalized,
      );
    })?.city;
}

export function extractSearchBudget(message: string): number | undefined {
  const normalized = message.normalize("NFKC").replace(/,/g, "");
  if (
    /\b(?:any budget|no budget limit|without a budget limit|remove (?:the )?(?:price|budget) limit|clear (?:the )?(?:price|budget) limit)\b/i.test(
      normalized,
    )
  )
    return undefined;
  const match =
    /(?:₹|\brs\.?|\binr)\s*(\d+(?:\.\d+)?)|\b(?:under|below|less than|within|up to|budget(?: of)?|maximum|max(?:imum)?(?: budget)?)\s*(?:(?:₹|rs\.?|inr)\s*)?(\d+(?:\.\d+)?)/i.exec(
      normalized,
    );
  const amount = Number(match?.[1] ?? match?.[2]);
  return Number.isFinite(amount) && amount > 0 && amount <= 1_000_000 ? amount : undefined;
}

export function rankByRating<T extends { rating: number }>(items: T[], limit = 5): T[] {
  return [...items].sort((left, right) => right.rating - left.rating).slice(0, limit);
}
