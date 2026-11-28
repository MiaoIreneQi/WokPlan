import {
  createDefaultHouseholdState,
  DAYS_META,
  FALLBACK_DINNER_RECIPES,
  FALLBACK_LUNCH_RECIPES,
  HEALTH_GOAL_OPTIONS,
  SAMPLE_RECEIPT_ITEMS,
} from "@/lib/defaults";
import type { CompressedImage } from "@/lib/image";
import type {
  DayKey,
  DayPlan,
  DinnerMode,
  HouseholdProfile,
  HouseholdState,
  InventoryItem,
  LeftoverItem,
  LunchMode,
  ParsedReceiptItem,
  Recipe,
} from "@/types/kitchen";

const LOCAL_STATE_KEY = "wokplan_household_v1";
const SCRIPT_URL_KEY = "wokplan_google_sheet_url";

export function getGoogleSheetUrl(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(SCRIPT_URL_KEY) || "";
}

export function setGoogleSheetUrl(url: string): void {
  if (typeof window === "undefined") return;
  const trimmed = url.trim();
  if (!trimmed) {
    window.localStorage.removeItem(SCRIPT_URL_KEY);
  } else {
    window.localStorage.setItem(SCRIPT_URL_KEY, trimmed);
  }
}

/**
 * Checks if the app was opened via a 1-tap Partner Invite Link (?sync=...).
 * Saves the Google Sheet Script URL and cleans the query string from the URL bar.
 */
export function absorbPartnerInviteLink(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const syncUrl = params.get("sync");
  if (!syncUrl || !syncUrl.startsWith("https://script.google.com/")) {
    return false;
  }
  setGoogleSheetUrl(syncUrl);
  params.delete("sync");
  const cleanSearch = params.toString();
  const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
  window.history.replaceState({}, "", nextUrl);
  return true;
}

export function buildPartnerInviteLink(scriptUrl: string): string {
  if (typeof window === "undefined") return "";
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?sync=${encodeURIComponent(scriptUrl.trim())}`;
}

function saveLocalState(state: HouseholdState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

function loadLocalState(): HouseholdState {
  if (typeof window === "undefined") return createDefaultHouseholdState();
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) return createDefaultHouseholdState();
    const parsed = JSON.parse(raw) as Partial<HouseholdState>;
    const fallback = createDefaultHouseholdState();
    return {
      inventory: parsed.inventory ?? fallback.inventory,
      leftovers: parsed.leftovers ?? fallback.leftovers,
      plans: parsed.plans ? { ...fallback.plans, ...parsed.plans } : fallback.plans,
      shoppingList: parsed.shoppingList ?? fallback.shoppingList,
      profile: parsed.profile
        ? { ...fallback.profile, ...parsed.profile }
        : fallback.profile,
    };
  } catch {
    return createDefaultHouseholdState();
  }
}

async function callAppsScript<T>(
  scriptUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  // Using text/plain avoids CORS preflight OPTIONS requests, which Google Apps Script rejects.
  const res = await fetch(scriptUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`Google Sheet backend returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (data.ok === false) {
    throw new Error(data.error || "Google Sheet request failed.");
  }
  return data;
}

