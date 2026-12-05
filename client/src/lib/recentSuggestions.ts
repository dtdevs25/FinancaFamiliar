export type SuggestionKey =
  | "paymentSources"
  | "billDescriptions"
  | "cardPurchaseNames";

const STORAGE_PREFIX = "santos_finance_freq_";

type FreqMap = Record<string, { label: string; count: number; lastUsed: number }>;

function readMap(key: SuggestionKey): FreqMap {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function writeMap(key: SuggestionKey, map: FreqMap) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function saveFrequentValue(key: SuggestionKey, rawValue: string | null | undefined) {
  const clean = (rawValue || "").trim();
  if (!clean || clean.length < 2) return;
  if (clean.startsWith("WhatsApp (")) return;

  const map = readMap(key);
  const norm = clean.toLowerCase();
  const prev = map[norm];
  map[norm] = {
    label: clean,
    count: (prev?.count || 0) + 1,
    lastUsed: Date.now(),
  };
  writeMap(key, map);
}

export function removeFrequentValue(key: SuggestionKey, value: string) {
  const map = readMap(key);
  const norm = value.trim().toLowerCase();
  if (map[norm]) {
    delete map[norm];
    writeMap(key, map);
  }
}

export function getFrequentValues(
  key: SuggestionKey,
  dbValues: Array<string | null | undefined> = [],
  limit = 8
): string[] {
  const merged: FreqMap = { ...readMap(key) };

  for (const val of dbValues) {
    const clean = (val || "").trim();
    if (!clean || clean.length < 2) continue;
    if (clean.startsWith("WhatsApp (")) continue;
    if (clean.startsWith("Compra em ") || clean.startsWith("Compra no ")) continue;
    const norm = clean.toLowerCase();
    if (merged[norm]) {
      merged[norm] = {
        ...merged[norm],
        count: merged[norm].count + 1,
      };
    } else {
      merged[norm] = { label: clean, count: 1, lastUsed: 0 };
    }
  }

  return Object.values(merged)
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed)
    .slice(0, limit)
    .map((entry) => entry.label);
}
