"use client";

import { useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AISLE_CATEGORIES } from "@/lib/defaults";
import { parseReceiptPhotos } from "@/lib/backend";
import { compressReceiptImage, type CompressedImage } from "@/lib/image";
import type {
  AisleCategory,
  InventoryItem,
  LeftoverItem,
  ParsedReceiptItem,
  StockLevel,
  StorageZone,
} from "@/types/kitchen";

export type KitchenSubView = "root" | "scan-1" | "scan-2" | "add-item";

const LEVELS: StockLevel[] = ["Full", "Half", "Low", "Out"];

interface KitchenTabProps {
  subView: KitchenSubView;
  setSubView: (view: KitchenSubView) => void;
  inventory: InventoryItem[];
  leftovers: LeftoverItem[];
  onCycleLevel: (id: string) => void;
  onAddItems: (items: Omit<InventoryItem, "id">[]) => void;
  onRemoveOutItems: () => void;
  onFinishLeftover: (id: string) => void;
  onAddToShop: (name: string, category: AisleCategory, reason: string) => void;
  onToast: (msg: string) => void;
}

export function KitchenTab({
  subView,
  setSubView,
  inventory,
  leftovers,
  onCycleLevel,
  onAddItems,
  onRemoveOutItems,
  onFinishLeftover,
  onAddToShop,
  onToast,
}: KitchenTabProps) {
  const [filter, setFilter] = useState<
    "All" | "Use Soon" | "Premade" | "Fridge" | "Pantry"
  >("All");

  // Receipt scan flow state
  const [attachedPhotos, setAttachedPhotos] = useState<CompressedImage[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [reviewItems, setReviewItems] = useState<ParsedReceiptItem[]>([]);
  const [extraReviewName, setExtraReviewName] = useState("");

  // Manual add state
  const [manualName, setManualName] = useState("");
  const [manualCategory, setManualCategory] =
    useState<AisleCategory>("Produce");
  const [manualZone, setManualZone] = useState<StorageZone>("Fridge");
  const [manualDays, setManualDays] = useState(5);
  const [manualPremade, setManualPremade] = useState(false);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    try {
      const compressed = await Promise.all(
        files.slice(0, 3).map((f) => compressReceiptImage(f))
      );
      setAttachedPhotos((prev) => [...prev, ...compressed].slice(0, 3));
      onToast(
        `Attached ${compressed.length} photo${compressed.length > 1 ? "s" : ""} (auto-compressed)`
      );
    } catch {
      onToast("Could not process that photo — try JPEG or PNG.");
    }
    e.target.value = "";
  };

  const runReceiptParse = async (useSample: boolean) => {
    setIsScanning(true);
    setScanNotice(null);
    try {
      const data = await parseReceiptPhotos(attachedPhotos, useSample);
      setReviewItems(data.items ?? []);
      setScanNotice(data.notice ?? null);
      setSubView("scan-2");
      onToast(
        data.source === "gemini"
          ? `Gemini extracted ${(data.items ?? []).length} food items`
          : `Loaded ${(data.items ?? []).length} receipt items for review`
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Could not read receipt photo."
      );
    } finally {
      setIsScanning(false);
    }
  };

  const addExtraToReview = () => {
    const trimmed = extraReviewName.trim();
    if (!trimmed) return;
    setReviewItems((prev) => [
      ...prev,
      {
        rawText: "MANUAL ADD",
        name: trimmed,
        cnName: "",
        category: "Produce",
        zone: "Fridge",
        daysRemaining: 5,
        isPremade: false,
        selected: true,
      },
    ]);
    setExtraReviewName("");
  };

  const confirmReviewItems = () => {
    const chosen = reviewItems.filter((i) => i.selected);
    if (chosen.length === 0) {
      onToast("Select at least one item to save.");
      return;
    }
    onAddItems(
      chosen.map((c) => ({
        name: c.name,
        cnName: c.cnName,
        category: c.category,
        zone: c.zone,
        level: "Full",
        daysRemaining: c.daysRemaining,
        isPremade: c.isPremade,
      }))
    );
    setAttachedPhotos([]);
    setReviewItems([]);
    setScanNotice(null);
    setSubView("root");
    onToast(`Saved ${chosen.length} items to Kitchen!`);
  };

  const saveManualItem = () => {
    const trimmed = manualName.trim();
    if (!trimmed) {
      onToast("Please enter an ingredient name.");
      return;
    }
    onAddItems([
      {
        name: trimmed,
        cnName: "",
        category: manualCategory,
        zone: manualZone,
        level: "Full",
        daysRemaining: manualDays,
        isPremade: manualPremade,
      },
    ]);
    setManualName("");
    setManualPremade(false);
    setSubView("root");
    onToast(`Added "${trimmed}" to Kitchen`);
  };

  // --- SUB-VIEW: RECEIPT SCAN STEP 1 ---
  if (subView === "scan-1") {
    return (
      <div className="animate-view space-y-4">
        <button
          type="button"
          onClick={() => setSubView("root")}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Kitchen
        </button>

        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Scan Grocery Receipt</h2>
            <span className="text-xs font-medium text-[var(--primary)]">
              Step 1 of 2
            </span>
          </div>
          <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
            Take 1–3 photos of your T&amp;T, 99 Ranch, or other supermarket
            receipt. Photos are compressed on your phone before Gemini parses
            abbreviated food lines and strips out tax &amp; bag fees.
          </p>

          <label className="block cursor-pointer">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              onChange={handlePhotoSelect}
              className="hidden"
            />
            <div className="py-7 px-4 rounded-xl border-2 border-dashed border-[var(--border)] hover:border-[var(--primary)] bg-[var(--bg)] flex flex-col items-center justify-center gap-2 text-center transition-colors">
              <div className="w-12 h-12 rounded-full bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center">
                <Camera className="w-6 h-6" />
              </div>
              <span className="text-sm font-semibold">
                Tap to Open Camera or Photo Library
              </span>
              <span className="text-xs text-[var(--fg-muted)]">
                Snap top &amp; bottom separately for long receipts
              </span>
            </div>
          </label>

          {attachedPhotos.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {attachedPhotos.length} photo
                  {attachedPhotos.length > 1 ? "s" : ""} ready
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedPhotos([])}
                  className="text-[var(--fg-muted)] hover:text-[var(--danger)]"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {attachedPhotos.map((p, idx) => (
                  <span
                    key={`${p.fileName}-${idx}`}
                    className="px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] text-xs font-medium truncate max-w-[180px]"
                  >
                    Photo {idx + 1}: {p.fileName}
                  </span>
                ))}
              </div>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => runReceiptParse(false)}
                className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Reading receipt with Gemini…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Extract Ingredients →
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Sample Receipt Tester */}
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
          <div className="text-xs font-semibold text-[var(--fg-muted)] uppercase tracking-wide">
            No receipt handy right now?
          </div>
          <p className="text-xs text-[var(--fg-muted)]">
            Try the review step with a realistic 99 Ranch receipt (shrimp, choy
            sum, silken tofu, Wuxi wontons, udon, kimchi, spare ribs, salmon).
          </p>
          <button
            type="button"
            disabled={isScanning}
            onClick={() => runReceiptParse(true)}
            className="w-full py-2.5 rounded-xl bg-[var(--surface-subtle)] text-[var(--fg)] text-xs font-semibold hover:opacity-90"
          >
            Try Sample 99 Ranch Receipt →
          </button>
        </div>
      </div>
    );
  }

  // --- SUB-VIEW: RECEIPT SCAN STEP 2 (10-SECOND REVIEW) ---
  if (subView === "scan-2") {
    const selectedCount = reviewItems.filter((i) => i.selected).length;
    return (
      <div className="animate-view space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView("scan-1")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Photo
          </button>
          <span className="text-xs font-medium text-[var(--primary)]">
            Step 2 of 2 · {selectedCount} selected
          </span>
        </div>

        {scanNotice && (
          <div className="p-3 rounded-xl bg-[var(--warning)]/12 border border-[var(--warning)]/30 text-xs text-[var(--warning)]">
            {scanNotice}
          </div>
        )}

        <div className="space-y-2">
          {reviewItems.map((item, idx) => (
            <label
              key={`${item.name}-${idx}`}
              className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-start gap-3 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={item.selected}
                onChange={() =>
                  setReviewItems((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, selected: !x.selected } : x
                    )
                  )
                }
                className="mt-1 w-4 h-4 accent-[var(--primary)]"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {item.name}{" "}
                    {item.cnName && (
                      <span className="text-xs text-[var(--fg-muted)]">
                        {item.cnName}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-xs shrink-0 ${
                      item.daysRemaining <= 3
                        ? "text-[var(--warning)] font-semibold"
                        : "text-[var(--fg-muted)]"
                    }`}
                  >
                    {item.daysRemaining <= 3
                      ? `Use ${item.daysRemaining}d`
                      : `${item.daysRemaining}d`}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs text-[var(--fg-muted)] flex-wrap">
                  <span className="font-mono truncate max-w-[170px]">
                    {item.rawText}
                  </span>
                  <span>·</span>
                  <span>{item.zone}</span>
                  {item.isPremade && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--fg)] font-medium">
                      WFH Premade
                    </span>
                  )}
                </div>
              </div>
            </label>
          ))}
        </div>

        {/* Add extra item inline */}
        <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
          <label
            htmlFor="receipt-extra"
            className="text-xs font-semibold block"
          >
            Add anything bought elsewhere (Costco, Trader Joe&apos;s, fridge)
          </label>
          <div className="flex gap-2">
            <input
              id="receipt-extra"
              type="text"
              value={extraReviewName}
              onChange={(e) => setExtraReviewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addExtraToReview()}
              placeholder="e.g., Eggs, broccoli, roast duck..."
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--primary)]"
            />
            <button
              type="button"
              onClick={addExtraToReview}
              className="px-3 py-2 rounded-lg bg-[var(--surface-subtle)] text-xs font-semibold shrink-0"
            >
              + Add
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={confirmReviewItems}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          Save {selectedCount} Items to Kitchen
        </button>
      </div>
    );
  }

  // --- SUB-VIEW: MANUAL ADD ---
  if (subView === "add-item") {
    return (
      <div className="animate-view space-y-4">
        <button
          type="button"
          onClick={() => setSubView("root")}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Kitchen
        </button>

        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3.5">
          <h2 className="text-base font-semibold">Add Ingredient or Premade</h2>
          <div>
            <label
              htmlFor="manual-name"
              className="text-xs font-semibold block mb-1.5"
            >
              Item Name
            </label>
            <input
              id="manual-name"
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="e.g., Sea bass fillet, Char siu, Firm tofu"
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-cat"
                className="text-xs font-semibold block mb-1.5"
              >
                Supermarket Section
              </label>
              <select
                id="manual-cat"
                value={manualCategory}
                onChange={(e) =>
                  setManualCategory(e.target.value as AisleCategory)
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs"
              >
                {AISLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="manual-zone"
                className="text-xs font-semibold block mb-1.5"
              >
                Storage Zone
              </label>
              <select
                id="manual-zone"
                value={manualZone}
                onChange={(e) => setManualZone(e.target.value as StorageZone)}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs"
              >
                <option value="Fridge">Fridge</option>
                <option value="Freezer">Freezer</option>
                <option value="Pantry">Pantry</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="manual-days"
              className="text-xs font-semibold block mb-1.5"
            >
              Freshness Window
            </label>
            <select
              id="manual-days"
              value={manualDays}
              onChange={(e) => setManualDays(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs"
            >
              <option value={2}>Use soon (2 days — seafood / tender greens)</option>
              <option value={5}>Standard fresh (5 days — meat / tofu / veg)</option>
              <option value={10}>Hardy produce (10 days — radish / cabbage)</option>
              <option value={60}>Frozen / Pantry (60+ days)</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={manualPremade}
              onChange={(e) => setManualPremade(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
            <span className="text-xs">
              Supermarket premade / quick WFH ready (&le;15 min)
            </span>
          </label>

          <button
            type="button"
            onClick={saveManualItem}
            className="w-full py-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-sm font-semibold"
          >
            Add to Kitchen
          </button>
        </div>
      </div>
    );
  }

  // --- ROOT KITCHEN INVENTORY VIEW ---
  const activeItems = inventory.filter((i) => i.level !== "Out");
  const outCount = inventory.filter((i) => i.level === "Out").length;
  const urgentCount = activeItems.filter((i) => i.daysRemaining <= 3).length;
  const premadeCount = activeItems.filter((i) => i.isPremade).length;

  const filtered = activeItems
    .filter((i) => {
      if (filter === "Use Soon") return i.daysRemaining <= 3;
      if (filter === "Premade") return i.isPremade;
      if (filter === "Fridge") return i.zone === "Fridge";
      if (filter === "Pantry") return i.zone === "Pantry" || i.zone === "Freezer";
      return true;
    })
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  const levelBadgeClass = (lvl: StockLevel) => {
    if (lvl === "Full")
      return "bg-[var(--success)]/12 text-[var(--success)] border-[var(--success)]/30";
    if (lvl === "Half")
      return "bg-[var(--warning)]/12 text-[var(--warning)] border-[var(--warning)]/30";
    return "bg-[var(--danger)]/12 text-[var(--danger)] border-[var(--danger)]/30";
  };

  return (
    <div className="animate-view space-y-4">
      {/* Primary Actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setSubView("scan-1")}
          className="flex items-center gap-2.5 p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center shrink-0">
            <Camera className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">Scan Receipt</div>
            <div className="text-xs text-[var(--fg-muted)] truncate">
              T&amp;T / 99 Ranch
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubView("add-item")}
          className="flex items-center gap-2.5 p-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--surface-subtle)] text-[var(--fg)] flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">Add Item</div>
            <div className="text-xs text-[var(--fg-muted)] truncate">
              Manual / other store
            </div>
          </div>
        </button>
      </div>

      {/* Freshness Strip */}
      <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs">
        <span>
          <strong className="text-[var(--warning)]">{urgentCount}</strong> use
          in 2–3 days
        </span>
        <span className="text-[var(--fg-muted)]">·</span>
        <span>
          <strong>{premadeCount}</strong> quick WFH premade
        </span>
      </div>

      {/* Saved Leftovers */}
      {leftovers.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
            Saved Leftovers (WFH Lunch Ready)
          </h2>
          <div className="space-y-2">
            {leftovers.map((l) => (
              <div
                key={l.id}
                className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{l.name}</div>
                  <div className="text-xs text-[var(--fg-muted)]">
                    From {l.fromDay} dinner · Reheats in &le;10 min
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onFinishLeftover(l.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-medium shrink-0"
                >
                  Finished
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(["All", "Use Soon", "Premade", "Fridge", "Pantry"] as const).map(
          (f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                filter === f
                  ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                  : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--border)]"
              }`}
            >
              {f === "Premade" ? "Premade (半成品)" : f}
            </button>
          )
        )}
      </div>

      {/* Inventory Items */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
          <span>Tap level pill to cycle ({LEVELS.join(" → ")})</span>
          {outCount > 0 && (
            <button
              type="button"
              onClick={onRemoveOutItems}
              className="inline-flex items-center gap-1 text-[var(--primary)] font-medium shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Sweep {outCount} out
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center text-xs text-[var(--fg-muted)]">
            No items in this filter yet. Scan a receipt or add ingredients above.
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-medium">{item.name}</span>
                  {item.cnName && (
                    <span className="text-xs text-[var(--fg-muted)]">
                      {item.cnName}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-[var(--fg-muted)]">
                  <span>{item.zone}</span>
                  <span>·</span>
                  <span
                    className={
                      item.daysRemaining <= 3
                        ? "text-[var(--warning)] font-semibold"
                        : ""
                    }
                  >
                    {item.daysRemaining <= 3
                      ? `Use in ${item.daysRemaining}d`
                      : `~${item.daysRemaining}d`}
                  </span>
                  {item.isPremade && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--fg)] font-medium">
                      WFH &le;15m
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {item.level === "Low" && (
                  <button
                    type="button"
                    onClick={() =>
                      onAddToShop(
                        item.cnName ? `${item.name} (${item.cnName})` : item.name,
                        item.category,
                        "Running low"
                      )
                    }
                    className="px-2 py-1 rounded-lg text-xs font-medium bg-[var(--surface-subtle)] text-[var(--fg)]"
                  >
                    + Shop
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCycleLevel(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${levelBadgeClass(
                    item.level
                  )}`}
                >
                  {item.level}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