export async function loadHouseholdState(): Promise<{
  state: HouseholdState;
  mode: "sheet" | "local";
  hasGeminiKey: boolean;
}> {
  const scriptUrl = getGoogleSheetUrl();
  if (!scriptUrl) {
    return { state: loadLocalState(), mode: "local", hasGeminiKey: false };
  }

  try {
    const res = await callAppsScript<{
      state: Partial<HouseholdState> | null;
      hasGeminiKey?: boolean;
    }>(scriptUrl, { action: "load" });

    const defaults = createDefaultHouseholdState();
    if (!res.state) {
      // Brand new Google Sheet — seed starter data immediately
      const local = loadLocalState();
      await callAppsScript(scriptUrl, { action: "save", state: local });
      saveLocalState(local);
      return {
        state: local,
        mode: "sheet",
        hasGeminiKey: Boolean(res.hasGeminiKey),
      };
    }

    const merged: HouseholdState = {
      inventory: res.state.inventory ?? defaults.inventory,
      leftovers: res.state.leftovers ?? [],
      plans: res.state.plans
        ? { ...defaults.plans, ...res.state.plans }
        : defaults.plans,
      shoppingList: res.state.shoppingList ?? defaults.shoppingList,
      profile: res.state.profile
        ? { ...defaults.profile, ...res.state.profile }
        : defaults.profile,
    };
    saveLocalState(merged);
    return {
      state: merged,
      mode: "sheet",
      hasGeminiKey: Boolean(res.hasGeminiKey),
    };
  } catch {
    return { state: loadLocalState(), mode: "local", hasGeminiKey: false };
  }
}

export async function saveHouseholdState(state: HouseholdState): Promise<boolean> {
  saveLocalState(state);
  const scriptUrl = getGoogleSheetUrl();
  if (!scriptUrl) return false;

  try {
    await callAppsScript(scriptUrl, { action: "save", state });
    return true;
  } catch {
    return false;
  }
}

export async function parseReceiptPhotos(
  images: CompressedImage[],
  useSample = false
): Promise<{
  source: "gemini" | "sample" | "demo";
  items: ParsedReceiptItem[];
  notice?: string;
}> {
  if (useSample) {
    return { source: "sample", items: SAMPLE_RECEIPT_ITEMS };
  }

  const scriptUrl = getGoogleSheetUrl();
  if (!scriptUrl) {
    return {
      source: "demo",
      items: SAMPLE_RECEIPT_ITEMS,
      notice:
        "Connect your Google Sheet + Gemini key in the Profile tab to scan real receipts. Showing sample 99 Ranch items for now.",
    };
  }

  const res = await callAppsScript<{
    source: "gemini" | "no_key";
    items: ParsedReceiptItem[];
  }>(scriptUrl, { action: "parseReceipt", images });

  if (res.source !== "gemini") {
    return {
      source: "demo",
      items: SAMPLE_RECEIPT_ITEMS,
      notice:
        "Add GEMINI_API_KEY in Apps Script → Project Settings → Script Properties to scan real receipts. Showing sample 99 Ranch items for now.",
    };
  }

  return { source: "gemini", items: res.items ?? [] };
}

export interface GeneratePlanRequest {
  mode: "week" | "single";
  targetDay?: DayKey;
  targetSlot?: "lunch" | "dinner";
  avoidTitle?: string;
  inventory: InventoryItem[];
  priorityIngredientNames: string[];
  leftovers: LeftoverItem[];
  schedule: Record<DayKey, { lunchMode: LunchMode; dinnerMode: DinnerMode }>;
  profile: HouseholdProfile;
  planWeekendLeftover?: boolean;
}

