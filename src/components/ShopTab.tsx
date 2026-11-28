"use client";

import { useState } from "react";
import { Check, Plus, Share2 } from "lucide-react";
import { formatShoppingListForShare } from "@/lib/backend";
import { AISLE_CATEGORIES } from "@/lib/defaults";
import type {
  AisleCategory,
  InventoryItem,
  ShoppingItem,
} from "@/types/kitchen";

interface ShopTabProps {
  shoppingList: ShoppingItem[];
  inventory: InventoryItem[];
  onAddItem: (name: string, category: AisleCategory, reason: string) => void;
  onToggleChecked: (id: string) => void;
  onMoveCheckedToKitchen: () => void;
  onToast: (msg: string) => void;
}

export function ShopTab({
  shoppingList,
  inventory,
  onAddItem,
  onToggleChecked,
  onMoveCheckedToKitchen,
  onToast,
}: ShopTabProps) {
  const [quickName, setQuickName] = useState("");
  const [quickCategory, setQuickCategory] = useState<AisleCategory>("Produce");

  const lowNotListed = inventory.filter(
    (inv) =>
      (inv.level === "Low" || inv.level === "Out") &&
      !shoppingList.some((s) =>
        s.name.toLowerCase().includes(inv.name.toLowerCase())
      )
  );

  const checkedCount = shoppingList.filter((i) => i.checked).length;

  const submitQuickAdd = () => {
    const trimmed = quickName.trim();
    if (!trimmed) return;
    onAddItem(trimmed, quickCategory, "Manual");
    setQuickName("");
  };

  const handleShareList = async () => {
    const text = formatShoppingListForShare(shoppingList);
    try {
      if (navigator.share) {
        await navigator.share({ title: "WokPlan Shopping List", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      onToast("Copied shopping list — paste into Messages or WeChat!");
    } catch {
      onToast("Could not share shopping list.");
    }
  };

  return (
    <div className="animate-view space-y-4">
      {/* Quick Add Bar */}
      <div className="p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitQuickAdd()}
            placeholder="Add missing item (e.g., Oyster sauce, Miso)..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--primary)]"
          />
          <button
            type="button"
            onClick={submitQuickAdd}
            className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {AISLE_CATEGORIES.map((aisle) => (
            <button
              key={aisle}
              type="button"
              onClick={() => setQuickCategory(aisle)}
              className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap transition-colors ${
                quickCategory === aisle
                  ? "bg-[var(--fg)] text-[var(--bg)] font-medium"
                  : "bg-[var(--surface-subtle)] text-[var(--fg-muted)]"
              }`}
            >
              {aisle}
            </button>
          ))}
        </div>
      </div>

      {/* Low Pantry Suggestions */}
      {lowNotListed.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
          <div className="text-xs font-semibold text-[var(--warning)]">
            Running Low in Kitchen — Tap to Add
          </div>
          <div className="flex flex-wrap gap-1.5">
            {lowNotListed.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() =>
                  onAddItem(
                    inv.cnName ? `${inv.name} (${inv.cnName})` : inv.name,
                    inv.category,
                    "Running low"
                  )
                }
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs font-medium hover:border-[var(--primary)]"
              >
                + {inv.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Aisle-Grouped List */}
      {shoppingList.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-1">
          <div className="text-sm font-semibold">Mini list is all clear!</div>
          <p className="text-xs text-[var(--fg-muted)]">
            Missing items from planned recipes and low pantry staples will group
            here by T&amp;T / 99 Ranch aisle.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--fg-muted)]">
              {shoppingList.filter((i) => !i.checked).length} items left to buy
            </span>
            <button
              type="button"
              onClick={handleShareList}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share List
            </button>
          </div>

          {AISLE_CATEGORIES.map((aisle) => {
            const items = shoppingList.filter((i) => i.category === aisle);
            if (items.length === 0) return null;
            return (
              <section
                key={aisle}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5"
              >
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
                  {aisle}
                </h2>
                <div className="space-y-2.5">
                  {items.map((item) => (
                    <label
                      key={item.id}
                      className="flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleChecked(item.id)}
                          className="w-4 h-4 accent-[var(--primary)] shrink-0"
                        />
                        <span
                          className={`text-sm truncate ${
                            item.checked
                              ? "line-through text-[var(--fg-muted)]"
                              : ""
                          }`}
                        >
                          {item.name}
                        </span>
                      </div>
                      <span className="text-xs text-[var(--fg-muted)] shrink-0">
                        {item.reason}
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {checkedCount > 0 && (
        <button
          type="button"
          onClick={onMoveCheckedToKitchen}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          Move {checkedCount} Checked Item{checkedCount > 1 ? "s" : ""} to
          Kitchen
        </button>
      )}
    </div>
  );
}
