"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Loader2,
  RefreshCw,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { generateMealPlan } from "@/lib/backend";
import { CUISINE_OPTIONS, DAYS_META, HEALTH_GOAL_OPTIONS } from "@/lib/defaults";
import type {
  AisleCategory,
  DayKey,
  DayPlan,
  DinnerMode,
  HouseholdProfile,
  InventoryItem,
  LeftoverItem,
  LunchMode,
  Recipe,
} from "@/types/kitchen";

export type PlannerSubView =
  | "root"
  | "wizard-1"
  | "wizard-2"
  | "wizard-3"
  | "day-detail"
  | "recipe-detail";

interface PlannerTabProps {
  subView: PlannerSubView;
  setSubView: (v: PlannerSubView) => void;
  plans: Record<DayKey, DayPlan>;
  inventory: InventoryItem[];
  leftovers: LeftoverItem[];
  profile: HouseholdProfile;
  onUpdatePlans: (next: Record<DayKey, DayPlan>) => void;
  onMarkCooked: (
    dayKey: DayKey,
    slot: "lunch" | "dinner",
    recipe: Recipe,
    saveLeftover: boolean
  ) => void;
  onAddToShop: (name: string, category: AisleCategory, reason: string) => void;
  onGoToProfile: () => void;
  onToast: (msg: string) => void;
}