function applyFallbackHealthNote(
  recipe: Recipe,
  input: GeneratePlanRequest
): Recipe {
  const specialGoals = input.profile.healthGoals.filter((g) => g !== "balanced");
  if (specialGoals.length === 0 && !input.profile.customHealthNote) {
    return recipe;
  }
  const labels = specialGoals
    .map((id) => HEALTH_GOAL_OPTIONS.find((x) => x.id === id)?.label ?? id)
    .join(", ");
  const extra = [
    labels ? `Adapted for ${labels}.` : "",
    input.profile.customHealthNote
      ? `Note: ${input.profile.customHealthNote}`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return { ...recipe, healthNote: `${recipe.healthNote} ${extra}`.trim() };
}

function buildFallbackPlan(input: GeneratePlanRequest): {
  source: "demo";
  notice?: string;
  kind: "week" | "single";
  meals?: { dayKey: DayKey; lunchRecipe: Recipe | null; dinnerRecipe: Recipe | null }[];
  recipe?: Recipe;
} {
  const allowSpicy = input.profile.allowOccasionalSpicy;
  const lunchPool = FALLBACK_LUNCH_RECIPES.filter((r) => allowSpicy || !r.isSpicy);
  const dinnerPool = FALLBACK_DINNER_RECIPES.filter((r) => allowSpicy || !r.isSpicy);

  if (input.mode === "single" && input.targetSlot) {
    const pool = input.targetSlot === "lunch" ? lunchPool : dinnerPool;
    const candidates = pool.filter((r) => r.title !== input.avoidTitle);
    const picked =
      candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    return {
      source: "demo",
      kind: "single",
      recipe: applyFallbackHealthNote(picked, input),
    };
  }

  let li = 0;
  let di = 0;
  const meals = DAYS_META.map((d) => {
    const sched = input.schedule[d.key];
    return {
      dayKey: d.key as DayKey,
      lunchRecipe:
        sched.lunchMode === "off"
          ? null
          : applyFallbackHealthNote(lunchPool[li++ % lunchPool.length], input),
      dinnerRecipe:
        sched.dinnerMode === "out"
          ? null
          : applyFallbackHealthNote(dinnerPool[di++ % dinnerPool.length], input),
    };
  });

  return {
    source: "demo",
    notice:
      "Using built-in multi-cuisine recipes. Connect your Google Sheet + Gemini key in Profile for custom AI recipes.",
    kind: "week",
    meals,
  };
}

export async function generateMealPlan(input: GeneratePlanRequest): Promise<{
  source: "gemini" | "demo";
  notice?: string;
  kind: "week" | "single";
  meals?: { dayKey: DayKey; lunchRecipe: Recipe | null; dinnerRecipe: Recipe | null }[];
  recipe?: Recipe;
}> {
  const scriptUrl = getGoogleSheetUrl();
  if (!scriptUrl) {
    return buildFallbackPlan(input);
  }

  const res = await callAppsScript<{
    source: "gemini" | "no_key";
    result:
      | {
          kind: "week";
          meals: { dayKey: DayKey; lunchRecipe: Recipe | null; dinnerRecipe: Recipe | null }[];
        }
      | { kind: "single"; recipe: Recipe }
      | null;
  }>(scriptUrl, { action: "generatePlan", input });

  if (res.source !== "gemini" || !res.result) {
    return buildFallbackPlan(input);
  }

  return { source: "gemini", ...res.result };
}

export function formatShoppingListForShare(
  items: { name: string; category: string; checked: boolean }[]
): string {
  const pending = items.filter((i) => !i.checked);
  if (pending.length === 0) return "WokPlan Shopping List: All clear!";
  const grouped: Record<string, string[]> = {};
  for (const item of pending) {
    if (!grouped[item.category]) grouped[item.category] = [];
    grouped[item.category].push(item.name);
  }
  const lines = ["WokPlan T&T / 99 Ranch Shopping List:"];
  for (const [aisle, names] of Object.entries(grouped)) {
    lines.push(`\n${aisle}:`);
    for (const n of names) lines.push(`- ${n}`);
  }
  return lines.join("\n");
}

export function formatWeeklyMenuForShare(plans: Record<DayKey, DayPlan>): string {
  const lines = ["WokPlan Weekly Menu:"];
  for (const d of DAYS_META) {
    const p = plans[d.key];
    const parts: string[] = [];
    if (p.lunchMode !== "off" && p.lunchRecipe) {
      parts.push(`Lunch (${p.lunchMode === "wfh1" ? "1p" : "2p"}): ${p.lunchRecipe.title}`);
    }
    if (p.dinnerMode === "out") {
      parts.push("Dinner: Dining Out");
    } else if (p.dinnerRecipe) {
      parts.push(`Dinner: ${p.dinnerRecipe.title}`);
    }
    lines.push(`${d.key}: ${parts.join(" | ") || "Open"}`);
  }
  return lines.join("\n");
}
