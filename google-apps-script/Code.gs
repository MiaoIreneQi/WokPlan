/**
 * WokPlan Google Sheets + Gemini Backend (Google Apps Script)
 *
 * SETUP (3 minutes, $0 forever):
 * 1. Create a new Google Sheet in Google Drive (e.g., "WokPlan Kitchen Data")
 *    and share it as Editor with your partner.
 * 2. Open Extensions -> Apps Script, delete any default code, and paste this file.
 * 3. In Apps Script: Project Settings (gear icon) -> Script Properties -> Add:
 *      Property: GEMINI_API_KEY
 *      Value:    <your free key from https://aistudio.google.com/apikey>
 * 4. Click Deploy -> New deployment -> Select type: Web app
 *      - Execute as: Me
 *      - Who has access: Anyone
 *    Click Deploy, authorize when prompted, and copy the Web App URL.
 * 5. Paste that URL into WokPlan -> Profile -> Google Sheet Sync on your phone
 *    (then tap "Copy Partner Link" to sync your partner's phone in 1 tap!).
 */

var MODEL_CANDIDATES = [
  "gemini-4-hydrogen",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest"
];

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getSpreadsheet() {
  var sheetId = PropertiesService.getScriptProperties().getProperty("SHEET_ID");
  var ss = sheetId
    ? SpreadsheetApp.openById(sheetId)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error(
      "No Google Sheet linked. Open this script from Extensions -> Apps Script inside your sheet, or set SHEET_ID in Script Properties."
    );
  }
  return ss;
}

