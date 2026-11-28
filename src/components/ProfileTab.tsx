"use client";

import { useState } from "react";
import { Cloud, Flame, Link2, Plus, Share2, X } from "lucide-react";
import { buildPartnerInviteLink } from "@/lib/backend";
import { CUISINE_OPTIONS, HEALTH_GOAL_OPTIONS } from "@/lib/defaults";
import type {
  CuisineId,
  HealthGoalId,
  HouseholdProfile,
} from "@/types/kitchen";

interface ProfileTabProps {
  profile: HouseholdProfile;
  sheetUrl: string;
  storageMode: "sheet" | "local";
  hasGeminiKey: boolean;
  onSaveSheetUrl: (url: string) => Promise<void>;
  onUpdateProfile: (next: HouseholdProfile) => void;
  onToast: (msg: string) => void;
}

export function ProfileTab({
  profile,
  sheetUrl,
  storageMode,
  hasGeminiKey,
  onSaveSheetUrl,
  onUpdateProfile,
  onToast,
}: ProfileTabProps) {
  const [newStaple, setNewStaple] = useState("");
  const [urlInput, setUrlInput] = useState(sheetUrl);
  const [isConnecting, setIsConnecting] = useState(false);

  const handleConnectSheet = async () => {
    const trimmed = urlInput.trim();
    if (trimmed && !trimmed.startsWith("https://script.google.com/")) {
      onToast(
        "Paste the Web App URL starting with https://script.google.com/..."
      );
      return;
    }
    setIsConnecting(true);
    await onSaveSheetUrl(trimmed);
    setIsConnecting(false);
  };

  const handleCopyPartnerLink = async () => {
    if (!sheetUrl) return;
    const link = buildPartnerInviteLink(sheetUrl);
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Join our WokPlan Kitchen",
          text: "Tap this link on your Pixel to connect our shared Google Sheet kitchen!",
          url: link,
        });
        return;
      }
      await navigator.clipboard.writeText(link);
      onToast("Copied 1-tap Partner Link — send it to your partner's Pixel!");
    } catch {
      onToast("Could not copy partner link.");
    }
  };

  const toggleCuisine = (id: CuisineId) => {
    const exists = profile.cuisines.includes(id);
    if (exists && profile.cuisines.length === 1) {
      onToast("Keep at least one cuisine selected.");
      return;
    }
    const nextCuisines = exists
      ? profile.cuisines.filter((c) => c !== id)
      : [...profile.cuisines, id];
    onUpdateProfile({ ...profile, cuisines: nextCuisines });
  };

  const toggleHealthGoal = (id: HealthGoalId) => {
    let nextGoals: HealthGoalId[];
    if (id === "balanced") {
      nextGoals = ["balanced"];
    } else {
      const withoutBalanced = profile.healthGoals.filter((g) => g !== "balanced");
      nextGoals = withoutBalanced.includes(id)
        ? withoutBalanced.filter((g) => g !== id)
        : [...withoutBalanced, id];
      if (nextGoals.length === 0) nextGoals = ["balanced"];
    }
    onUpdateProfile({ ...profile, healthGoals: nextGoals });
    onToast("Health goals updated — future AI plans will adapt automatically.");
  };

  const addPantryStaple = () => {
    const trimmed = newStaple.trim();
    if (!trimmed) return;
    if (
      profile.pantryStaples.some(
        (s) => s.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setNewStaple("");
      return;
    }
    onUpdateProfile({
      ...profile,
      pantryStaples: [...profile.pantryStaples, trimmed],
    });
    setNewStaple("");
  };

  const removePantryStaple = (staple: string) => {
    onUpdateProfile({
      ...profile,
      pantryStaples: profile.pantryStaples.filter((s) => s !== staple),
    });
  };

  return (
    <div className="animate-view space-y-4">
      {/* Shared Google Sheet Sync & Partner Pairing */}
      <section className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud
              className={`w-4 h-4 ${
                storageMode === "sheet"
                  ? "text-[var(--success)]"
                  : "text-[var(--fg-muted)]"
              }`}
            />
            <h2 className="text-sm font-semibold">
              Shared Google Sheet Sync (2 Phones)
            </h2>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
              storageMode === "sheet"
                ? "bg-[var(--success)]/12 text-[var(--success)]"
                : "bg-[var(--surface-subtle)] text-[var(--fg-muted)]"
            }`}
          >
            {storageMode === "sheet" ? "Connected" : "Local Only"}
          </span>
        </div>

        <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
          All groceries, meal plans, and your Gemini key stay privately in your
          shared Google Sheet in Google Drive. Paste your Apps Script Web App
          URL once below.
        </p>

        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--primary)]"
            />
            <button
              type="button"
              disabled={isConnecting}
              onClick={handleConnectSheet}
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold shrink-0 disabled:opacity-60"
            >
              {isConnecting ? "Saving…" : "Connect"}
            </button>
          </div>

          {storageMode === "sheet" && (
            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <span className="text-xs text-[var(--fg-muted)]">
                Gemini AI:{" "}
                <strong
                  className={
                    hasGeminiKey
                      ? "text-[var(--success)]"
                      : "text-[var(--warning)]"
                  }
                >
                  {hasGeminiKey ? "Ready" : "Add GEMINI_API_KEY in Script"}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleCopyPartnerLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--fg)]"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--primary)]" />
                Send 1-Tap Link to Partner
              </button>
            </div>
          )}

          {storageMode === "local" && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                See README for the 3-minute Google Sheet setup (free forever).
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Time Budget & Household Summary */}
      <section className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">
          Household &amp; Cooking Windows
        </h2>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
            <div className="text-[var(--fg-muted)]">Household</div>
            <div className="font-semibold mt-0.5">
              {profile.householdSize} People
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
            <div className="text-[var(--fg-muted)]">Main Stores</div>
            <div className="font-semibold mt-0.5">T&amp;T · 99 Ranch</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
            <div className="text-[var(--fg-muted)]">Mon–Thu Dinner</div>
            <div className="font-semibold mt-0.5">
              Under {profile.weekdayMaxMin} min
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
            <div className="text-[var(--fg-muted)]">Fri–Sun / WFH Lunch</div>
            <div className="font-semibold mt-0.5">
              {profile.weekendMaxMin}m / &le;{profile.wfhLunchMaxMin}m
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Cuisine Preferences */}
      <section className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Cuisine Preferences</h2>
          <p className="text-xs text-[var(--fg-muted)] mt-0.5">
            Mix popular Chinese regions (including HK/Cantonese) with Japanese
            and Korean home cooking.
          </p>
        </div>

        <div className="space-y-2">
          {CUISINE_OPTIONS.map((c) => {
            const active = profile.cuisines.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCuisine(c.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
                  active
                    ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                    : "bg-[var(--bg)] border-[var(--border)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{c.label}</div>
                  <div className="text-xs text-[var(--fg-muted)] mt-0.5 leading-snug">
                    {c.desc}
                  </div>
                </div>
                <div
                  className={`w-9 h-5 rounded-full shrink-0 mt-0.5 p-0.5 transition-colors ${
                    active ? "bg-[var(--primary)]" : "bg-[var(--border)]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-[var(--surface)] transition-transform ${
                      active ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Occasional Spicy Toggle */}
        <button
          type="button"
          onClick={() =>
            onUpdateProfile({
              ...profile,
              allowOccasionalSpicy: !profile.allowOccasionalSpicy,
            })
          }
          className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
            profile.allowOccasionalSpicy
              ? "bg-[var(--warning)]/12 border-[var(--warning)]/40"
              : "bg-[var(--bg)] border-[var(--border)]"
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Flame
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                profile.allowOccasionalSpicy
                  ? "text-[var(--warning)]"
                  : "text-[var(--fg-muted)]"
              }`}
            />
            <div>
              <div className="text-xs font-semibold">
                Allow Occasional Spicy Dishes
              </div>
              <div className="text-xs text-[var(--fg-muted)] mt-0.5">
                Mostly mild, with 1–2 favorites like Mapo Tofu or Kimchi Stew
                when ingredients match.
              </div>
            </div>
          </div>
          <div
            className={`w-9 h-5 rounded-full shrink-0 p-0.5 transition-colors ${
              profile.allowOccasionalSpicy
                ? "bg-[var(--warning)]"
                : "bg-[var(--border)]"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-[var(--surface)] transition-transform ${
                profile.allowOccasionalSpicy ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </div>
        </button>
      </section>

      {/* Annual Physical Exam Health Goals */}
      <section className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div>
          <h2 className="text-sm font-semibold">
            Annual Physical Exam Health Goals
          </h2>
          <p className="text-xs text-[var(--fg-muted)] mt-0.5">
            Default is Balanced Home-Style. Flip on any target after an annual
            checkup to automatically adjust sauces, oil, and pairings.
          </p>
        </div>

        <div className="space-y-2">
          {HEALTH_GOAL_OPTIONS.map((goal) => {
            const active = profile.healthGoals.includes(goal.id);
            return (
              <button
                key={goal.id}
                type="button"
                onClick={() => toggleHealthGoal(goal.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
                  active
                    ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                    : "bg-[var(--bg)] border-[var(--border)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{goal.label}</div>
                  <div className="text-xs text-[var(--fg-muted)] mt-0.5 leading-snug">
                    {goal.desc}
                  </div>
                </div>
                <div
                  className={`w-9 h-5 rounded-full shrink-0 mt-0.5 p-0.5 transition-colors ${
                    active ? "bg-[var(--primary)]" : "bg-[var(--border)]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-[var(--surface)] transition-transform ${
                      active ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-1 space-y-1.5">
          <label
            htmlFor="custom-doctor-note"
            className="text-xs font-semibold block"
          >
            Custom Note from Doctor / Annual Exam
          </label>
          <textarea
            id="custom-doctor-note"
            rows={2}
            value={profile.customHealthNote}
            onChange={(e) =>
              onUpdateProfile({
                ...profile,
                customHealthNote: e.target.value,
              })
            }
            placeholder="e.g., Boost iron & fiber, keep weeknight dinners lighter on refined carbs..."
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--primary)]"
          />
        </div>
      </section>

      {/* Pantry Staples */}
      <section className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Always-On-Hand Pantry Staples</h2>
          <p className="text-xs text-[var(--fg-muted)] mt-0.5">
            AI assumes you already keep these stocked so they won&apos;t clutter
            your missing-item list.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {profile.pantryStaples.map((staple) => (
            <span
              key={staple}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-subtle)] text-xs"
            >
              <span>{staple}</span>
              <button
                type="button"
                aria-label={`Remove ${staple}`}
                onClick={() => removePantryStaple(staple)}
                className="text-[var(--fg-muted)] hover:text-[var(--danger)]"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newStaple}
            onChange={(e) => setNewStaple(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addPantryStaple()}
            placeholder="Add pantry staple (e.g., Gochujang, Dashi)..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--primary)]"
          />
          <button
            type="button"
            onClick={addPantryStaple}
            className="px-3 py-2 rounded-xl bg-[var(--surface-subtle)] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      </section>
    </div>
  );
}
