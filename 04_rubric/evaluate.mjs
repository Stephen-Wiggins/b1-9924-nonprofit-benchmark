import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SOL_DIR = path.join(ROOT, "03_reference_solution");
const require = createRequire(path.join(SOL_DIR, "package.json"));
const { chromium } = require("playwright");

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function run() {
  const results = [];
  const record = (id, pass, detail) => {
    results.push({ id, status: pass ? "PASS" : "FAIL", detail });
  };

  let assetMismatch = 0;
  for (const name of ["programs.json", "donor_tiers.json"]) {
    const a = sha256(path.join(ROOT, "02_assets/data", name));
    const b = sha256(path.join(SOL_DIR, "src/data", name));
    if (a !== b) assetMismatch++;
  }
  for (const f of fs.readdirSync(path.join(ROOT, "02_assets/diagrams"))) {
    if (!f.endsWith(".svg")) continue;
    const a = sha256(path.join(ROOT, "02_assets/diagrams", f));
    const b = sha256(path.join(SOL_DIR, "public/diagrams", f));
    if (a !== b) assetMismatch++;
  }
  record("Q-10", assetMismatch === 0, `assetMismatch=${assetMismatch}`);

  let buildOk = false;
  try {
    execSync("npm run typecheck && npm run build", { cwd: SOL_DIR, stdio: "pipe" });
    buildOk = fs.existsSync(path.join(SOL_DIR, "dist/index.html"));
  } catch (err) {
    console.error("Q-09 build failed:", err?.message || err);
  }
  record("Q-09", buildOk, `tscAndViteBuildExit0=${buildOk}`);

  const previewProc = spawn("npm", ["run", "preview"], {
    cwd: SOL_DIR,
    stdio: "ignore",
    detached: true,
  });

  const baseUrl = "http://127.0.0.1:4182";
  let browser;
  try {
    await waitForServer(baseUrl);
    const launchOpts = fs.existsSync(MAC_CHROME)
      ? { executablePath: MAC_CHROME, headless: true }
      : { headless: true };
    browser = await chromium.launch(launchOpts);

    const ssDir = path.join(ROOT, "docs/screenshots");
    fs.mkdirSync(ssDir, { recursive: true });

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForSelector(".hero-panel");

    let desktopOverflow = 0;
    let brokenImgs = 0;
    for (const nav of ["/", "/programs", "/impact", "/volunteer"]) {
      await page.click(`button[data-nav="${nav}"]`);
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll("img"));
        return {
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
          broken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).length,
        };
      });
      if (m.sw > m.iw) desktopOverflow++;
      brokenImgs += m.broken;
    }
    record("V-10", desktopOverflow === 0, `desktopOverflowRoutes=${desktopOverflow}`);
    record("V-03", brokenImgs === 0, `brokenImgs=${brokenImgs}`);
    record("Q-02", brokenImgs === 0, `brokenImgs=${brokenImgs}`);

    await page.click('button[data-nav="/"]');
    const homeStats = await page.evaluate(() => {
      const hdr = getComputedStyle(document.querySelector("header.site-header")).backgroundColor;
      const activeNav = getComputedStyle(document.querySelector('button[data-nav="/"]')).backgroundColor;
      const brandW = document.querySelector(".brand-btn img")?.naturalWidth || 0;
      const archW = document.querySelector('img[src*="arch-watershed"]')?.naturalWidth || 0;
      const kpis = document.querySelectorAll("[data-kpi-card]").length;
      return { hdr, activeNav, brandW, archW, kpis };
    });
    record("V-01", homeStats.brandW > 0 && homeStats.hdr.includes("11"), `hdr=${homeStats.hdr}, brandW=${homeStats.brandW}`);
    record("V-02", homeStats.activeNav.includes("14, 138, 120"), `activeNav=${homeStats.activeNav}`);
    record("V-04", homeStats.kpis === 4, `kpis=${homeStats.kpis}`);
    record("V-05", homeStats.archW === 800, `archW=${homeStats.archW}`);
    await page.screenshot({ path: path.join(ssDir, "01_home_desktop.png"), fullPage: false });

    // Route & back (F-01, F-02)
    await page.click('[data-testid="hero-explore-btn"]');
    const prgUrl = page.url();
    await page.goBack();
    const backUrl = page.url();
    record("F-01", prgUrl.endsWith("/programs"), `url=${prgUrl}`);
    record("F-02", backUrl === `${baseUrl}/`, `backUrl=${backUrl}`);

    // Field sites filtering + URL sync + reload + 3-way modal close (F-03..F-08, V-06, Q-03, Q-04)
    await page.click('button[data-nav="/programs"]');
    const totalSites = await page.locator("[data-site-card]").count();
    await page.click('button[data-filter-region="Delta"]');
    const deltaCount = await page.locator("[data-site-card]").count();
    await page.selectOption('[data-testid="tier-select"]', "Scale");
    const deltaScaleCount = await page.locator("[data-site-card]").count();
    const syncUrl = page.url();
    await page.reload({ waitUntil: "networkidle" });
    const reloadCount = await page.locator("[data-site-card]").count();

    record("Q-03", totalSites === 8 && deltaCount === 3, `${totalSites}/${deltaCount}`);
    record("F-03", deltaCount === 3, `delta=${deltaCount}`);
    record("F-04", deltaScaleCount === 2, `deltaScale=${deltaScaleCount}`);
    record("Q-04", deltaCount === 3 && deltaScaleCount === 2, `${deltaCount}/${deltaScaleCount}`);
    record("F-05", syncUrl.includes("region=Delta") && syncUrl.includes("tier=Scale"), `url=${syncUrl}`);
    record("F-06", reloadCount === 2 && page.url().includes("region=Delta"), `reloaded=${reloadCount}`);

    await page.locator("[data-open-site]").first().click();
    const dialogVis = await page.locator('[role="dialog"][aria-modal="true"]').isVisible();
    await page.screenshot({ path: path.join(ssDir, "02_programs_modal.png"), fullPage: false });
    await page.keyboard.press("Escape");
    const escOk = (await page.locator('[role="dialog"]').count()) === 0;
    await page.locator("[data-open-site]").first().click();
    await page.click('[data-testid="close-site-btn"]');
    const btnOk = (await page.locator('[role="dialog"]').count()) === 0;
    await page.locator("[data-open-site]").first().click();
    await page.mouse.click(10, 10);
    const bgOk = (await page.locator('[role="dialog"]').count()) === 0;
    record("V-06", totalSites === 8 && dialogVis, `sites=${totalSites}`);
    record("F-07", dialogVis, `dialogVis=${dialogVis}`);
    record("F-08", escOk && btnOk && bgOk, `esc=${escOk}, btn=${btnOk}, bg=${bgOk}`);

    // Impact Calculator + 10yr SVG + JSON Download (Q-06, V-08, F-10, Q-07, F-11)
    await page.click('button[data-nav="/impact"]');
    const defPool = await page.getByTestId("impact-pool").textContent();
    const defSap = await page.getByTestId("impact-saplings").textContent();
    const defTons = await page.getByTestId("impact-tco2").textContent();
    record("Q-06", (defPool || "").includes("24,000") && (defSap || "").includes("898") && (defTons || "").includes("16.2"), `def=${defPool}/${defSap}/${defTons}`);

    const svgMeta = await page.evaluate(() => {
      const circles = document.querySelectorAll('[data-testid="carbon-svg"] circle').length;
      const line = document.querySelector('[data-testid="zero-baseline"]');
      const dash = line ? getComputedStyle(line).strokeDasharray : "";
      const pts = document.querySelector('[data-testid="carbon-svg"] polyline')?.getAttribute("points") || "";
      return { circles, hasDash: dash !== "" && dash !== "none", ptsCount: pts.split(" ").length };
    });
    record("V-08", svgMeta.circles === 10 && svgMeta.hasDash && svgMeta.ptsCount === 10, `circles=${svgMeta.circles}, dash=${svgMeta.hasDash}`);

    await page.fill("#grant-input", "5000");
    await page.selectOption("#match-select", "2");
    const updPool = await page.getByTestId("impact-pool").textContent();
    const updSap = await page.getByTestId("impact-saplings").textContent();
    const updTons = await page.getByTestId("impact-tco2").textContent();
    record("F-10", (updPool || "").includes("120,000") && (updSap || "").includes("4,488"), `upd=${updPool}/${updSap}`);
    record("Q-07", (updPool || "").includes("120,000") && (updSap || "").includes("4,488") && (updTons || "").includes("81.3"), `updated=${updPool}/${updSap}/${updTons}`);

    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-pledge-btn").click(),
    ]);
    const dlJson = JSON.parse(fs.readFileSync(await dl.path(), "utf-8"));
    const dlOk = dlJson.inputs?.monthlyGrantRmb === 5000 && dlJson.inputs?.matchMultiplier === 2 && dlJson.outputs?.saplingsFunded === 4488;
    await page.screenshot({ path: path.join(ssDir, "03_impact_lab.png"), fullPage: false });
    record("F-11", dlOk, `filename=${dl.suggestedFilename()}, saplings=${dlJson.outputs?.saplingsFunded}`);

    // Donor tiers + Volunteer form + Contrast + Print + Bilingual
    await page.click('button[data-nav="/volunteer"]');
    const stewardBorder = await page.locator('[data-tier-card="steward"]').evaluate((el) => getComputedStyle(el).borderWidth);
    record("V-07", stewardBorder.startsWith("2px"), `stewardBorder=${stewardBorder}`);

    const annSup = await page.locator('[data-tier-price="supporter"]').textContent();
    const annStew = await page.locator('[data-tier-price="steward"]').textContent();
    const annPat = await page.locator('[data-tier-price="patron"]').textContent();
    await page.click('button[data-billing-btn="monthly"]');
    const monSup = await page.locator('[data-tier-price="supporter"]').textContent();
    const monStew = await page.locator('[data-tier-price="steward"]').textContent();
    const monPat = await page.locator('[data-tier-price="patron"]').textContent();
    const tiersOk =
      (annSup || "").includes("160") &&
      (annStew || "").includes("800") &&
      (annPat || "").includes("4,000") &&
      (monSup || "").includes("200") &&
      (monStew || "").includes("1,000") &&
      (monPat || "").includes("5,000");
    record("F-09", tiersOk, `ann=${annSup}/${annStew}/${annPat}, mon=${monSup}/${monStew}/${monPat}`);
    record("Q-05", tiersOk, `ann=${annSup}/${annStew}/${annPat}, mon=${monSup}/${monStew}/${monPat}`);

    await page.emulateMedia({ media: "print" });
    const hdrPrintDisp = await page.locator("header.site-header").evaluate((el) => getComputedStyle(el).display);
    await page.emulateMedia({ media: "screen" });
    record("V-12", hdrPrintDisp === "none", `hdrPrintDisplay=${hdrPrintDisp}`);

    await page.fill("#vol-email", "bad-email");
    await page.fill("#vol-hours", "0");
    await page.click('[data-testid="submit-vol-btn"]');
    const errName = await page.getByTestId("err-name").isVisible();
    const errEmail = await page.getByTestId("err-email").isVisible();
    const errHours = await page.getByTestId("err-hours").isVisible();
    record("F-13", errName && errEmail && errHours, `name=${errName}, email=${errEmail}, hours=${errHours}`);

    const contrastStats = await page.evaluate(() => {
      const parseRgb = (str) => (str.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const s = [r, g, b].map((c) => {
          const v = c / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const ratio = (fg, bg) => {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
      };
      const bodyCs = getComputedStyle(document.body);
      const btnCs = getComputedStyle(document.querySelector('[data-testid="submit-vol-btn"]'));
      return { bodyRatio: ratio(bodyCs.color, bodyCs.backgroundColor), btnRatio: ratio(btnCs.color, btnCs.backgroundColor) };
    });
    record("V-09", contrastStats.bodyRatio >= 4.5 && contrastStats.btnRatio >= 4.5, `body=${contrastStats.bodyRatio}:1, btn=${contrastStats.btnRatio}:1`);

    await page.fill("#vol-name", "林溪（合成测试）");
    await page.fill("#vol-email", "field@synthetic-ngo.exam");
    await page.fill("#vol-hours", "24");
    await page.click('[data-testid="submit-vol-btn"]');
    const receiptTxt = await page.getByTestId("vol-receipt").textContent();

    await page.click('[data-testid="lang-toggle"]');
    const enLang = await page.evaluate(() => ({ attr: document.documentElement.lang, ls: localStorage.getItem("vc-lang") }));
    await page.reload({ waitUntil: "networkidle" });
    const afterReloadLang = await page.evaluate(() => document.documentElement.lang);
    record("F-12", enLang.attr === "en" && enLang.ls === "en" && afterReloadLang === "en", `lang=${enLang.attr}/${afterReloadLang}`);

    // Mobile 390x844 check
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    mobPage.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
    mobPage.on("pageerror", (err) => pageErrors.push(String(err)));
    let mobileOverflow = 0;
    for (const r of ["/", "/programs", "/impact", "/volunteer"]) {
      await mobPage.goto(`${baseUrl}${r}`, { waitUntil: "networkidle" });
      const m = await mobPage.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      if (m.sw > m.iw) mobileOverflow++;
    }
    await mobPage.goto(baseUrl, { waitUntil: "networkidle" });
    await mobPage.click('[data-testid="mobile-menu-btn"]');
    const drawerVis = await mobPage.getByTestId("mobile-drawer").isVisible();
    await mobPage.screenshot({ path: path.join(ssDir, "04_home_mobile_390.png"), fullPage: false });
    await mobPage.locator('[data-testid="mobile-drawer"] button').nth(1).click();
    const drawerClosedAfter = (await mobPage.locator('[data-testid="mobile-drawer"]').count()) === 0 && mobPage.url().includes("/programs");

    record("V-11", mobileOverflow === 0, `mobileOverflowRoutes=${mobileOverflow}`);
    record("Q-08", desktopOverflow === 0 && mobileOverflow === 0, `desk=${desktopOverflow}, mob=${mobileOverflow}`);
    record("F-14", Boolean(receiptTxt && receiptTxt.includes("VC-2026-")) && drawerVis && drawerClosedAfter, `receipt=${receiptTxt}, drawer=${drawerVis}/${drawerClosedAfter}`);
    record("Q-01", consoleErrors.length === 0 && pageErrors.length === 0, `consoleErr=${consoleErrors.length} (${consoleErrors.join("; ")}), pageErr=${pageErrors.length}`);

    await mobCtx.close();
    await ctx.close();
  } finally {
    if (browser) await browser.close();
    try {
      process.kill(-previewProc.pid);
    } catch {}
  }

  const passed = results.filter((r) => r.status === "PASS").length;
  const failed = results.length - passed;
  console.log(JSON.stringify({ benchmark: "B1-9924 Verdant Canopy Nonprofit", total: results.length, passed, failed, results }, null, 2));
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
