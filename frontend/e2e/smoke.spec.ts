import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const screensDir = path.resolve(e2eDir, '..', '..', 'docs', 'screens');

interface PresetCase {
  slug: 'food' | 'textile' | 'electroplating';
  chipLabel: string;
  expectedWinnerId: string;
  expectedWinnerLabel: string;
  expectsSensitivity: boolean;
}

const PRESET_CASES: readonly PresetCase[] = [
  {
    slug: 'food',
    chipLabel: 'Food-processing ETP sludge',
    expectedWinnerId: 'anaerobic_digestion',
    expectedWinnerLabel: 'Anaerobic digestion',
    expectsSensitivity: true,
  },
  {
    slug: 'textile',
    chipLabel: 'Textile dyeing ETP sludge',
    expectedWinnerId: 'cement_coprocessing',
    expectedWinnerLabel: 'Cement kiln co-processing',
    expectsSensitivity: true,
  },
  {
    slug: 'electroplating',
    chipLabel: 'Electroplating ETP sludge',
    expectedWinnerId: 'secured_landfill',
    expectedWinnerLabel: 'Secured landfill (after stabilisation)',
    expectsSensitivity: false,
  },
];

async function waitForLoaderDone(page: Page): Promise<void> {
  const loader = page.getByTestId('sheet-loader');
  if ((await loader.count()) > 0) {
    await loader.waitFor({ state: 'detached', timeout: 15_000 });
  }
}

async function waitFrames(page: Page, count = 4): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        let remaining = frames;
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) {
            resolve();
          } else {
            window.requestAnimationFrame(step);
          }
        };
        window.requestAnimationFrame(step);
      }),
    count,
  );
}

test.describe('EVS sludge sheet smoke', () => {
  test('asserts preset winners, toggles both modes, and saves screenshots', async ({ page }) => {
    fs.mkdirSync(screensDir, { recursive: true });

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let evaluateCalls = 0;
    page.on('request', (req) => {
      if (req.url().endsWith('/api/evaluate') && req.method() === 'POST') {
        evaluateCalls += 1;
      }
    });

    const initialEvalPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/evaluate') && res.request().method() === 'POST',
    );
    const initialSensPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/sensitivity') && res.request().method() === 'POST',
    );

    await page.goto('/');
    const initialEvalRes = await initialEvalPromise;
    expect(initialEvalRes.status()).toBe(200);
    const initialEvalJson = (await initialEvalRes.json()) as { winner: string };
    expect(initialEvalJson.winner).toBe(PRESET_CASES[0].expectedWinnerId);

    const initialSensRes = await initialSensPromise;
    expect(initialSensRes.status()).toBe(200);
    await waitForLoaderDone(page);

    const blueprintBtn = page.getByRole('button', { name: 'Blueprint', exact: true });
    const implementationBtn = page.getByRole('button', { name: 'Implementation', exact: true });
    const winnerLine = page.locator('.blueprint__winner-line');

    await expect(blueprintBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(winnerLine).toContainText(PRESET_CASES[0].expectedWinnerLabel);

    for (const preset of PRESET_CASES) {
      const chip = page.getByRole('button', { name: preset.chipLabel, exact: true });
      const alreadySelected = (await chip.getAttribute('aria-pressed')) === 'true';

      if (!alreadySelected) {
        const evalResponsePromise = page.waitForResponse(
          (res) => res.url().endsWith('/api/evaluate') && res.request().method() === 'POST',
        );
        const sensResponsePromise = preset.expectsSensitivity
          ? page.waitForResponse(
              (res) => res.url().endsWith('/api/sensitivity') && res.request().method() === 'POST',
            )
          : null;

        await chip.click();
        const evalResponse = await evalResponsePromise;
        expect(evalResponse.status()).toBe(200);
        const evalJson = (await evalResponse.json()) as { winner: string };
        expect(evalJson.winner).toBe(preset.expectedWinnerId);

        if (sensResponsePromise) {
          const sensResponse = await sensResponsePromise;
          expect(sensResponse.status()).toBe(200);
        }
      }

      if (preset.expectsSensitivity) {
        await expect(page.locator('.robust__verdict')).toBeVisible();
      } else {
        await expect(page.getByText(/No alternatives to compare/)).toBeVisible();
      }

      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.blueprint__results')).not.toHaveClass(/is-loading/);
      await expect(winnerLine).toContainText(`Rank 1: ${preset.expectedWinnerLabel}`);
      await waitFrames(page, 4);

      await page.screenshot({
        path: path.join(screensDir, `${preset.slug}-blueprint.png`),
        fullPage: true,
      });

      const callsBeforeSwitch = evaluateCalls;
      await implementationBtn.click();
      await expect(page).toHaveURL(/mode=implementation/);
      await expect(implementationBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.world__viewport canvas')).toBeVisible();
      await expect(page.locator('.mode-switch__notice')).toHaveCount(0);
      await expect(page.locator('.impl-stub__strip')).toContainText(preset.expectedWinnerLabel);
      await waitFrames(page, 8);
      expect(evaluateCalls).toBe(callsBeforeSwitch);

      await page.screenshot({
        path: path.join(screensDir, `${preset.slug}-implementation.png`),
        fullPage: false,
      });

      await blueprintBtn.click();
      await expect(page).toHaveURL(/mode=blueprint/);
      await expect(blueprintBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(winnerLine).toContainText(`Rank 1: ${preset.expectedWinnerLabel}`);
      expect(evaluateCalls).toBe(callsBeforeSwitch);
    }

    expect(pageErrors).toEqual([]);
  });
});
