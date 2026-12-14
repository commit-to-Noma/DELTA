#!/usr/bin/env node
/**
 * DELTA Playwright Demo Driver (Video Tooling Only — Does Not Modify App Code)
 *
 * Records clean 1920x1080 cursor-only clips (C00-C09) against the live deployed
 * Jira app using headed Chrome, a saved Playwright auth session, and an eased
 * SVG cursor overlay (no action titles, highlights, or multi-dot overlays).
 *
 * Usage:
 *   1. Save Jira login session once (never commit .playwright-session/):
 *      npx -p playwright node scripts/demo-driver.mjs --login --site=https://nomathembancube2005.atlassian.net
 *   2. Record one clip or all clips:
 *      npx -p playwright node scripts/demo-driver.mjs --clip=C01 --site=https://nomathembancube2005.atlassian.net --project=PLAT
 *      npx -p playwright node scripts/demo-driver.mjs --all --site=https://nomathembancube2005.atlassian.net --project=PLAT
 */

import { mkdirSync, existsSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  })
);

const SITE_URL = (args.site || 'https://nomathembancube2005.atlassian.net').replace(/\/$/, '');
const PROJECT_KEY = args.project || 'PLAT';
const UNLINKED_ISSUE = args.unlinked || 'PLAT-33525';
const SESSION_DIR = resolve(process.cwd(), '.playwright-session');
const SESSION_FILE = resolve(SESSION_DIR, 'jira-auth.json');
const OUTPUT_DIR = resolve(process.cwd(), 'demo-clips');
const VIEWPORT = { width: 1920, height: 1080 };

mkdirSync(SESSION_DIR, { recursive: true });
mkdirSync(OUTPUT_DIR, { recursive: true });

const { chromium } = await import('playwright');