function doGet() {
  var sheetName = null;
  var sheetError = null;
  try {
    sheetName = getSpreadsheet().getName();
  } catch (err) {
    sheetError = err && err.message ? err.message : String(err);
  }
  return jsonResponse({
    ok: !sheetError,
    service: "WokPlan Google Sheet Backend",
    sheetName: sheetName,
    sheetError: sheetError,
    hasGeminiKey: Boolean(getGeminiKey()),
    models: getModelOrder()
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var req = JSON.parse(raw);
    var action = req.action || "";

    if (action === "load") {
      return jsonResponse({
        ok: true,
        state: loadStateFromSheet(),
        hasGeminiKey: Boolean(getGeminiKey())
      });
    }

    if (action === "save") {
      if (!req.state) {
        return jsonResponse({ ok: false, error: "Missing state payload." });
      }
      saveStateToSheet(req.state);
      return jsonResponse({ ok: true });
    }

    if (action === "parseReceipt") {
      var items = parseReceiptWithGemini(req.images || []);
      return jsonResponse({
        ok: true,
        source: items ? "gemini" : "no_key",
        items: items || []
      });
    }

    if (action === "generatePlan") {
      var result = generatePlanWithGemini(req.input || {});
      return jsonResponse({
        ok: true,
        source: result ? "gemini" : "no_key",
        result: result
      });
    }

    return jsonResponse({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function getGeminiKey() {
  return PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY") || "";
}

function getModelOrder() {
  var custom = PropertiesService.getScriptProperties().getProperty("GEMINI_MODEL");
  if (custom) {
    return [custom].concat(
      MODEL_CANDIDATES.filter(function (m) {
        return m !== custom;
      })
    );
  }
  return MODEL_CANDIDATES;
}

// ---------------------------------------------------------------------------
// Google Sheets Storage (5 Human-Readable Tabs)
// ---------------------------------------------------------------------------
function ensureSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sheet;
}

function loadStateFromSheet() {
  var ss = getSpreadsheet();
  var invSheet = ss.getSheetByName("Inventory");
  var planSheet = ss.getSheetByName("WeeklyPlan");
  var profSheet = ss.getSheetByName("Profile");

  // Fresh spreadsheet — let the app seed starter items on first save
  if (!invSheet && !planSheet && !profSheet) {
    return null;
  }

  var inventory = [];
  if (invSheet && invSheet.getLastRow() > 1) {
    var invRows = invSheet
      .getRange(2, 1, invSheet.getLastRow() - 1, 8)
      .getValues();
    invRows.forEach(function (r) {
      if (!r[1]) return;
      inventory.push({
        id: String(r[0]),
        name: String(r[1]),
        cnName: String(r[2] || ""),
        category: String(r[3] || "Produce"),
        zone: String(r[4] || "Fridge"),
        level: String(r[5] || "Full"),
        daysRemaining: Number(r[6] || 5),
        isPremade: Boolean(r[7])
      });
    });
  }

  var leftovers = [];
  var leftSheet = ss.getSheetByName("Leftovers");
  if (leftSheet && leftSheet.getLastRow() > 1) {
    var leftRows = leftSheet
      .getRange(2, 1, leftSheet.getLastRow() - 1, 4)
      .getValues();
    leftRows.forEach(function (r) {
      if (!r[1]) return;
      leftovers.push({
        id: String(r[0]),
        name: String(r[1]),
        fromDay: String(r[2] || "Mon"),
        servings: Number(r[3] || 1)
      });
    });
  }

  var plans = {};
  if (planSheet && planSheet.getLastRow() > 1) {
    var planRows = planSheet
      .getRange(2, 1, planSheet.getLastRow() - 1, 9)
      .getValues();
    planRows.forEach(function (r) {
      var dayKey = String(r[0] || "");
      if (!dayKey) return;
      plans[dayKey] = {
        dayKey: dayKey,
        lunchMode: String(r[1] || "off"),
        dinnerMode: String(r[2] || "home2"),
        lunchCooked: Boolean(r[5]),
        dinnerCooked: Boolean(r[6]),
        lunchRecipe: r[7] ? JSON.parse(String(r[7])) : null,
        dinnerRecipe: r[8] ? JSON.parse(String(r[8])) : null
      };
    });
  }

  var shoppingList = [];
  var shopSheet = ss.getSheetByName("ShoppingList");
  if (shopSheet && shopSheet.getLastRow() > 1) {
    var shopRows = shopSheet
      .getRange(2, 1, shopSheet.getLastRow() - 1, 5)
      .getValues();
    shopRows.forEach(function (r) {
      if (!r[1]) return;
      shoppingList.push({
        id: String(r[0]),
        name: String(r[1]),
        category: String(r[2] || "Produce"),
        reason: String(r[3] || ""),
        checked: Boolean(r[4])
      });
    });
  }

  var profile = null;
  if (profSheet && profSheet.getLastRow() > 1) {
    var rawProfile = profSheet.getRange(2, 2).getValue();
    if (rawProfile) {
      profile = JSON.parse(String(rawProfile));
    }
  }

  return {
    inventory: inventory,
    leftovers: leftovers,
    plans: Object.keys(plans).length > 0 ? plans : null,
    shoppingList: shoppingList,
    profile: profile
  };
}

function writeTableRows(sheet, headers, rows) {
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function saveStateToSheet(state) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();

    // 1. Inventory tab
    var invHeaders = [
      "ID",
      "Item",
      "Chinese",
      "Aisle",
      "Zone",
      "Level",
      "DaysLeft",
      "Premade"
    ];
    var invSheet = ensureSheet(ss, "Inventory", invHeaders);
    var invRows = (state.inventory || []).map(function (i) {
      return [
        i.id,
        i.name,
        i.cnName || "",
        i.category,
        i.zone,
        i.level,
        i.daysRemaining,
        Boolean(i.isPremade)
      ];
    });
    writeTableRows(invSheet, invHeaders, invRows);

    // 2. Leftovers tab
    var leftHeaders = ["ID", "Leftover", "FromDay", "Servings"];
    var leftSheet = ensureSheet(ss, "Leftovers", leftHeaders);
    var leftRows = (state.leftovers || []).map(function (l) {
      return [l.id, l.name, l.fromDay, l.servings];
    });
    writeTableRows(leftSheet, leftHeaders, leftRows);

    // 3. WeeklyPlan tab (human-readable titles + full recipe JSON columns)
    var planHeaders = [
      "Day",
      "LunchMode",
      "DinnerMode",
      "LunchDish",
      "DinnerDish",
      "LunchCooked",
      "DinnerCooked",
      "LunchJSON",
      "DinnerJSON"
    ];
    var planSheet = ensureSheet(ss, "WeeklyPlan", planHeaders);
    var days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var planRows = days.map(function (dayKey) {
      var p = (state.plans && state.plans[dayKey]) || {
        dayKey: dayKey,
        lunchMode: "off",
        dinnerMode: "home2",
        lunchRecipe: null,
        dinnerRecipe: null,
        lunchCooked: false,
        dinnerCooked: false
      };
      return [
        dayKey,
        p.lunchMode,
        p.dinnerMode,
        p.lunchRecipe ? p.lunchRecipe.title : "",
        p.dinnerRecipe ? p.dinnerRecipe.title : p.dinnerMode === "out" ? "Dining Out" : "",
        Boolean(p.lunchCooked),
        Boolean(p.dinnerCooked),
        p.lunchRecipe ? JSON.stringify(p.lunchRecipe) : "",
        p.dinnerRecipe ? JSON.stringify(p.dinnerRecipe) : ""
      ];
    });
    writeTableRows(planSheet, planHeaders, planRows);

    // 4. ShoppingList tab
    var shopHeaders = ["ID", "Item", "Aisle", "Reason", "Checked"];
    var shopSheet = ensureSheet(ss, "ShoppingList", shopHeaders);
    var shopRows = (state.shoppingList || []).map(function (s) {
      return [s.id, s.name, s.category, s.reason || "", Boolean(s.checked)];
    });
    writeTableRows(shopSheet, shopHeaders, shopRows);

    // 5. Profile tab
    var profHeaders = ["Key", "Value"];
    var profSheet = ensureSheet(ss, "Profile", profHeaders);
    writeTableRows(profSheet, profHeaders, [
      ["profile_json", JSON.stringify(state.profile || {})],
      ["updated_at", new Date().toISOString()]
    ]);
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Gemini REST API Caller with Automatic Model Fallback
// ---------------------------------------------------------------------------
function callGeminiJson(parts, responseSchema) {
  var apiKey = getGeminiKey();
  if (!apiKey) return null;

  var models = getModelOrder();
  var lastErr = "Gemini call failed.";

  for (var i = 0; i < models.length; i++) {
    var model = models[i];
    var url =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent?key=" +
      encodeURIComponent(apiKey);

    var payload = {
      contents: [{ role: "user", parts: parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: responseSchema
      }
    };

    var res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    var code = res.getResponseCode();
    var bodyText = res.getContentText();

    if (code >= 200 && code < 300) {
      var parsed = JSON.parse(bodyText);
      var text =
        parsed.candidates &&
        parsed.candidates[0] &&
        parsed.candidates[0].content &&
        parsed.candidates[0].content.parts &&
        parsed.candidates[0].content.parts[0] &&
        parsed.candidates[0].content.parts[0].text;
      if (text) {
        return JSON.parse(text);
      }
    }

    lastErr = "Model " + model + " returned HTTP " + code + ": " + bodyText.slice(0, 200);
  }

  throw new Error(lastErr);
}

function parseReceiptWithGemini(images) {
  if (!getGeminiKey()) return null;

  var prompt =
    "You are a grocery receipt parser specializing in Asian supermarkets (especially T&T Supermarket and 99 Ranch Market) plus general grocery stores.\n" +
    "Extract ONLY edible food ingredients and premade/semi-prepared foods from the receipt image(s).\n" +
    "- Ignore taxes, subtotals, bag fees, bottle deposits, discounts, loyalty lines, and non-food household items.\n" +
    "- Translate cryptic store abbreviations into clear English names (e.g., FRSH WHT SHRP -> White Shrimp, YU CHOY SUM -> Yu Choy, WUXI FRZ WONTON -> Wuxi Frozen Wontons).\n" +
    "- Include concise Chinese name in cnName when helpful, or empty string.\n" +
    "- Category must be one of: Produce, Meat & Seafood, Tofu & Chilled, Frozen & Premade, Pantry.\n" +
    "- Zone must be one of: Fridge, Freezer, Pantry.\n" +
    "- Estimate daysRemaining (leafy greens/fresh seafood: 2-3, fresh meat/tofu: 3-5, hardy veg: 7-14, frozen/pantry: 60-180).\n" +
    "- Set isPremade=true for supermarket ready-to-cook items great for <=15-min WFH lunches (wontons, dumplings, udon, scallion pancakes, kimchi, fish balls, roast duck).";

  var parts = [{ text: prompt }];
  (images || []).forEach(function (img) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType || "image/jpeg",
        data: img.base64
      }
    });
  });

  var schema = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            rawText: { type: "STRING" },
            name: { type: "STRING" },
            cnName: { type: "STRING" },
            category: {
              type: "STRING",
              enum: [
                "Produce",
                "Meat & Seafood",
                "Tofu & Chilled",
                "Frozen & Premade",
                "Pantry"
              ]
            },
            zone: { type: "STRING", enum: ["Fridge", "Freezer", "Pantry"] },
            daysRemaining: { type: "INTEGER" },
            isPremade: { type: "BOOLEAN" }
          },
          required: [
            "rawText",
            "name",
            "cnName",
            "category",
            "zone",
            "daysRemaining",
            "isPremade"
          ]
        }
      }
    },
    required: ["items"]
  };

  var data = callGeminiJson(parts, schema);
  if (!data) return null;
  return (data.items || []).map(function (it) {
    it.selected = true;
    return it;
  });
}

