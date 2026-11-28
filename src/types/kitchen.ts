export type AisleCategory =
  | "Produce"
  | "Meat & Seafood"
  | "Tofu & Chilled"
  | "Frozen & Premade"
  | "Pantry";

export type StorageZone = "Fridge" | "Freezer" | "Pantry";

export type StockLevel = "Full" | "Half" | "Low" | "Out";

export type DayKey = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

export type LunchMode = "off" | "wfh1" | "wfh2";

export type DinnerMode = "home2" | "home1" | "out";

export type CuisineId =
  | "beijing"
  | "wuxi"
  | "cantonese"
  | "sichuan"
  | "japanese"
  | "korean";

export type HealthGoalId =
  | "balanced"
  | "lowSodium"
  | "lowSugar"
  | "lowCholesterol"
  | "lowPurine"
  | "highProtein";

export interface InventoryItem {
  id: string;
  name: string;
  cnName: string;
  category: AisleCategory;
  zone: StorageZone;
  level: StockLevel;
  daysRemaining: number;
  isPremade: boolean;
}

export interface ParsedReceiptItem {
  rawText: string;
  name: string;
  cnName: string;
  category: AisleCategory;
  zone: StorageZone;
  daysRemaining: number;
  isPremade: boolean;
  selected: boolean;
}

export interface LeftoverItem {
  id: string;
  name: string;
  fromDay: DayKey;
  servings: number;
}

export interface CookingStep {
  time: string;
  instruction: string;
}

export interface Recipe {
  id: string;
  title: string;
  cnTitle: string;
  cuisine: string;
  mealType: "lunch" | "dinner";
  timeMin: number;
  tag: string;
  isSpicy: boolean;
  ingredients: string[];
  missingIngredients: string[];
  steps: CookingStep[];
  healthNote: string;
}

export interface DayPlan {
  dayKey: DayKey;
  lunchMode: LunchMode;
  dinnerMode: DinnerMode;
  lunchRecipe: Recipe | null;
  dinnerRecipe: Recipe | null;
  lunchCooked: boolean;
  dinnerCooked: boolean;
}

export interface ShoppingItem {
  id: string;
  name: string;
  category: AisleCategory;
  reason: string;
  checked: boolean;
}

export interface HouseholdProfile {
  householdSize: number;
  cuisines: CuisineId[];
  allowOccasionalSpicy: boolean;
  weekdayMaxMin: number;
  weekendMaxMin: number;
  wfhLunchMaxMin: number;
  healthGoals: HealthGoalId[];
  customHealthNote: string;
  pantryStaples: string[];
}

export interface HouseholdState {
  inventory: InventoryItem[];
  leftovers: LeftoverItem[];
  plans: Record<DayKey, DayPlan>;
  shoppingList: ShoppingItem[];
  profile: HouseholdProfile;
}
