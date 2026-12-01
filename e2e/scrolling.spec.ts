import { expect, test, type Locator, type Page } from '@playwright/test';

// Regression tests for "the Startup apps list cannot be scrolled" (fixed in 1.1.1).
// They scroll the way a user does (mouse wheel over the list) and then check
// the last entry is fully inside the window, not clipped by a parent.

/** The app's minimum window, its default window and a large monitor. */
const SIZES = [
  { width: 940, height: 600 },
  { width: 1320, height: 840 },
  { width: 1920, height: 1080 },
];

test.beforeEach(async ({ page }) => {
  // Keep the first-run Ctrl+Shift+Esc tip out of the way.
  await page.addInitScript(() => {
    localStorage.setItem('nexus-mock-settings', JSON.stringify({ replaceTipDismissed: true, animation: 'none' }));
  });
});

/** Wheels over `area` until `target` is fully visible or nothing moves any more. */
async function wheelUntilVisible(page: Page, area: Locator, target: Locator) {
  const box = await area.boundingBox();
  if (!box) throw new Error('scroll area is not rendered');
  await page.mouse.move(box.x + Math.min(box.width / 2, 200), box.y + Math.min(box.height / 2, 120));
  for (let i = 0; i < 60; i++) {
    const visible = await target.evaluate(
      (el) =>
        new Promise<boolean>((resolve) => {
          const io = new IntersectionObserver(([entry]) => {
            io.disconnect();
            resolve(entry.intersectionRatio >= 0.99);
          });
          io.observe(el);
        }),
    );
    if (visible) return;
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(30);
  }
}

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('Startup: the last of many entries can be scrolled into view', async ({ page }) => {
      await page.goto('/?startup=60#startup');
      const rows = page.locator('.list-row.startup-grid');
      await expect(rows).toHaveCount(60);
      const last = rows.last();
      await expect(last).toContainText('Demo App 060');

      await wheelUntilVisible(page, rows.first(), last);

      await expect(last).toBeVisible();
      await expect(last).toBeInViewport({ ratio: 0.99 });
      // Its toggle is not cut off on the right at the smallest window either.
      await expect(last.getByRole('switch')).toBeInViewport({ ratio: 0.99 });
      // The column headers stay put while the rows scroll.
      await expect(page.locator('.list-head.startup-grid')).toBeInViewport({ ratio: 0.99 });
    });

    test('Services: the last service can be scrolled into view', async ({ page }) => {
      await page.goto('/#services');
      const rows = page.locator('.list-row.services-grid');
      await expect(rows.first()).toBeVisible();
      const last = rows.last();
      await wheelUntilVisible(page, rows.first(), last);
      await expect(last).toBeInViewport({ ratio: 0.99 });
    });

    test('Users: the last user card can be scrolled into view', async ({ page }) => {
      await page.goto('/#users');
      const cards = page.locator('.user-card');
      await expect(cards.first()).toBeVisible();
      const last = cards.last();
      await wheelUntilVisible(page, page.locator('.page-head'), last);
      await expect(last).toBeInViewport({ ratio: 0.99 });
    });

    test('Settings: the last section can be scrolled into view', async ({ page }) => {
      await page.goto('/#settings');
      const sections = page.locator('.page-settings .card');
      await expect(sections.first()).toBeVisible();
      const last = sections.last();
      await wheelUntilVisible(page, page.locator('.page-head'), last);
      await expect(last).toBeInViewport({ ratio: 0.99 });
    });

    test('About: every card is reachable and none is squashed', async ({ page }) => {
      await page.goto('/#about');
      const cards = page.locator('.page-about .card');
      await expect(cards.first()).toBeVisible();
      const footer = page.locator('.about-footer');
      await wheelUntilVisible(page, page.locator('.page-about .page-head, .page-about .about-hero').first(), footer);
      await expect(footer).toBeInViewport({ ratio: 0.99 });
      // A card that clips its own content must not be shrunk below it.
      for (const card of await cards.all()) {
        const clipped = await card.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
        expect(clipped).toBe(false);
      }
    });

    for (const id of ['processes', 'details']) {
      test(`${id}: the virtualised table scrolls to its last row`, async ({ page }) => {
        await page.goto(`/#${id}`);
        const scroller = page.locator('.ptable-scroll');
        const rows = page.locator('.ptable .tbody [role="row"]');
        await expect(rows.first()).toBeVisible();
        const box = await scroller.boundingBox();
        if (!box) throw new Error('table is not rendered');
        await page.mouse.move(box.x + 200, box.y + 120);
        for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 800);
        await expect
          .poll(() => scroller.evaluate((el) => Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 1))
          .toBe(true);
        await expect(scroller).toBeInViewport({ ratio: 0.99 });
        // The table is wider than the window at small sizes (it scrolls sideways),
        // so check the last row vertically: fully inside the scroller and the window.
        await expect
          .poll(async () => {
            const row = await rows.last().boundingBox();
            const area = await scroller.boundingBox();
            const viewport = page.viewportSize();
            if (!row || !area || !viewport) return false;
            return row.y >= area.y && row.y + row.height <= area.y + area.height + 1 && row.y + row.height <= viewport.height;
          })
          .toBe(true);
      });
    }
  });
}