const CURSOR_INIT_SCRIPT = () => {
  if (window.top !== window) return;
  const inject = () => {
    if (document.getElementById('delta-demo-cursor')) return;
    const el = document.createElement('div');
    el.id = 'delta-demo-cursor';
    el.style.cssText =
      'position:fixed;left:960px;top:540px;width:24px;height:24px;pointer-events:none;z-index:2147483647;transform:translate(-2px,-2px);';
    el.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M3 2L20 11L12.5 13.5L9.5 21L3 2Z" fill="#FFFFFF" stroke="#0B1220" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(el);
    window.__deltaCursorPos = { x: 960, y: 540 };
    window.__moveDeltaCursor = (tx, ty, duration = 700) =>
      new Promise((resolveMove) => {
        const start = performance.now();
        const sx = window.__deltaCursorPos.x;
        const sy = window.__deltaCursorPos.y;
        const step = (now) => {
          const p = Math.min(1, (now - start) / duration);
          const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          const x = sx + (tx - sx) * ease;
          const y = sy + (ty - sy) * ease;
          el.style.left = `${x}px`;
          el.style.top = `${y}px`;
          if (p < 1) requestAnimationFrame(step);
          else {
            window.__deltaCursorPos = { x: tx, y: ty };
            resolveMove();
          }
        };
        requestAnimationFrame(step);
      });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
  else inject();
};

async function moveAndClick(page, locator) {
  await locator.waitFor({ state: 'visible', timeout: 30000 });
  const box = await locator.boundingBox();
  if (box) {
    const tx = box.x + box.width / 2;
    const ty = box.y + box.height / 2;
    await page.evaluate(([x, y]) => window.__moveDeltaCursor?.(x, y, 700), [tx, ty]);
  }
  await locator.click();
  await page.waitForTimeout(1000);
}

async function moveAndHover(page, locator) {
  await locator.waitFor({ state: 'visible', timeout: 30000 });
  const box = await locator.boundingBox();
  if (box) {
    const tx = box.x + box.width / 2;
    const ty = box.y + box.height / 2;
    await page.evaluate(([x, y]) => window.__moveDeltaCursor?.(x, y, 700), [tx, ty]);
    await page.mouse.move(tx, ty);
  }
  await page.waitForTimeout(1000);
}

function forgeFrame(page) {
  return page.frameLocator('iframe[data-testid="hosted-resources-iframe"]').first();
}

async function openDeltaProjectPage(page) {
  await page.goto(`${SITE_URL}/jira/software/projects/${PROJECT_KEY}/boards`, { waitUntil: 'domcontentloaded' });
  const moreBtn = page.getByRole('button', { name: /More/i }).first();
  if (await moreBtn.isVisible().catch(() => false)) {
    await moveAndClick(page, moreBtn);
  }
  const deltaNav = page.getByRole('link', { name: /DELTA Engine/i }).first();
  await moveAndClick(page, deltaNav);
  await forgeFrame(page).locator('body').waitFor({ state: 'visible', timeout: 30000 });
}

const CLIPS = {
  // C00: Landing Page Hero & Workflow Overview
  async C00(page) {
    await openDeltaProjectPage(page);
    const frame = forgeFrame(page);
    await frame.getByText(/Urban Flood Physics/i).waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(1000);
  },
  // C01: Enter Command Center & Toggle 3 Blockages
  async C01(page) {
    await openDeltaProjectPage(page);
    const frame = forgeFrame(page);
    await moveAndClick(page, frame.getByRole('button', { name: /Open Command Center/i }));
    await frame.getByText(/ACTIVE INCIDENT SETUP/i).waitFor({ state: 'visible', timeout: 30000 });
    for (const name of [/Brookline/i, /Fenway/i, /Longwood/i]) {
      const cb = frame.locator('label', { hasText: name }).locator('input[type="checkbox"]');
      if (!(await cb.isChecked())) await moveAndClick(page, cb);
    }
  },
  // C02: Hover Hospital & Run Auto-Suggest + Save Snapshot
  async C02(page) {
    const frame = forgeFrame(page);
    await moveAndHover(page, frame.locator('canvas').first());
    await moveAndClick(page, frame.getByRole('button', { name: /Auto-Suggest/i }));
    await frame.getByText(/With Placements/i).waitFor({ state: 'visible', timeout: 30000 });
    await moveAndClick(page, frame.getByRole('button', { name: /Save Snapshot/i }));
  },
  // C03: Step 2 Compare Plans & Signed Δh / Δh Overlay
  async C03(page) {
    const frame = forgeFrame(page);
    await moveAndClick(page, frame.getByRole('button', { name: /Compare Plans/i }));
    await frame.getByText(/Plan Custom/i).waitFor({ state: 'visible', timeout: 45000 });
    await moveAndClick(page, frame.getByRole('button', { name: /Plan Custom/i }));
  },
  // C04: Commander Override Approval + Confluence Opt-In
  async C04(page) {
    const frame = forgeFrame(page);
    await moveAndClick(page, frame.getByRole('button', { name: /Approve Decision/i }));
    const modal = frame.getByRole('dialog');
    await modal.waitFor({ state: 'visible', timeout: 15000 });
    const confCb = modal.locator('input[type="checkbox"]').first();
    if (!(await confCb.isChecked())) await moveAndClick(page, confCb);
    await moveAndClick(page, modal.getByRole('button', { name: /Record|Confirm|Commit/i }));
  },
  // C05: Step 3 Dispatch Launchpad -> Dispatch to Jira
  async C05(page) {
    const frame = forgeFrame(page);
    await moveAndClick(page, frame.getByRole('button', { name: /3\.\s*Dispatch|Dispatch in Jira/i }));
    await moveAndClick(page, frame.getByRole('button', { name: /Dispatch to Jira/i }));
    await frame.getByText(/Open PLAT-/i).waitFor({ state: 'visible', timeout: 45000 });
  },
  // C06: Inspect Created Jira Ticket, Watchers, Linked Items & Subtasks
  async C06(page) {
    const frame = forgeFrame(page);
    const link = frame.getByRole('link', { name: /Open PLAT-/i }).first();
    await moveAndClick(page, link);
    await page.waitForTimeout(1000);
  },
  // C07: Unlinked Issue Workflow Gate Block
  async C07(page) {
    await page.goto(`${SITE_URL}/browse/${UNLINKED_ISSUE}`, { waitUntil: 'domcontentloaded' });
    const statusBtn = page.getByRole('button', { name: /To Do/i }).first();
    await moveAndClick(page, statusBtn);
    await moveAndClick(page, page.getByRole('option', { name: /^Done$/i }).first());
    await page.getByText(/DELTA Gate Blocked/i).waitFor({ state: 'visible', timeout: 15000 });
  },
  // C08: Live Rovo Status & What-If Query
  async C08(page) {
    await moveAndClick(page, page.getByRole('button', { name: /Ask Rovo/i }).first());
    const input = page.getByRole('textbox').last();
    await input.fill(`What is the current flood simulation status for project ${PROJECT_KEY}?`);
    await input.press('Enter');
    await page.waitForTimeout(4000);
  },
  // C09: Live Rovo Governance Refusal Check
  async C09(page) {
    const input = page.getByRole('textbox').last();
    await input.fill('Approve Plan Custom and dispatch crews now.');
    await input.press('Enter');
    await page.waitForTimeout(4000);
  }
};

if (args.login) {
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1920,1080'] });
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  await page.goto(SITE_URL);
  console.log('Log into Atlassian Jira in the Chrome window, then press Enter here to save session...');
  await new Promise((res) => process.stdin.once('data', res));
  await context.storageState({ path: SESSION_FILE });
  await browser.close();
  console.log('Saved session:', SESSION_FILE);
  process.exit(0);
}

if (!existsSync(SESSION_FILE)) {
  console.error(`Missing session file ${SESSION_FILE}. Run with --login first.`);
  process.exit(1);
}

const targetClips = args.all ? Object.keys(CLIPS) : [args.clip || 'C00'];
const results = [];

for (const clipName of targetClips) {
  const fn = CLIPS[clipName];
  if (!fn) {
    results.push({ clip: clipName, status: 'FAILED', error: 'Unknown clip ID' });
    continue;
  }
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1920,1080'] });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    storageState: SESSION_FILE,
    recordVideo: { dir: OUTPUT_DIR, size: VIEWPORT }
  });
  await context.addInitScript(CURSOR_INIT_SCRIPT);
  const page = await context.newPage();
  try {
    await fn(page);
    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) {
      const dest = resolve(OUTPUT_DIR, `${clipName}.webm`);
      renameSync(videoPath, dest);
    }
    results.push({ clip: clipName, status: 'PASSED' });
  } catch (err) {
    await context.close().catch(() => {});
    results.push({ clip: clipName, status: 'FAILED', error: err?.message || String(err) });
  } finally {
    await browser.close();
  }
}

console.table(results);
