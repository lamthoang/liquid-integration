#!/usr/bin/env node
/**
 * UI Verification Script for Liquid Integration
 * Verifies the Configure -> Explore flow and captures screenshots at each step.
 */
import { chromium } from "playwright";
import { mkdirSync, existsSync } from "fs";
import { join } from "path";

const BASE_URL = "http://localhost:5173";
const SCREENSHOTS_DIR = join(process.cwd(), "verification-screenshots");

async function main() {
  const report = {
    configPanelRenders: false,
    transitionToExploration: false,
    hasStartExplorationButton: false,
    hasChatInput: false,
    consoleErrors: [],
    screenshots: [],
  };

  if (!existsSync(SCREENSHOTS_DIR)) {
    mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const consoleLogs = [];
  page.on("console", (msg) => {
    const text = msg.text();
    const type = msg.type();
    consoleLogs.push({ type, text });
    if (type === "error") {
      report.consoleErrors.push(text);
    }
  });

  try {
    // Step 1: Navigate to initial page
    await page.goto(BASE_URL, { waitUntil: "networkidle", timeout: 10000 });
    await page.waitForTimeout(1500);

    // Step 1 screenshot
    const step1Path = join(SCREENSHOTS_DIR, "01-initial-config-panel.png");
    await page.screenshot({ path: step1Path });
    report.screenshots.push(step1Path);

    // Verify Step 1: Config panel elements
    const hasConfigureHeading = await page.getByRole('heading', { name: 'Configure Your Integration' }).isVisible();
    const hasTargetSchema = await page.getByText('Target Schema', { exact: true }).first().isVisible();
    const hasTemplatesTab = await page.getByRole('tab', { name: 'Templates' }).isVisible();
    const hasCustomTab = await page.getByRole('tab', { name: 'Custom Schema' }).isVisible();
    const hasSourceData = await page.getByText('Source Data (Unity Catalog)', { exact: true }).isVisible();
    const hasCatalogSelect = await page.getByText('Select catalog...').or(page.locator('label:has-text("Catalog")')).first().isVisible();
    const hasSchemaSelect = await page.getByText('Select schema...').or(page.locator('label:has-text("Schema")')).first().isVisible();

    report.configPanelRenders =
      hasConfigureHeading &&
      hasTargetSchema &&
      (hasTemplatesTab || hasCustomTab) &&
      hasSourceData &&
      (hasCatalogSelect || await page.locator('label:has-text("Catalog")').isVisible()) &&
      (hasSchemaSelect || await page.locator('label:has-text("Schema")').isVisible());

    // Check for template cards
    const internalFinanceCard = page.locator('text=Internal Finance Reporting App').first();
    const salesforceCard = page.locator('text=Salesforce CRM').first();
    const sapCard = page.locator('text=SAP S/4HANA').first();
    const hasTemplateCards =
      (await internalFinanceCard.isVisible()) ||
      (await salesforceCard.isVisible()) ||
      (await sapCard.isVisible());

    if (!hasTemplateCards) {
      report.configPanelRenders = false;
    }

    // Step 2: Click Internal Finance Reporting App template
    await internalFinanceCard.click();
    await page.waitForTimeout(2000);

    const step2Path = join(SCREENSHOTS_DIR, "02-after-template-selected.png");
    await page.screenshot({ path: step2Path });
    report.screenshots.push(step2Path);

    // Step 3: Select catalog - first select trigger in Source Data section
    const catalogTriggers = page.locator('[data-slot="select-trigger"]');
    await catalogTriggers.first().click();
    await page.waitForTimeout(800);
    const catalogOption = page.getByText('lam_working_catalog_donotdelete', { exact: false }).first();
    if (await catalogOption.isVisible()) {
      await catalogOption.click();
    } else {
      const anyCatalog = page.locator('[data-slot="select-item"]').first();
      if (await anyCatalog.isVisible()) {
        await anyCatalog.click();
      }
    }
    await page.waitForTimeout(1500);

    const step3Path = join(SCREENSHOTS_DIR, "03-after-catalog-selected.png");
    await page.screenshot({ path: step3Path });
    report.screenshots.push(step3Path);

    // Step 4: Select schema - second select trigger
    const schemaTriggers = page.locator('[data-slot="select-trigger"]');
    const schemaCount = await schemaTriggers.count();
    if (schemaCount >= 2) {
      await schemaTriggers.nth(1).click();
    } else {
      await schemaTriggers.first().click();
    }
    await page.waitForTimeout(800);
    // Click the schema option - prefer "default", else first available
    const defaultSchemaItem = page.locator('[data-slot="select-item"]').getByText('default', { exact: true });
    const anySchemaItem = page.locator('[data-slot="select-item"]').first();
    if ((await defaultSchemaItem.count()) > 0) {
      await defaultSchemaItem.first().click();
    } else if (await anySchemaItem.isVisible()) {
      await anySchemaItem.click();
    }
    await page.waitForTimeout(2000);

    const step4Path = join(SCREENSHOTS_DIR, "04-after-schema-selected.png");
    await page.screenshot({ path: step4Path });
    report.screenshots.push(step4Path);

    // Wait for view transition
    try {
      await Promise.race([
        page.waitForSelector('text=Ready to Explore', { timeout: 5000 }),
        page.waitForSelector('button:has-text("Start Exploration")', { timeout: 5000 }),
      ]);
    } catch (_) {}

    // Step 5: Verify transition to Exploration view
    const hasReadyToExplore = await page.locator('text=Ready to Explore').isVisible();
    const startExplorationBtn = page.locator('button:has-text("Start Exploration")');
    report.hasStartExplorationButton = await startExplorationBtn.isVisible();
    report.transitionToExploration = hasReadyToExplore && report.hasStartExplorationButton;

    const chatInput = page.locator('textarea[placeholder*="chat"]').or(page.locator('input[placeholder*="message"]'));
    report.hasChatInput = await chatInput.isVisible();

    const step5Path = join(SCREENSHOTS_DIR, "05-exploration-view-ready.png");
    await page.screenshot({ path: step5Path });
    report.screenshots.push(step5Path);
  } catch (err) {
    console.error("Verification error:", err.message);
    try {
      await page.screenshot({ path: join(SCREENSHOTS_DIR, "error-state.png") });
    } catch (_) {}
  } finally {
    await browser.close();
  }

  // Output report
  console.log("\n=== UI Verification Report ===\n");
  console.log("1. Config panel renders correctly:", report.configPanelRenders ? "YES" : "NO");
  console.log("2. Transition to Exploration view after config:", report.transitionToExploration ? "YES" : "NO");
  console.log("3. Has 'Start Exploration' button (NOT chat input):", report.hasStartExplorationButton ? "YES" : "NO");
  console.log("4. Has chat input (should NOT):", report.hasChatInput ? "YES (unexpected)" : "NO (expected)");
  console.log("5. Console errors:", report.consoleErrors.length);
  if (report.consoleErrors.length > 0) {
    report.consoleErrors.forEach((e) => console.log("   -", e));
  }
  console.log("\nScreenshots saved to:", SCREENSHOTS_DIR);
  report.screenshots.forEach((p) => console.log("   -", p));

  process.exit(report.configPanelRenders && report.transitionToExploration && report.hasStartExplorationButton && !report.hasChatInput ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
