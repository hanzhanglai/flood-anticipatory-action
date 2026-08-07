// ---------------------------------------------------------------------------
// Small display-formatting helpers. Presentation only — no business logic.
// ---------------------------------------------------------------------------

/** 166000 -> "166,000". Adds thousands separators. */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

/** 0.28 -> "28%". Rounds to a whole percent for display. */
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** 0.026 -> "2.6%". One decimal place, for the smaller attack-rate figures. */
export function formatPercent1dp(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/** 12345.6 -> "$12,346". Whole US dollars with thousands separators. */
export function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

/** Renders an ISO timestamp in a readable Cambodia-time string. */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
