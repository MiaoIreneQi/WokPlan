"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  Cloud,
  HardDrive,
  Heart,
  RefreshCw,
  Refrigerator,
  ShoppingCart,
} from "lucide-react";
import { KitchenTab, type KitchenSubView } from "@/components/KitchenTab";
import { PlannerTab, type PlannerSubView } from "@/components/PlannerTab";
import { ProfileTab } from "@/components/ProfileTab";
import { ShopTab } from "@/components/ShopTab";
import {
  absorbPartnerInviteLink,
  getGoogleSheetUrl,
  loadHouseholdState,
  saveHouseholdState,
  setGoogleSheetUrl,
} from "@/lib/backend";
import { createDefaultHouseholdState } from "@/lib/defaults";
import type {
  AisleCategory,
  DayKey,
  DayPlan,
  HouseholdProfile,
  HouseholdState,
  InventoryItem,
  Recipe,
  StockLevel,
} from "@/types/kitchen";

type TabId = "kitchen" | "planner" | "shop" | "profile";

const STOCK_CYCLE: StockLevel[] = ["Full", "Half", "Low", "Out"];

export function WokPlanApp() {
  const [tab, setTab] = useState<TabId>("planner");
  const [kitchenSubView, setKitchenSubView] = useState<KitchenSubView>("root");
  const [plannerSubView, setPlannerSubView] = useState<PlannerSubView>("root");
  const [state, setState] = useState<HouseholdState>(() =>
    createDefaultHouseholdState()
  );
  const [sheetUrl, setSheetUrlState] = useState<string>("");
  const [storageMode, setStorageMode] = useState<"sheet" | "local">("local");
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(true);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshFromStorage = useCallback(async () => {
    setIsSyncing(true);
    const currentUrl = getGoogleSheetUrl();
    setSheetUrlState(currentUrl);
    const { state: loaded, mode, hasGeminiKey: hasKey } =
      await loadHouseholdState();
    setState(loaded);
    setStorageMode(mode);
    setHasGeminiKey(hasKey);
    setIsSyncing(false);
    showToast(
      mode === "sheet"
        ? "Synced latest data from Google Sheet"
        : "Refreshed local kitchen data"
    );
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    const joinedViaInvite = absorbPartnerInviteLink();
    const currentUrl = getGoogleSheetUrl();
    loadHouseholdState().then(({ state: loaded, mode, hasGeminiKey: hasKey }) => {
      if (cancelled) return;
      setSheetUrlState(currentUrl);
      setState(loaded);
      setStorageMode(mode);
      setHasGeminiKey(hasKey);
      setIsSyncing(false);
      if (joinedViaInvite) {
        showToast(
          mode === "sheet"
            ? "Connected to your shared Google Sheet!"
            : "Saved link — check your Google Sheet Web App permissions."
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const persistState = useCallback((nextState: HouseholdState) => {
    setState(nextState);
    void saveHouseholdState(nextState);
  }, []);

  const handleSaveSheetUrl = async (url: string) => {
    setGoogleSheetUrl(url);
    setSheetUrlState(url);
    setIsSyncing(true);
    const { state: loaded, mode, hasGeminiKey: hasKey } =
      await loadHouseholdState();
    setState(loaded);
    setStorageMode(mode);
    setHasGeminiKey(hasKey);
    setIsSyncing(false);
    if (!url) {
      showToast("Disconnected Google Sheet — using local phone storage.");
    } else if (mode === "sheet") {
      showToast("Connected to Google Sheet! Ready for 2-phone sync.");
    } else {
      showToast(
        "Could not reach that Apps Script URL. Verify Deploy → Who has access: Anyone."
      );
    }
  };

  const handleSelectTab = (nextTab: TabId) => {
    setTab(nextTab);
    if (nextTab === "kitchen") setKitchenSubView("root");
    if (nextTab === "planner") setPlannerSubView("root");
  };

  // --- Inventory handlers ---
  const handleCycleLevel = (id: string) => {
    let message: string | null = null;
    const nextInv = state.inventory.map((item) => {
      if (item.id !== id) return item;
      const nextLevel =
        STOCK_CYCLE[(STOCK_CYCLE.indexOf(item.level) + 1) % STOCK_CYCLE.length];
      if (nextLevel === "Low") {
        message = `${item.name} marked Low — tap + Shop to restock`;
      } else if (nextLevel === "Out") {
        message = `${item.name} marked Out`;
      }
      return { ...item, level: nextLevel };
    });
    persistState({ ...state, inventory: nextInv });
    if (message) showToast(message);
  };

  const handleAddInventoryItems = (newItems: Omit<InventoryItem, "id">[]) => {
    const merged = [...state.inventory];
    for (const incoming of newItems) {
      const idx = merged.findIndex(
        (x) => x.name.toLowerCase() === incoming.name.toLowerCase()
      );
      if (idx >= 0) {
        merged[idx] = {
          ...merged[idx],
          level: "Full",
          daysRemaining: incoming.daysRemaining,
          isPremade: incoming.isPremade || merged[idx].isPremade,
        };
      } else {
        merged.unshift({
          ...incoming,
          id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        });
      }
    }
    persistState({ ...state, inventory: merged });
  };

  const handleRemoveOutItems = () => {
    const remaining = state.inventory.filter((i) => i.level !== "Out");
    persistState({ ...state, inventory: remaining });
    showToast("Swept finished items from Kitchen");
  };

  const handleFinishLeftover = (id: string) => {
    const remaining = state.leftovers.filter((l) => l.id !== id);
    persistState({ ...state, leftovers: remaining });
    showToast("Leftover marked finished");
  };

  // --- Planner handlers ---
  const handleUpdatePlans = (nextPlans: Record<DayKey, DayPlan>) => {
    persistState({ ...state, plans: nextPlans });
  };

  const handleMarkCooked = (
    dayKey: DayKey,
    slot: "lunch" | "dinner",
    recipe: Recipe,
    saveLeftover: boolean
  ) => {
    const nextPlans: Record<DayKey, DayPlan> = {
      ...state.plans,
      [dayKey]: {
        ...state.plans[dayKey],
        ...(slot === "lunch" ? { lunchCooked: true } : { dinnerCooked: true }),
      },
    };

    const nextInv = state.inventory.map((item) => {
      const used = recipe.ingredients.some(
        (ing) =>
          ing.toLowerCase().includes(item.name.toLowerCase()) ||
          item.name.toLowerCase().includes(ing.toLowerCase())
      );
      if (!used) return item;
      const stepped: StockLevel =
        item.level === "Full"
          ? "Half"
          : item.level === "Half"
            ? "Low"
            : item.level;
      return { ...item, level: stepped };
    });

    const nextLeftovers = saveLeftover
      ? [
          {
            id: `left-${Date.now()}`,
            name: `${recipe.title.split("+")[0].trim()} (Leftover)`,
            fromDay: dayKey,
            servings: 1,
          },
          ...state.leftovers,
        ]
      : state.leftovers;

    persistState({
      ...state,
      plans: nextPlans,
      inventory: nextInv,
      leftovers: nextLeftovers,
    });
    showToast(
      saveLeftover
        ? "Marked cooked + saved leftover for WFH lunch!"
        : "Marked cooked & updated Kitchen levels!"
    );
  };

  // --- Shopping List handlers ---
  const handleAddToShop = (
    name: string,
    category: AisleCategory,
    reason: string
  ) => {
    const exists = state.shoppingList.some(
      (i) => i.name.toLowerCase() === name.toLowerCase()
    );
    if (exists) {
      showToast(`${name} is already on your Shop list`);
      return;
    }
    const nextShop = [
      {
        id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        category,
        reason,
        checked: false,
      },
      ...state.shoppingList,
    ];
    persistState({ ...state, shoppingList: nextShop });
    showToast(`Added "${name}" to Shop list`);
  };

  const handleToggleShopItem = (id: string) => {
    const nextShop = state.shoppingList.map((i) =>
      i.id === id ? { ...i, checked: !i.checked } : i
    );
    persistState({ ...state, shoppingList: nextShop });
  };

  const handleMoveCheckedToKitchen = () => {
    const bought = state.shoppingList.filter((i) => i.checked);
    const remaining = state.shoppingList.filter((i) => !i.checked);

    const updatedInv = [...state.inventory];
    for (const item of bought) {
      const cleanName = item.name.split("(")[0].trim();
      const idx = updatedInv.findIndex(
        (x) => x.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (idx >= 0) {
        updatedInv[idx] = { ...updatedInv[idx], level: "Full" };
      } else {
        updatedInv.unshift({
          id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          cnName: "",
          category: item.category,
          zone:
            item.category === "Pantry"
              ? "Pantry"
              : item.category === "Frozen & Premade"
                ? "Freezer"
                : "Fridge",
          level: "Full",
          daysRemaining: item.category === "Pantry" ? 180 : 5,
          isPremade: item.category === "Frozen & Premade",
        });
      }
    }

    persistState({
      ...state,
      inventory: updatedInv,
      shoppingList: remaining,
    });
    showToast(
      `Moved ${bought.length} item${bought.length > 1 ? "s" : ""} into Kitchen!`
    );
  };

  // --- Profile handler ---
  const handleUpdateProfile = (nextProfile: HouseholdProfile) => {
    persistState({ ...state, profile: nextProfile });
  };

  const uncheckedShopCount = state.shoppingList.filter((i) => !i.checked).length;

  const headerInfo: Record<TabId, { title: string; subtitle: string }> = {
    kitchen: { title: "Kitchen", subtitle: "T&T / 99 Ranch Inventory" },
    planner: { title: "WokPlan", subtitle: "Home Meal Planner" },
    shop: { title: "Shopping List", subtitle: "Grouped by Market Aisle" },
    profile: { title: "Health & Sync", subtitle: "Google Sheet & Exam Goals" },
  };

  return (
    <div className="min-h-screen w-full flex justify-center sm:py-5 sm:px-4 bg-[var(--bg)]">
      <div className="w-full max-w-[460px] bg-[var(--bg)] sm:border sm:border-[var(--border)] sm:rounded-3xl sm:shadow-sm flex flex-col min-h-screen sm:min-h-[820px] sm:max-h-[880px] relative overflow-hidden">
        {/* Top Bar */}
        <header className="shrink-0 px-4 py-3 bg-[var(--surface)] border-b border-[var(--border)] flex items-center justify-between gap-2 z-10">
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight leading-tight truncate">
              {headerInfo[tab].title}
            </h1>
            <p className="text-xs text-[var(--fg-muted)] truncate">
              {headerInfo[tab].subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void refreshFromStorage()}
            title={
              storageMode === "sheet"
                ? "Synced with your shared Google Sheet — tap to refresh"
                : "Local storage — connect Google Sheet in Profile for 2-phone sync"
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--surface-subtle)] text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)] shrink-0"
          >
            {storageMode === "sheet" ? (
              <Cloud className="w-3.5 h-3.5 text-[var(--success)]" />
            ) : (
              <HardDrive className="w-3.5 h-3.5" />
            )}
            <span>{storageMode === "sheet" ? "Sheet Sync" : "Local"}</span>
            <RefreshCw
              className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`}
            />
          </button>
        </header>

        {/* Main Scroll Area */}
        <main className="flex-1 overflow-y-auto px-4 py-4 pb-24">
          {tab === "kitchen" && (
            <KitchenTab
              subView={kitchenSubView}
              setSubView={setKitchenSubView}
              inventory={state.inventory}
              leftovers={state.leftovers}
              onCycleLevel={handleCycleLevel}
              onAddItems={handleAddInventoryItems}
              onRemoveOutItems={handleRemoveOutItems}
              onFinishLeftover={handleFinishLeftover}
              onAddToShop={handleAddToShop}
              onToast={showToast}
            />
          )}

          {tab === "planner" && (
            <PlannerTab
              subView={plannerSubView}
              setSubView={setPlannerSubView}
              plans={state.plans}
              inventory={state.inventory}
              leftovers={state.leftovers}
              profile={state.profile}
              onUpdatePlans={handleUpdatePlans}
              onMarkCooked={handleMarkCooked}
              onAddToShop={handleAddToShop}
              onGoToProfile={() => handleSelectTab("profile")}
              onToast={showToast}
            />
          )}

          {tab === "shop" && (
            <ShopTab
              shoppingList={state.shoppingList}
              inventory={state.inventory}
              onAddItem={handleAddToShop}
              onToggleChecked={handleToggleShopItem}
              onMoveCheckedToKitchen={handleMoveCheckedToKitchen}
              onToast={showToast}
            />
          )}

          {tab === "profile" && (
            <ProfileTab
              profile={state.profile}
              sheetUrl={sheetUrl}
              storageMode={storageMode}
              hasGeminiKey={hasGeminiKey}
              onSaveSheetUrl={handleSaveSheetUrl}
              onUpdateProfile={handleUpdateProfile}
              onToast={showToast}
            />
          )}
        </main>

        {/* Toast */}
        {toast && (
          <div className="fixed sm:absolute bottom-20 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[420px] px-3.5 py-2.5 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs font-medium shadow-lg z-30">
            {toast}
          </div>
        )}

        {/* Bottom 4-Tab Bar */}
        <nav
          aria-label="Primary navigation"
          className="shrink-0 fixed sm:absolute bottom-0 left-0 right-0 max-w-[460px] mx-auto bg-[var(--surface)] border-t border-[var(--border)] grid grid-cols-4 px-2 py-2 z-20"
        >
          {(
            [
              { id: "kitchen", label: "Kitchen", Icon: Refrigerator },
              { id: "planner", label: "Planner", Icon: CalendarDays },
              { id: "shop", label: "Shop", Icon: ShoppingCart },
              { id: "profile", label: "Profile", Icon: Heart },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-1 rounded-xl text-xs font-medium transition-colors ${
                  active ? "text-[var(--primary)]" : "text-[var(--fg-muted)]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
                {id === "shop" && uncheckedShopCount > 0 && (
                  <span className="absolute top-0.5 right-4 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--primary)] text-[var(--primary-fg)] text-[11px] leading-[18px] font-semibold text-center">
                    {uncheckedShopCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
