# WokPlan — Home Kitchen & Meal Planner

A **\$0/month**, zero-maintenance mobile web app (PWA) for a 2-person household shopping at **T&T Supermarket** and **99 Ranch Market**.

* **Frontend Hosting:** **GitHub Pages** (\$0 forever, public UI repo with zero personal data or keys).
* **Shared 2-Phone Storage & AI Backend:** **Your own private Google Sheet + Google Apps Script** (\$0 forever inside your Google Drive, shared directly between your phones—never pauses after 7 days!).
* **Receipt OCR & Recipe AI:** **Google AI Studio (Gemini Flash / Flash-Lite)** free tier with automatic model fallback.

---

## 5-Minute Setup for Pixel 10 & Pixel 11

### Step 1: Create Your Shared Google Sheet (~1 min)
1. Go to [sheets.new](https://sheets.new) and rename the spreadsheet **WokPlan Kitchen Data**.
2. Click **Share** and add your partner's Gmail (e.g., `miaoqiirene@gmail.com`) as **Editor**.

### Step 2: Get Your Free Gemini API Key (~1 min)
1. Open [Google AI Studio API Keys](https://aistudio.google.com/apikey) and sign in with Google.
2. Click **Create API key** → copy the key. (No credit card required.)

### Step 3: Connect the Script Inside Your Google Sheet (~2 min)
1. In your **WokPlan Kitchen Data** spreadsheet, click **Extensions → Apps Script**.
2. Delete any default code and paste the full contents of [`google-apps-script/Code.gs`](./google-apps-script/Code.gs). Click **Save**.
3. Click **Project Settings** (gear icon on the left) → scroll to **Script Properties** → click **Add script property**:
   * Property: `GEMINI_API_KEY`
   * Value: *(paste your key from Step 2)*
   * Click **Save script properties**.
4. Click **Deploy → New deployment** → click the gear next to *Select type* → choose **Web app**:
   * **Execute as:** `Me`
   * **Who has access:** `Anyone`
   * Click **Deploy** → authorize when prompted → **copy the Web App URL** (`https://script.google.com/macros/s/.../exec`).

### Step 4: Install on Pixel 10 & Pixel 11 (~1 min)
1. Open your GitHub Pages link (`https://miaoireneqi.github.io/WokPlan/`) in **Chrome** on your **Pixel 10** *(use your Personal Chrome profile if your Pixel has a managed Work Profile)*.
2. Tap **Profile** → paste your Web App URL under **Shared Google Sheet Sync** → tap **Connect**.
3. Tap Chrome's **`⋮` menu → Add to Home screen → Install** to put WokPlan on your home screen like a native app.
4. Back in WokPlan's **Profile** tab, tap **Send 1-Tap Link to Partner** and text it to your **Pixel 11**. Your partner taps the link once, installs to Home screen, and both Pixels now sync live with your shared Google Sheet!

---

## Local Development

```bash
npm install
npm run dev
```

To test the exact GitHub Pages static export locally:

```bash
NEXT_PUBLIC_BASE_PATH=/wokplan npm run build
```