function generatePlanWithGemini(input) {
  if (!getGeminiKey()) return null;

  var profile = input.profile || {};
  var invList = (input.inventory || [])
    .filter(function (i) {
      return i.level !== "Out";
    })
    .map(function (i) {
      return (
        i.name +
        (i.cnName ? " (" + i.cnName + ")" : "") +
        " [" +
        i.level +
        ", " +
        i.zone +
        ", ~" +
        i.daysRemaining +
        "d" +
        (i.isPremade ? ", PREMADE" : "") +
        "]"
      );
    })
    .join("; ");

  var spiceRule = profile.allowOccasionalSpicy
    ? "Mostly mild/non-spicy, with 1-2 optional popular spicy dishes across the week (such as Mapo Tofu or Kimchi Tofu Stew) marked isSpicy=true."
    : "Strictly non-spicy / mild (isSpicy=false for every dish).";

  var basePrompt =
    "You are a practical home-cooking meal planner for a 2-person household who shops at T&T Supermarket and 99 Ranch Market.\n" +
    "- Preferred cuisines: " +
    (profile.cuisines || []).join(", ") +
    " (authentic Beijing/Northern, Wuxi/Jiangnan, Cantonese/HK, popular Chinese, Japanese, and Korean home cooking as selected).\n" +
    "- Spice rule: " +
    spiceRule +
    "\n" +
    "- Health goals: " +
    (profile.healthGoals || ["balanced"]).join(", ") +
    (profile.customHealthNote ? ". Personal/doctor note: " + profile.customHealthNote : "") +
    "\n" +
    "- Pantry staples on hand (do not mark missing): " +
    (profile.pantryStaples || []).join(", ") +
    "\n" +
    "- Current kitchen inventory: " +
    (invList || "Basic pantry") +
    "\n" +
    "- Priority items to use early (Mon-Tue): " +
    (input.priorityIngredientNames || []).join(", ") +
    "\n" +
    "- Saved leftovers ready for WFH lunch: " +
    (input.leftovers || [])
      .map(function (l) {
        return l.name + " (from " + l.fromDay + ")";
      })
      .join(", ") +
    "\n" +
    "- WFH Lunches (wfh1/wfh2): MUST be <= " +
    (profile.wfhLunchMaxMin || 15) +
    " minutes using leftovers, PREMADE supermarket items, or 1-pot bowls.\n" +
    "- Mon-Thu Dinners: MUST be < " +
    (profile.weekdayMaxMin || 60) +
    " minutes (balanced 2-dish or dish+soup combo with parallel cooking steps).\n" +
    "- Fri-Sun Dinners: up to " +
    (profile.weekendMaxMin || 90) +
    " minutes." +
    (input.planWeekendLeftover
      ? " On Saturday/Sunday, mention saving a portion for Monday WFH lunch."
      : "") +
    "\n- Include concise 3-5 parallel cooking timeline steps ('0:00', '0:08', etc.), a tailored 1-sentence healthNote, and minimal missingIngredients.";

  var recipeSchema = {
    type: "OBJECT",
    properties: {
      id: { type: "STRING" },
      title: { type: "STRING" },
      cnTitle: { type: "STRING" },
      cuisine: { type: "STRING" },
      mealType: { type: "STRING", enum: ["lunch", "dinner"] },
      timeMin: { type: "INTEGER" },
      tag: { type: "STRING" },
      isSpicy: { type: "BOOLEAN" },
      ingredients: { type: "ARRAY", items: { type: "STRING" } },
      missingIngredients: { type: "ARRAY", items: { type: "STRING" } },
      steps: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            time: { type: "STRING" },
            instruction: { type: "STRING" }
          },
          required: ["time", "instruction"]
        }
      },
      healthNote: { type: "STRING" }
    },
    required: [
      "id",
      "title",
      "cnTitle",
      "cuisine",
      "mealType",
      "timeMin",
      "tag",
      "isSpicy",
      "ingredients",
      "missingIngredients",
      "steps",
      "healthNote"
    ]
  };

  if (input.mode === "single") {
    var singlePrompt =
      basePrompt +
      "\n\nTask: Generate ONE fresh alternative " +
      input.targetSlot +
      " recipe for " +
      input.targetDay +
      "." +
      (input.avoidTitle ? ' Do NOT repeat "' + input.avoidTitle + '".' : "");
    var recipe = callGeminiJson([{ text: singlePrompt }], recipeSchema);
    return recipe ? { kind: "single", recipe: recipe } : null;
  }

  var schedLines = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    .map(function (d) {
      var s = (input.schedule && input.schedule[d]) || {
        lunchMode: "off",
        dinnerMode: "home2"
      };
      return d + ": lunch=" + s.lunchMode + ", dinner=" + s.dinnerMode;
    })
    .join("\n");

  var weekPrompt =
    basePrompt +
    "\n\nWeekly schedule to fill:\n" +
    schedLines +
    '\nReturn all 7 days. Set hasLunch=false when lunch="off", and hasDinner=false when dinner="out". Use perishable items on Mon-Tue and keep strong variety across cuisines.';

  var weekSchema = {
    type: "OBJECT",
    properties: {
      days: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            dayKey: {
              type: "STRING",
              enum: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            },
            hasLunch: { type: "BOOLEAN" },
            lunchRecipe: recipeSchema,
            hasDinner: { type: "BOOLEAN" },
            dinnerRecipe: recipeSchema
          },
          required: ["dayKey", "hasLunch", "hasDinner"]
        }
      }
    },
    required: ["days"]
  };

  var parsed = callGeminiJson([{ text: weekPrompt }], weekSchema);
  if (!parsed) return null;

  return {
    kind: "week",
    meals: (parsed.days || []).map(function (d) {
      return {
        dayKey: d.dayKey,
        lunchRecipe: d.hasLunch && d.lunchRecipe ? d.lunchRecipe : null,
        dinnerRecipe: d.hasDinner && d.dinnerRecipe ? d.dinnerRecipe : null
      };
    })
  };
}