function getTodayKey(): DayKey {
  const map: DayKey[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return map[new Date().getDay()] ?? "Mon";
}

export function PlannerTab({
  subView,
  setSubView,
  plans,
  inventory,
  leftovers,
  profile,
  onUpdatePlans,
  onMarkCooked,
  onAddToShop,
  onGoToProfile,
  onToast,
}: PlannerTabProps) {
  const [todayKey, setTodayKey] = useState<DayKey>("Mon");
  const [selectedDay, setSelectedDay] = useState<DayKey>("Mon");

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const currentDay = getTodayKey();
      setTodayKey(currentDay);
      setSelectedDay(currentDay);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  const [selectedSlot, setSelectedSlot] = useState<"lunch" | "dinner">("dinner");
  const [priorityIds, setPriorityIds] = useState<string[]>(() =>
    inventory
      .filter((i) => i.level !== "Out" && i.daysRemaining <= 4 && !i.isPremade)
      .map((i) => i.id)
  );
  const [planWeekendLeftover, setPlanWeekendLeftover] = useState(true);
  const [saveLeftoverCheck, setSaveLeftoverCheck] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [genNotice, setGenNotice] = useState<string | null>(null);

  const isInKitchen = (ingName: string) => {
    const lower = ingName.toLowerCase();
    if (lower.includes("leftover")) return leftovers.length > 0;
    return inventory.some(
      (i) =>
        i.level !== "Out" &&
        (i.name.toLowerCase().includes(lower) ||
          lower.includes(i.name.toLowerCase()))
    );
  };

  const buildSchedulePayload = (srcPlans: Record<DayKey, DayPlan>) => {
    const out = {} as Record<DayKey, { lunchMode: LunchMode; dinnerMode: DinnerMode }>;
    for (const d of DAYS_META) {
      out[d.key] = {
        lunchMode: srcPlans[d.key].lunchMode,
        dinnerMode: srcPlans[d.key].dinnerMode,
      };
    }
    return out;
  };

  const setDayMode = (
    dayKey: DayKey,
    field: "lunchMode" | "dinnerMode",
    value: LunchMode | DinnerMode
  ) => {
    const cur = plans[dayKey];
    const updatedDay: DayPlan = {
      ...cur,
      [field]: value,
      lunchRecipe: field === "lunchMode" && value === "off" ? null : cur.lunchRecipe,
      dinnerRecipe:
        field === "dinnerMode" && value === "out" ? null : cur.dinnerRecipe,
    };
    const nextPlans = { ...plans, [dayKey]: updatedDay };
    onUpdatePlans(nextPlans);

    // If user turns ON a meal that currently has no recipe, generate one right away!
    if (
      (field === "lunchMode" && value !== "off" && !updatedDay.lunchRecipe) ||
      (field === "dinnerMode" && value !== "out" && !updatedDay.dinnerRecipe)
    ) {
      void swapSingleMeal(
        dayKey,
        field === "lunchMode" ? "lunch" : "dinner",
        nextPlans
      );
    }
  };

  const generateFullWeek = async () => {
    setIsGenerating(true);
    setGenNotice(null);
    try {
      const priorityNames = inventory
        .filter((i) => priorityIds.includes(i.id))
        .map((i) => i.name);

      const data = await generateMealPlan({
        mode: "week",
        inventory,
        priorityIngredientNames: priorityNames,
        leftovers,
        schedule: buildSchedulePayload(plans),
        profile,
        planWeekendLeftover,
      });

      const nextPlans: Record<DayKey, DayPlan> = { ...plans };
      for (const m of data.meals ?? []) {
        if (nextPlans[m.dayKey]) {
          nextPlans[m.dayKey] = {
            ...nextPlans[m.dayKey],
            lunchRecipe:
              nextPlans[m.dayKey].lunchMode === "off" ? null : m.lunchRecipe,
            dinnerRecipe:
              nextPlans[m.dayKey].dinnerMode === "out" ? null : m.dinnerRecipe,
            lunchCooked: false,
            dinnerCooked: false,
          };
        }
      }

      onUpdatePlans(nextPlans);
      setGenNotice(data.notice ?? null);
      setSubView("wizard-3");
      onToast(
        data.source === "gemini"
          ? "Gemini generated your weekly menu!"
          : "Generated menu from built-in recipes"
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Could not generate menu."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const swapSingleMeal = async (
    dayKey: DayKey,
    slot: "lunch" | "dinner",
    basePlans: Record<DayKey, DayPlan> = plans
  ) => {
    const key = `${dayKey}-${slot}`;
    setSwappingKey(key);
    try {
      const existingRecipe =
        slot === "lunch"
          ? basePlans[dayKey].lunchRecipe
          : basePlans[dayKey].dinnerRecipe;
      const priorityNames = inventory
        .filter((i) => i.level !== "Out" && i.daysRemaining <= 3)
        .map((i) => i.name);

      const data = await generateMealPlan({
        mode: "single",
        targetDay: dayKey,
        targetSlot: slot,
        avoidTitle: existingRecipe?.title,
        inventory,
        priorityIngredientNames: priorityNames,
        leftovers,
        schedule: buildSchedulePayload(basePlans),
        profile,
      });

      if (!data.recipe) {
        onToast("Could not swap dish.");
        return;
      }

      const nextPlans: Record<DayKey, DayPlan> = {
        ...basePlans,
        [dayKey]: {
          ...basePlans[dayKey],
          ...(slot === "lunch"
            ? { lunchRecipe: data.recipe, lunchCooked: false }
            : { dinnerRecipe: data.recipe, dinnerCooked: false }),
        },
      };
      onUpdatePlans(nextPlans);
      onToast(`Swapped to ${data.recipe.title}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not swap dish.");
    } finally {
      setSwappingKey(null);
    }
  };

  const openWizard = () => {
    setPriorityIds(
      inventory
        .filter((i) => i.level !== "Out" && i.daysRemaining <= 4 && !i.isPremade)
        .map((i) => i.id)
    );
    setSubView("wizard-1");
  };

  const activeGoalLabels = profile.healthGoals
    .map((id) => HEALTH_GOAL_OPTIONS.find((g) => g.id === id)?.label ?? id);

  const renderWizardProgress = (step: 1 | 2 | 3) => (
    <div className="grid grid-cols-3 gap-2">
      {[
        { n: 1, label: "1. Schedule" },
        { n: 2, label: "2. Fridge" },
        { n: 3, label: "3. Menu" },
      ].map((s) => (
        <div key={s.n} className="space-y-1">
          <div
            className={`h-1.5 rounded-full ${
              s.n <= step ? "bg-[var(--primary)]" : "bg-[var(--border)]"
            }`}
          />
          <div
            className={`text-xs font-medium ${
              s.n === step ? "text-[var(--primary)]" : "text-[var(--fg-muted)]"
            }`}
          >
            {s.label}
          </div>
        </div>
      ))}
    </div>
  );

  // =========================================================================
  // WIZARD STEP 1: Schedule (WFH Lunch + Home / Dine Out Dinner)
  // =========================================================================
  if (subView === "wizard-1") {
    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("root")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            Cancel
          </button>
          <span className="text-xs font-semibold text-[var(--primary)]">
            Step 1 of 3
          </span>
        </div>

        {renderWizardProgress(1)}

        <div className="space-y-1">
          <h2 className="text-base font-semibold">
            Who is eating at home this week?
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Pick WFH lunches (&le;{profile.wfhLunchMaxMin}m) and mark any nights
            you plan to dine out or skip cooking.
          </p>
        </div>

        <div className="space-y-2.5">
          {DAYS_META.map((d) => {
            const p = plans[d.key];
            return (
              <div
                key={d.key}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{d.label}</span>
                  <span className="text-xs text-[var(--fg-muted)]">
                    {d.isWeekend
                      ? `Weekend · ${profile.weekendMaxMin}m`
                      : `Workday · <${profile.weekdayMaxMin}m`}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--fg-muted)]">Lunch</span>
                  <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
                    {(
                      [
                        { v: "off", l: "Off / Out" },
                        { v: "wfh1", l: "1p WFH" },
                        { v: "wfh2", l: "2p WFH" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => setDayMode(d.key, "lunchMode", opt.v)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                          p.lunchMode === opt.v
                            ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                            : "text-[var(--fg-muted)]"
                        }`}
                      >
                        {opt.l}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--fg-muted)]">Dinner</span>
                  <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
                    {(
                      [
                        { v: "home2", l: "Home 2p" },
                        { v: "home1", l: "Home 1p" },
                        { v: "out", l: "Dine Out" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => setDayMode(d.key, "dinnerMode", opt.v)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                          p.dinnerMode === opt.v
                            ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                            : "text-[var(--fg-muted)]"
                        }`}
                      >
                        {opt.l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setSubView("wizard-2")}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold"
        >
          Next: Fridge &amp; Preferences →
        </button>
      </div>
    );
  }

  // =========================================================================
  // WIZARD STEP 2: Priority Fridge Items + Cuisine & Health Preview
  // =========================================================================
  if (subView === "wizard-2") {
    const freshItems = inventory
      .filter((i) => i.level !== "Out" && i.zone === "Fridge" && !i.isPremade)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    const premadeItems = inventory.filter(
      (i) => i.level !== "Out" && i.isPremade
    );

    const togglePriority = (id: string) => {
      setPriorityIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    };

    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("wizard-1")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Schedule
          </button>
          <span className="text-xs font-semibold text-[var(--primary)]">
            Step 2 of 3
          </span>
        </div>

        {renderWizardProgress(2)}

        <div className="space-y-1">
          <h2 className="text-base font-semibold">
            What should we use up first?
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Items expiring in 2–4 days are pre-selected for early in the week.
          </p>
        </div>

        <section className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Fresh Produce, Meat &amp; Tofu
          </div>
          <div className="flex flex-wrap gap-2">
            {freshItems.map((item) => {
              const selected = priorityIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePriority(item.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    selected
                      ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                      : "bg-[var(--bg)] text-[var(--fg)] border-[var(--border)]"
                  }`}
                >
                  {item.name}
                  {item.daysRemaining <= 3 ? ` (${item.daysRemaining}d)` : ""}
                </button>
              );
            })}
          </div>
        </section>

        {premadeItems.length > 0 && (
          <section className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
              WFH Premade Ready (&le;15 min)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {premadeItems.map((item) => (
                <span
                  key={item.id}
                  className="px-2.5 py-1 rounded-lg text-xs bg-[var(--surface-subtle)]"
                >
                  {item.name}
                </span>
              ))}
            </div>
          </section>
        )}

        <label className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={planWeekendLeftover}
            onChange={(e) => setPlanWeekendLeftover(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[var(--primary)]"
          />
          <div>
            <div className="text-xs font-semibold">
              Plan extra weekend braise for Monday WFH lunch
            </div>
            <div className="text-xs text-[var(--fg-muted)] mt-0.5">
              Makes 90-min Saturday cooking double as an effortless weekday
              lunch bowl.
            </div>
          </div>
        </label>

        {/* Active Cuisines & Health Goals Summary */}
        <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Active Cuisines &amp; Health Goals
            </span>
            <button
              type="button"
              onClick={onGoToProfile}
              className="text-xs font-semibold text-[var(--primary)]"
            >
              Change
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {profile.cuisines.map((cid) => (
              <span
                key={cid}
                className="px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] text-[var(--fg)]"
              >
                {CUISINE_OPTIONS.find((c) => c.id === cid)?.label.split(" ")[0]}
              </span>
            ))}
            {profile.allowOccasionalSpicy && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--warning)]/15 text-[var(--warning)] font-medium">
                <Flame className="w-3 h-3" />
                Occasional Spicy
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {activeGoalLabels.map((lbl) => (
              <span
                key={lbl}
                className="px-2 py-0.5 rounded-md bg-[var(--primary)]/12 text-[var(--primary)] font-medium"
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={generateFullWeek}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Building your weekly menu…
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate Weekly Menu →
            </>
          )}
        </button>
      </div>
    );
  }

  // =========================================================================
  // WIZARD STEP 3: Review & Swap Generated Menu
  // =========================================================================
  if (subView === "wizard-3") {
    const dineOutCount = DAYS_META.filter(
      (d) => plans[d.key].dinnerMode === "out"
    ).length;

    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("wizard-2")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Fridge
          </button>
          <span className="text-xs font-semibold text-[var(--primary)]">
            Step 3 of 3
          </span>
        </div>

        {renderWizardProgress(3)}

        <div className="space-y-1">
          <h2 className="text-base font-semibold">
            Review &amp; swap your weekly menu
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            {dineOutCount} dine-out night{dineOutCount === 1 ? "" : "s"} · Tap
            Swap on any dish you want to change.
          </p>
        </div>

        {genNotice && (
          <div className="p-3 rounded-xl bg-[var(--warning)]/12 border border-[var(--warning)]/30 text-xs text-[var(--warning)]">
            {genNotice}
          </div>
        )}

        <div className="space-y-3">
          {DAYS_META.map((d) => {
            const p = plans[d.key];
            return (
              <div
                key={d.key}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-sm font-semibold">{d.label}</span>
                  <span className="text-xs text-[var(--fg-muted)]">
                    {d.isWeekend ? "Weekend 90m" : "Workday <60m"}
                  </span>
                </div>

                {p.lunchRecipe && (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs text-[var(--primary)] font-medium">
                        Lunch · {p.lunchMode === "wfh1" ? "1p" : "2p"} ·{" "}
                        {p.lunchRecipe.timeMin}m
                      </div>
                      <div className="text-sm font-medium mt-0.5">
                        {p.lunchRecipe.title}
                      </div>
                      {p.lunchRecipe.cnTitle && (
                        <div className="text-xs text-[var(--fg-muted)]">
                          {p.lunchRecipe.cnTitle}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={swappingKey === `${d.key}-lunch`}
                      onClick={() => swapSingleMeal(d.key, "lunch")}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-medium inline-flex items-center gap-1 shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${
                          swappingKey === `${d.key}-lunch` ? "animate-spin" : ""
                        }`}
                      />
                      Swap
                    </button>
                  </div>
                )}

                {p.dinnerRecipe ? (
                  <div
                    className={`flex items-start justify-between gap-2 ${
                      p.lunchRecipe ? "pt-2 border-t border-[var(--border)]/60" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)] font-medium flex-wrap">
                        <span>
                          Dinner · {p.dinnerMode === "home1" ? "1p" : "2p"} ·{" "}
                          {p.dinnerRecipe.cuisine} · {p.dinnerRecipe.timeMin}m
                        </span>
                        {p.dinnerRecipe.isSpicy && (
                          <span className="text-[var(--warning)] inline-flex items-center gap-0.5">
                            <Flame className="w-3 h-3" />
                            Spicy
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-medium mt-0.5">
                        {p.dinnerRecipe.title}
                      </div>
                      {p.dinnerRecipe.cnTitle && (
                        <div className="text-xs text-[var(--fg-muted)]">
                          {p.dinnerRecipe.cnTitle}
                        </div>
                      )}
                      {p.dinnerRecipe.missingIngredients.length > 0 && (
                        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                          {p.dinnerRecipe.missingIngredients.map((miss) => (
                            <button
                              key={miss}
                              type="button"
                              onClick={() =>
                                onAddToShop(miss, "Produce", `${d.key} Dinner`)
                              }
                              className="text-xs text-[var(--primary)] font-semibold underline"
                            >
                              + Shop: {miss}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={swappingKey === `${d.key}-dinner`}
                      onClick={() => swapSingleMeal(d.key, "dinner")}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-medium inline-flex items-center gap-1 shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${
                          swappingKey === `${d.key}-dinner` ? "animate-spin" : ""
                        }`}
                      />
                      Swap
                    </button>
                  </div>
                ) : (
                  <div
                    className={`text-xs text-[var(--fg-muted)] italic ${
                      p.lunchRecipe ? "pt-2 border-t border-[var(--border)]/60" : ""
                    }`}
                  >
                    Dinner: Dining Out / Skip Cooking
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setSubView("root");
            onToast("Weekly meal plan saved!");
          }}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          Done — View Weekly Plan
        </button>
      </div>
    );
  }

  // =========================================================================
  // FOCUSED DAY VIEW
  // =========================================================================
  if (subView === "day-detail") {
    const dayMeta = DAYS_META.find((d) => d.key === selectedDay) ?? DAYS_META[0];
    const p = plans[selectedDay];

    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("root")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            All Week
          </button>
          <span className="text-sm font-semibold">{dayMeta.label}</span>
          <span className="text-xs text-[var(--fg-muted)]">
            {dayMeta.isWeekend ? "90m budget" : "<60m budget"}
          </span>
        </div>

        {/* Same-day Lunch & Dinner Toggles */}
        <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Lunch</span>
            <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
              {(
                [
                  { v: "off", l: "Off / Out" },
                  { v: "wfh1", l: "1p WFH" },
                  { v: "wfh2", l: "2p WFH" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setDayMode(selectedDay, "lunchMode", opt.v)}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    p.lunchMode === opt.v
                      ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Dinner</span>
            <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
              {(
                [
                  { v: "home2", l: "Home 2p" },
                  { v: "home1", l: "Home 1p" },
                  { v: "out", l: "Dine Out" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setDayMode(selectedDay, "dinnerMode", opt.v)}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    p.dinnerMode === opt.v
                      ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Lunch Card */}
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Lunch (&le;{profile.wfhLunchMaxMin} min WFH)
          </h2>
          {p.lunchRecipe ? (
            <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-medium text-[var(--primary)]">
                    {p.lunchRecipe.cuisine} · {p.lunchRecipe.timeMin} min ·{" "}
                    {p.lunchMode === "wfh1" ? "1 person" : "2 people"}
                  </span>
                  <h3 className="text-sm font-semibold mt-0.5">
                    {p.lunchRecipe.title}
                  </h3>
                  {p.lunchRecipe.cnTitle && (
                    <p className="text-xs text-[var(--fg-muted)]">
                      {p.lunchRecipe.cnTitle}
                    </p>
                  )}
                </div>
                {p.lunchCooked && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-[var(--success)]/15 text-[var(--success)]">
                    Cooked
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSlot("lunch");
                    setSubView("recipe-detail");
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
                >
                  Open Cook Mode
                </button>
                <button
                  type="button"
                  disabled={swappingKey === `${selectedDay}-lunch`}
                  onClick={() => swapSingleMeal(selectedDay, "lunch")}
                  className="px-3.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] text-xs font-medium inline-flex items-center gap-1"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      swappingKey === `${selectedDay}-lunch` ? "animate-spin" : ""
                    }`}
                  />
                  Swap
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--fg-muted)]">
              No lunch planned at home. Toggle 1p or 2p WFH above if you stay
              home today.
            </div>
          )}
        </section>

        {/* Dinner Card */}
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Dinner (
            {dayMeta.isWeekend
              ? `Up to ${profile.weekendMaxMin} min`
              : `Under ${profile.weekdayMaxMin} min`}
            )
          </h2>
          {p.dinnerRecipe ? (
            <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--primary)]">
                    <span>
                      {p.dinnerRecipe.cuisine} · {p.dinnerRecipe.timeMin} min
                    </span>
                    {p.dinnerRecipe.isSpicy && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--warning)]">
                        <Flame className="w-3 h-3" />
                        Spicy
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold mt-0.5">
                    {p.dinnerRecipe.title}
                  </h3>
                  {p.dinnerRecipe.cnTitle && (
                    <p className="text-xs text-[var(--fg-muted)]">
                      {p.dinnerRecipe.cnTitle}
                    </p>
                  )}
                </div>
                {p.dinnerCooked && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-[var(--success)]/15 text-[var(--success)]">
                    Cooked
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {p.dinnerRecipe.ingredients.map((ing) => (
                  <span
                    key={ing}
                    className={`px-2 py-0.5 rounded-md text-xs ${
                      isInKitchen(ing)
                        ? "bg-[var(--bg)] border border-[var(--border)]"
                        : "bg-[var(--warning)]/15 text-[var(--warning)]"
                    }`}
                  >
                    {ing}
                  </span>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSlot("dinner");
                    setSubView("recipe-detail");
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
                >
                  Open Cook Mode
                </button>
                <button
                  type="button"
                  disabled={swappingKey === `${selectedDay}-dinner`}
                  onClick={() => swapSingleMeal(selectedDay, "dinner")}
                  className="px-3.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] text-xs font-medium inline-flex items-center gap-1"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      swappingKey === `${selectedDay}-dinner`
                        ? "animate-spin"
                        : ""
                    }`}
                  />
                  Swap
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-start gap-3">
              <UtensilsCrossed className="w-5 h-5 text-[var(--fg-muted)] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold">Dining Out Tonight</div>
                <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                  No cooking tonight! Your fridge items stay reserved for your
                  next home-cooked meal.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // COOK MODE (STEP-BY-STEP PARALLEL TIMELINE + MARK COOKED)
  // =========================================================================
  if (subView === "recipe-detail") {
    const p = plans[selectedDay];
    const recipe = selectedSlot === "lunch" ? p.lunchRecipe : p.dinnerRecipe;
    const isCooked = selectedSlot === "lunch" ? p.lunchCooked : p.dinnerCooked;

    if (!recipe) {
      setSubView("day-detail");
      return null;
    }

    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("day-detail")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to {selectedDay}
          </button>
          <span className="text-xs font-semibold text-[var(--fg-muted)]">
            {recipe.timeMin} min total
          </span>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--primary)]">
            <span>{recipe.cuisine}</span>
            <span>·</span>
            <span>{recipe.tag}</span>
            {recipe.isSpicy && (
              <span className="inline-flex items-center gap-0.5 text-[var(--warning)]">
                <Flame className="w-3 h-3" />
                Spicy
              </span>
            )}
          </div>
          <h2 className="text-lg font-semibold leading-snug">{recipe.title}</h2>
          {recipe.cnTitle && (
            <p className="text-xs text-[var(--fg-muted)]">{recipe.cnTitle}</p>
          )}
        </div>

        {/* Health Guardrails */}
        <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Health Guardrails</span>
            <button
              type="button"
              onClick={onGoToProfile}
              className="text-xs font-medium text-[var(--primary)]"
            >
              Adjust Goals
            </button>
          </div>
          <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
            {recipe.healthNote}
          </p>
        </div>

        {/* Ingredients Check */}
        <section className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Ingredients Check
          </h3>
          <div className="space-y-2">
            {recipe.ingredients.map((ing) => {
              const have = isInKitchen(ing);
              return (
                <div
                  key={ing}
                  className="flex items-center justify-between text-xs gap-2"
                >
                  <span>{ing}</span>
                  {have ? (
                    <span className="text-[var(--success)] font-medium shrink-0">
                      In Kitchen
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onAddToShop(
                          ing,
                          "Produce",
                          `${selectedDay} ${selectedSlot}`
                        )
                      }
                      className="text-[var(--primary)] font-semibold shrink-0"
                    >
                      + Add to Shop
                    </button>
                  )}
                </div>
              );
            })}
            {recipe.missingIngredients.map((miss) => (
              <div
                key={miss}
                className="flex items-center justify-between text-xs gap-2 pt-1.5 border-t border-[var(--border)]/60"
              >
                <span className="text-[var(--warning)] font-medium">
                  {miss}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onAddToShop(
                      miss,
                      "Produce",
                      `${selectedDay} ${selectedSlot}`
                    )
                  }
                  className="text-[var(--primary)] font-semibold shrink-0"
                >
                  + Add to Shop
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Parallel Cooking Timeline */}
        <section className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Parallel Cooking Order
          </h3>
          <ol className="space-y-3">
            {recipe.steps.map((st, idx) => (
              <li key={`${st.time}-${idx}`} className="flex items-start gap-3">
                <span className="px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] font-mono text-xs font-semibold tabular-nums shrink-0">
                  {st.time}
                </span>
                <span className="text-xs leading-relaxed">
                  {st.instruction}
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Mark Cooked + Save Leftover */}
        {isCooked ? (
          <div className="p-3.5 rounded-2xl bg-[var(--success)]/12 border border-[var(--success)]/30 text-center text-xs font-semibold text-[var(--success)]">
            Marked Cooked — Kitchen inventory updated!
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
            {selectedSlot === "dinner" && (
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveLeftoverCheck}
                  onChange={(e) => setSaveLeftoverCheck(e.target.checked)}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span className="text-xs">
                  Save leftovers for a 10-min WFH lunch tomorrow
                </span>
              </label>
            )}
            <button
              type="button"
              onClick={() =>
                onMarkCooked(
                  selectedDay,
                  selectedSlot,
                  recipe,
                  selectedSlot === "dinner" && saveLeftoverCheck
                )
              }
              className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold"
            >
              Mark Cooked &amp; Update Kitchen
            </button>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // ROOT PLANNER VIEW (Today Check-in + Weekly Overview)
  // =========================================================================
  const todayPlan = plans[todayKey];
  return (
    <div className="animate-view space-y-4">
      {/* Today's Morning WFH & Dine-Out Check-in */}
      <section className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
              Today&apos;s Check-in ({todayKey})
            </div>
            <div className="text-xs text-[var(--fg-muted)] mt-0.5">
              Flip anytime if you WFH or decide to dine out
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedDay(todayKey);
              setSubView("day-detail");
            }}
            className="text-xs font-semibold text-[var(--primary)] shrink-0"
          >
            Cook Today →
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Lunch</span>
            <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
              {(
                [
                  { v: "off", l: "Off / Out" },
                  { v: "wfh1", l: "1p WFH" },
                  { v: "wfh2", l: "2p WFH" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setDayMode(todayKey, "lunchMode", opt.v)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    todayPlan.lunchMode === opt.v
                      ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Dinner</span>
            <div className="inline-flex rounded-lg bg-[var(--bg)] border border-[var(--border)] p-0.5 text-xs">
              {(
                [
                  { v: "home2", l: "Home 2p" },
                  { v: "home1", l: "Home 1p" },
                  { v: "out", l: "Dine Out" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setDayMode(todayKey, "dinnerMode", opt.v)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    todayPlan.dinnerMode === opt.v
                      ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Wizard Entry CTA */}
      <button
        type="button"
        onClick={openWizard}
        className="w-full p-3.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-between gap-3"
      >
        <div className="text-left">
          <div className="text-sm font-semibold">
            3-Step Weekly Meal Wizard
          </div>
          <div className="text-xs opacity-90">
            Schedule WFH &amp; dine-out nights → pick fridge items → generate
          </div>
        </div>
        <Sparkles className="w-5 h-5 shrink-0" />
      </button>

      {/* Weekly Mon-Sun List */}
      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
          This Week · Tap Any Day to Cook
        </h2>
        <div className="space-y-2">
          {DAYS_META.map((d) => {
            const p = plans[d.key];
            const isToday = d.key === todayKey;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => {
                  setSelectedDay(d.key);
                  setSubView("day-detail");
                }}
                className={`w-full text-left p-3.5 rounded-2xl bg-[var(--surface)] border transition-colors space-y-2 ${
                  isToday
                    ? "border-[var(--primary)]/50"
                    : "border-[var(--border)] hover:border-[var(--primary)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{d.key}</span>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--primary)]/12 text-[var(--primary)] text-xs font-semibold">
                        Today
                      </span>
                    )}
                    <span className="text-xs text-[var(--fg-muted)]">
                      {d.isWeekend
                        ? `${profile.weekendMaxMin}m`
                        : `<${profile.weekdayMaxMin}m`}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--fg-muted)]" />
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={
                        p.lunchMode === "off"
                          ? "text-[var(--fg-muted)]"
                          : "text-[var(--primary)] font-medium"
                      }
                    >
                      {p.lunchMode === "off"
                        ? "Lunch: Off / Out"
                        : `WFH Lunch (${p.lunchMode === "wfh1" ? "1p" : "2p"} · ≤15m)`}
                    </span>
                    <span className="text-[var(--fg-muted)] truncate max-w-[180px]">
                      {p.lunchRecipe ? p.lunchRecipe.title : "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {p.dinnerMode === "out" ? (
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] font-medium">
                        Dining Out
                      </span>
                    ) : (
                      <span className="font-medium">
                        Dinner ({p.dinnerMode === "home1" ? "1p" : "2p"})
                      </span>
                    )}
                    <span className="text-[var(--fg-muted)] truncate max-w-[180px]">
                      {p.dinnerRecipe
                        ? p.dinnerRecipe.title
                        : p.dinnerMode === "out"
                          ? "No cooking"
                          : "—"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
