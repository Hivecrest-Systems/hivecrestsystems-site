import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PAGES } from './pages';
import { BOOKING_URL } from '../src/data/booking';
import { GOV_CODES, NIGP_CODES } from '../src/data/government';
import { SERVICE_GROUPS, SERVICES } from '../src/data/services';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// Tests tagged @smoke also run in the quick `npm run test:smoke` check.
const SMOKE = { tag: '@smoke' };

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

for (const p of PAGES) {
  test.describe(`${p.slug} page`, () => {
    test('loads without errors', SMOKE, async ({ page }) => {
      const errors = collectErrors(page);
      const response = await page.goto(p.path, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);
      expect(errors).toEqual([]);
    });

    test('has a language, title, description, canonical URL and one h1', SMOKE, async ({ page }) => {
      await page.goto(p.path);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page).toHaveTitle(p.title);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new URL(p.path, 'https://hivecrestsystems.com').href,
      );
      await expect(page.locator('h1')).toHaveCount(1);
    });

    test('meets WCAG 2.1 AA (axe)', SMOKE, async ({ page }) => {
      // A full axe scan is slow in Firefox when many browsers run at once.
      test.slow();
      await page.goto(p.path, { waitUntil: 'networkidle' });
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      const summary = violations.map(
        (v) => `${v.id} [${v.impact}]: ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      );
      expect(summary).toEqual([]);
    });

    test('follows accessibility best practices (axe)', async ({ page }) => {
      test.slow();
      await page.goto(p.path, { waitUntil: 'networkidle' });
      const { violations } = await new AxeBuilder({ page }).withTags(['best-practice']).analyze();
      const summary = violations.map(
        (v) => `${v.id} [${v.impact}]: ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      );
      expect(summary).toEqual([]);
    });

    test('every link goes somewhere real', SMOKE, async ({ page, request }) => {
      await page.goto(p.path);
      const here = new URL(page.url());
      const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') ?? ''));
      const problems: string[] = [];

      for (const href of new Set(hrefs)) {
        if (href.startsWith('mailto:')) {
          // An address, optionally with an encoded subject line (no spaces).
          if (!/^mailto:[^@\s?]+@[^@\s?]+\.[a-z]{2,}(\?subject=[^\s&]+)?$/i.test(href)) problems.push(`bad mailto: ${href}`);
          continue;
        }
        const url = new URL(href, here);
        // Links to other sites are checked once, in "links to other sites still exist".
        if (url.origin !== here.origin) continue;
        let html: string | null = null;
        if (url.pathname !== here.pathname) {
          const res = await request.get(url.pathname);
          if (res.status() !== 200) {
            problems.push(`${href} -> HTTP ${res.status()}`);
            continue;
          }
          html = await res.text();
        }
        // "#top" always scrolls to the top of the page, even without a matching id.
        const id = decodeURIComponent(url.hash.slice(1));
        if (!id || id === 'top') continue;
        const found = html
          ? html.includes(`id="${id}"`)
          : (await page.locator(`[id="${id}"]`).count()) > 0;
        if (!found) problems.push(`${href} -> no element with id "${id}"`);
      }
      expect(problems).toEqual([]);
    });

    test('fits the screen without sideways scrolling', async ({ page }) => {
      await page.goto(p.path, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    for (const width of [360, 320]) {
      test(`fits a ${width}px-wide phone without sideways scrolling`, SMOKE, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(p.path, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `page is ${overflow}px wider than a ${width}px screen`).toBeLessThanOrEqual(0);
      });
    }
  });
}

// Stands in for Cloudflare Turnstile and the /api/portfolio Worker (worker/portfolio.ts,
// which has its own tests), so the form tests run offline and never send email.
async function fakeFormBackend(page: Page, reply: { status: number; delayMs?: number } = { status: 200 }) {
  const sent: Record<string, unknown>[] = [];
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `(() => {
        let issue;
        window.turnstile = {
          render(container, options) {
            issue = () => setTimeout(() => options.callback('test-token'), 20);
            issue();
            return 'widget-1';
          },
          reset() { issue(); },
        };
        window.onHivecrestTurnstile();
      })();`,
    }),
  );
  await page.route('**/api/portfolio', async (route) => {
    sent.push(route.request().postDataJSON());
    if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    await route.fulfill({ status: reply.status, json: { ok: reply.status === 200 } });
  });
  return sent;
}

async function fillPortfolioForm(page: Page) {
  await page.getByLabel('Name').fill('Test Person');
  await page.getByLabel('Work email').fill('test@example.com');
  await page.getByLabel('What are you planning?').selectOption('AI or workflow automation');
  await page.getByLabel('Anything else we should know? (optional)').fill('A short note.');
}

test.describe('home page behaviour', () => {
  test('portfolio form sends the request, then thanks the visitor and can be reset', SMOKE, async ({ page }) => {
    // Long enough that the "Sending…" state is still showing once the click has finished,
    // which can take most of a second while the page scrolls the button into view.
    const sent = await fakeFormBackend(page, { status: 200, delayMs: 1500 });
    await page.goto('/');
    const form = page.locator('#portfolio-form');
    const thanks = page.locator('#pf-thanks');
    const submit = page.getByRole('button', { name: 'Send me examples' });

    await fillPortfolioForm(page);
    await submit.click();
    await expect(page.getByRole('button', { name: 'Sending…' })).toBeDisabled();

    await expect(form).toBeHidden();
    await expect(thanks).toBeVisible();
    await expect(thanks).toBeFocused();
    expect(sent).toEqual([
      {
        name: 'Test Person',
        email: 'test@example.com',
        type: 'AI or workflow automation',
        note: 'A short note.',
        website: '',
        token: 'test-token',
      },
    ]);

    await page.getByRole('button', { name: 'Send another request' }).click();
    await expect(form).toBeVisible();
    await expect(thanks).toBeHidden();
    await expect(page.getByLabel('Name')).toHaveValue('');
  });

  test('portfolio form shows an error and keeps the details when sending fails', SMOKE, async ({ page }) => {
    const sent = await fakeFormBackend(page, { status: 502 });
    await page.goto('/');
    await fillPortfolioForm(page);
    await page.getByRole('button', { name: 'Send me examples' }).click();

    const error = page.getByRole('alert');
    await expect(error).toBeVisible();
    await expect(error).toContainText("didn't send");
    await expect(error.getByRole('link', { name: 'hello@hivecrestsystems.com' })).toHaveAttribute(
      'href',
      'mailto:hello@hivecrestsystems.com',
    );
    await expect(page.locator('#pf-thanks')).toBeHidden();
    await expect(page.getByLabel('Name')).toHaveValue('Test Person');
    await expect(page.getByRole('button', { name: 'Send me examples' })).toBeEnabled();
    expect(sent).toHaveLength(1);

    // Trying again works and gets a fresh Turnstile token.
    await page.unroute('**/api/portfolio');
    const retry: Record<string, unknown>[] = [];
    await page.route('**/api/portfolio', async (route) => {
      retry.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true } });
    });
    await page.getByRole('button', { name: 'Send me examples' }).click();
    await expect(page.locator('#pf-thanks')).toBeVisible();
    await expect(error).toBeHidden();
    expect(retry[0]?.token).toBe('test-token');
  });

  test('portfolio form will not send without a name and email', SMOKE, async ({ page }) => {
    const sent = await fakeFormBackend(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Send me examples' }).click();
    await expect(page.locator('#pf-thanks')).toBeHidden();
    await expect(page.locator('#portfolio-form')).toBeVisible();
    expect(sent).toEqual([]);
  });

  test('portfolio form spam trap is hidden from people and screen readers', async ({ page }) => {
    await page.goto('/');
    const trap = page.locator('#pf-website');
    await expect(trap).toHaveAttribute('tabindex', '-1');
    await expect(page.getByRole('textbox', { name: 'Website' })).toHaveCount(0);
    // The field sits inside a 1px wrapper that clips it out of sight.
    const box = await page.locator('.form__trap').boundingBox();
    expect(box && box.width * box.height).toBeLessThanOrEqual(1);
  });

  test('hero typing line animates', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const typed = page.locator('#typed');
    await expect(typed).toHaveText('websites that sell.');
    // The first phrase holds for about 2 seconds, then starts deleting.
    await expect(typed).not.toHaveText('websites that sell.', { timeout: 10_000 });
  });

  test('hero typing line stays still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForTimeout(3500);
    await expect(page.locator('#typed')).toHaveText('websites that sell.');
  });
});

test.describe('home page header', () => {
  test('on phones, the Menu button shows and hides the main links', SMOKE, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const toggle = page.locator('#menu-toggle');
    const services = page.locator('#main-nav a[href="/services"]');

    await expect(toggle).toHaveAccessibleName('Menu');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(services).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Close');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(services).toBeVisible();
    await expect(page.locator(`#main-nav a[href="${BOOKING_URL}"]`)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
    await expect(services).toBeHidden();

    await toggle.click();
    await page.locator('#main-nav a[href="/#work"]').click();
    await expect(page).toHaveURL(/#work$/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('the hero fills the first screen, so the next section only shows on scrolling', SMOKE, async ({ page }) => {
    // Phone, large phone, iPad Pro 11" both ways, laptop, desktop and a large monitor.
    for (const [width, height] of [[390, 844], [430, 932], [834, 1194], [1194, 834], [1280, 800], [1440, 900], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const [heroBottom, servicesTop] = await page.evaluate(() => [
        document.querySelector('.hero')!.getBoundingClientRect().bottom,
        document.getElementById('services')!.getBoundingClientRect().top,
      ]);
      expect(servicesTop, `Services shows on the first screen at ${width}x${height}`).toBeGreaterThanOrEqual(height - 1);
      // Where the content fits, the hero ends exactly at the bottom of the screen.
      expect(heroBottom, `hero height at ${width}x${height}`).toBeGreaterThanOrEqual(height - 1);
    }
  });

  test('the header stays at the top while scrolling, and section links land below it', SMOKE, async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const header = page.locator('.site-header');
      await page.evaluate(() => window.scrollTo(0, document.getElementById('government')!.offsetTop));
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      await expect(page.locator('#menu-toggle, #main-nav a[href="/services"]').locator('visible=true')).toHaveCount(1);

      await page.evaluate(() => window.scrollTo(0, 0));
      if (width < 820) await page.locator('#menu-toggle').click();
      await page.locator('#main-nav a[href="/#work"]').click();
      await expect(page).toHaveURL(/#work$/);
      const headerBottom = (await header.boundingBox())!.height;
      await expect
        .poll(async () => (await page.locator('#work .eyebrow').first().boundingBox())!.y)
        .toBeGreaterThanOrEqual(headerBottom);
    }
  });

  test('on wide screens, the links show without a Menu button', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('#menu-toggle')).toBeHidden();
    await expect(page.locator('#main-nav a[href="/services"]')).toBeVisible();
    await expect(page.locator(`#main-nav a[href="${BOOKING_URL}"]`)).toBeVisible();
  });

  const scrollToServices = () =>
    window.scrollTo(0, document.getElementById('services')!.getBoundingClientRect().top + window.scrollY);

  test('on phones, a floating Book a call shows between the hero and the footer', SMOKE, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const cta = page.locator('#float-cta');
    await expect(cta).toBeHidden();
    await page.evaluate(scrollToServices);
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', BOOKING_URL);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(cta).toBeHidden();
  });

  test('on wide screens, there is no floating Book a call', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.evaluate(scrollToServices);
    await page.waitForTimeout(300);
    await expect(page.locator('#float-cta')).toBeHidden();
  });
});

test.describe('inner pages', () => {
  for (const [path, contactId, subject] of [
    ['/privacy', 'p-contact', 'Hivecrest Systems Privacy Inquiry'],
    ['/accessibility', 'a-contact', 'Hivecrest Systems Accessibility Inquiry'],
  ]) {
    test(`${path}: the header stays at the top, with only the logo and a way home`, SMOKE, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      const header = page.locator('.site-header');
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      await expect(header.getByRole('link')).toHaveCount(2);
      // The button reads "Home" on phones.
      await expect(header.getByRole('link', { name: /^(Back to homepage|Home)$/ })).toBeVisible();
      // Contact is by email only: no mailing address.
      const contact = page.locator(`#${contactId}`);
      const email = contact.getByRole('link', { name: 'hello@hivecrestsystems.com' });
      await expect(email).toBeVisible();
      // The email opens with a subject line that says what it's about.
      const href = new URL((await email.getAttribute('href'))!);
      expect(href.pathname).toBe('hello@hivecrestsystems.com');
      expect(href.searchParams.get('subject')).toBe(subject);
      await expect(contact).not.toContainText(/mailing|\[ADDRESS/i);
    });
  }

  for (const [path, count] of [['/privacy', 11], ['/accessibility', 5]] as const) {
    test(`${path}: the contents list links to every section`, SMOKE, async ({ page }) => {
      // Many steps, which run slowly in the mobile Safari setup when many browsers run at once.
      test.slow();
      for (const [width, height] of [[390, 844], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        await page.goto(path);
        const links = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
        const sections = await page.locator('.legal__section').evaluateAll((els) =>
          els.map((el) => ({ href: `#${el.id}`, title: el.querySelector('h2')!.textContent!.replace(/^\d+\.\s*/, '') })),
        );
        expect(sections).toHaveLength(count);
        const targets = await links.evaluateAll((els) => els.map((el) => ({ href: el.getAttribute('href'), title: el.textContent })));
        expect(targets).toEqual(sections);

        for (const { href } of sections) {
          await page.locator(`.toc a[href="${href}"]`).click();
          await expect(page).toHaveURL(new RegExp(`${href}$`));
          const heading = page.locator(`${href} h2`);
          await expect(heading, `${href} at ${width}px`).toBeInViewport({ ratio: 1 });
          const headerBottom = (await page.locator('.site-header').boundingBox())!.height;
          expect((await heading.boundingBox())!.y, `${href} is below the header at ${width}px`).toBeGreaterThanOrEqual(headerBottom + 24);
        }
      }
    });

    test(`${path}: the contents list stays beside the text on wide windows only`, SMOKE, async ({ page }) => {
      // Many steps, which run slowly in the mobile Safari setup when many browsers run at once.
      test.slow();
      const toc = page.locator('.toc');
      const scrollTo = (top: number) => page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);

      // The last two are short windows, where a long list has to scroll on its own.
      for (const [width, height] of [[920, 800], [1024, 768], [1440, 900], [1280, 560], [1280, 420]]) {
        await page.setViewportSize({ width, height });
        await page.goto(path);
        // It sticks 32px below the header, less the 4px of room for focus outlines, from when
        // it gets there until it reaches the end of the text (or the page can't scroll further).
        const stuck = await page.evaluate(() => {
          const list = document.querySelector('.toc')!;
          const box = list.getBoundingClientRect();
          const area = list.parentElement!;
          const areaBottom = area.getBoundingClientRect().bottom - parseFloat(getComputedStyle(area).paddingBottom);
          const offset = document.querySelector<HTMLElement>('.site-header')!.offsetHeight + 28;
          const pageEnd = document.documentElement.scrollHeight - window.innerHeight;
          return { from: box.top - offset, to: Math.min(areaBottom - box.height - offset, pageEnd) };
        });
        expect(stuck.to - stuck.from, `room to stick at ${width}x${height}`).toBeGreaterThan(200);
        const headerBottom = (await page.locator('.site-header').boundingBox())!.height;
        const text = (await page.locator('.legal__body').boundingBox())!;
        for (const share of [0.1, 0.5, 0.9]) {
          await scrollTo(stuck.from + (stuck.to - stuck.from) * share);
          await expect.poll(async () => Math.round((await toc.boundingBox())!.y - headerBottom), `${width}x${height}`).toBe(28);
          const box = (await toc.boundingBox())!;
          expect(box.y + box.height, `fits a ${width}x${height} window`).toBeLessThanOrEqual(height);
          expect(box.x + box.width, `clear of the text at ${width}px`).toBeLessThanOrEqual(text.x);
        }
        // Even the last link can be reached and used.
        await toc.getByRole('link').last().click();
        await expect(page.locator('.legal__section h2').last()).toBeInViewport({ ratio: 1 });
      }

      // Narrower windows: the list is above the text and scrolls away.
      for (const width of [390, 834, 899]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const box = (await toc.boundingBox())!;
        expect(box.y + box.height, `above the text at ${width}px`).toBeLessThanOrEqual((await page.locator('.legal__body').boundingBox())!.y);
        await scrollTo(box.y + box.height + 10);
        await expect(toc).not.toBeInViewport();
      }
    });
  }

  test('the header stays at the top while reading, with a button to book a consultation', SMOKE, async ({ page }) => {
    for (const [width, label] of [[390, 'Book a call'], [1280, 'Book a consultation']] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/guides/small-business-website-cost');
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      const header = page.locator('.site-header');
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
      const book = header.getByRole('link', { name: label });
      await expect(book).toBeVisible();
      await expect(book).toHaveAttribute('href', BOOKING_URL);
    }
  });
});

test.describe('hero honeycomb placement', () => {
  // Phones get the strip, 720-1199px the side cluster, 1200px and up the original layout.
  // Includes the iPad Pro 11" (834 portrait, 1194 or 1210 landscape) and 13" (1032 portrait).
  const WIDTHS = [320, 390, 440, 640, 719, 720, 768, 820, 834, 1024, 1032, 1100, 1180, 1194, 1199, 1200, 1210, 1366, 1440];

  test('the honeycomb never sits on the hero text', SMOKE, async ({ page }) => {
    test.slow();
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 1000 });
      const layout = await page.evaluate(() => {
        const shown = (el: Element) => getComputedStyle(el).display !== 'none';
        // Boxes around each line of actual text, not the (wider) boxes of the elements.
        const textLines = (el: Element) => {
          const lines: DOMRect[] = [];
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) if (r.width > 1) lines.push(r);
          }
          return lines;
        };
        const svg = [...document.querySelectorAll('.hero-honeycomb, .hero-strip')].filter(shown);
        const cells = svg.flatMap((s) => [...s.querySelectorAll('polygon')].map((p) => p.getBoundingClientRect()));
        const things: { name: string; boxes: DOMRect[] }[] = [
          { name: 'eyebrow', boxes: textLines(document.querySelector('.hero .eyebrow')!) },
          { name: 'headline', boxes: textLines(document.querySelector('.hero__title')!) },
          // The hidden copy of the longest phrase marks the most room the typing line takes.
          { name: 'typing line', boxes: textLines(document.querySelector('.hero__terminal-sizer')!) },
          { name: 'paragraph', boxes: textLines(document.querySelector('.hero__lede')!) },
          ...[...document.querySelectorAll('.topbar > *, .hero .button-row > *')]
            .filter(shown)
            .map((el) => ({ name: el.textContent!.trim() || el.className, boxes: [el.getBoundingClientRect()] })),
        ];
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const honey = svg[0].querySelector('polygon[stroke="#E39A2B"]')!.getBoundingClientRect();
        const headline = textLines(document.querySelector('.hero__title')!);
        return {
          cellCount: cells.length,
          blocked: things.filter((t) => t.boxes.some((b) => cells.some((c) => overlaps(b, c)))).map((t) => t.name),
          honeyMiddle: honey.top + honey.height / 2,
          secondLine: headline.length > 1 ? { top: headline[1].top, bottom: headline[1].bottom } : null,
        };
      });

      expect(layout.cellCount, `honeycomb shown at ${width}px`).toBeGreaterThan(0);
      expect(layout.blocked, `honeycomb cells cover hero text at ${width}px`).toEqual([]);
      // Beside the two-line headline, the honey cell lines up with "built cell by cell."
      if (width >= 720 && width < 1200) {
        expect(layout.secondLine, `headline has two lines at ${width}px`).not.toBeNull();
        expect(layout.honeyMiddle, `honey cell level with the second line at ${width}px`).toBeGreaterThan(layout.secondLine!.top);
        expect(layout.honeyMiddle, `honey cell level with the second line at ${width}px`).toBeLessThan(layout.secondLine!.bottom);
      }
    }
  });
});

test.describe('hero honeycomb motion', () => {
  type Box = { x: number; y: number; width: number; height: number };
  const middle = (b: Box | null) => ({ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 });
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 3;

  async function openDesktop(page: Page, reducedMotion: 'reduce' | 'no-preference') {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.goto('/');
    const comb = page.locator('.hero-honeycomb');
    return {
      honey: async () => middle(await comb.locator('.hc-honey').boundingBox()),
      home: middle(await comb.locator('.hc-cell--home').boundingBox()),
      // The top-left cell of the cluster.
      cell: middle(await comb.locator('.hc-cell').first().boundingBox()),
      // A point on the headline, which is not over any cell.
      text: middle(await page.locator('.hero__title-line').first().boundingBox()),
    };
  }

  test('with a mouse, the honey cell follows the pointer only over cells, then glides home', SMOKE, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no mouse pointer.');
    const hero = await openDesktop(page, 'no-preference');

    await page.mouse.move(hero.text.x, hero.text.y);
    await page.waitForTimeout(300);
    expect(near(await hero.honey(), hero.home), 'stays home while the pointer is on text').toBe(true);

    await page.mouse.move(hero.cell.x, hero.cell.y);
    await expect.poll(async () => near(await hero.honey(), hero.cell), { message: 'moves to the cell under the pointer' }).toBe(true);

    await page.mouse.move(hero.text.x, hero.text.y);
    await expect.poll(async () => near(await hero.honey(), hero.home), { message: 'glides home after the pointer leaves the cells' }).toBe(true);

    // Moving out of the hero (onto the header bar above it) also sends it home.
    await page.mouse.move(hero.cell.x, hero.cell.y);
    await expect.poll(async () => near(await hero.honey(), hero.cell)).toBe(true);
    const logo = middle(await page.locator('.topbar .brand-link').boundingBox());
    await page.mouse.move(logo.x, logo.y);
    await expect.poll(async () => near(await hero.honey(), hero.home), { message: 'goes home when the pointer leaves the hero' }).toBe(true);
  });

  test('with reduced motion, the honey cell stays home', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no mouse pointer.');
    const hero = await openDesktop(page, 'reduce');
    await page.mouse.move(hero.cell.x, hero.cell.y);
    await page.waitForTimeout(800);
    expect(near(await hero.honey(), hero.home)).toBe(true);
  });

  test.describe('on touch screens', () => {
    test.skip(({ browserName }) => browserName === 'firefox', 'Playwright cannot emulate touch in Firefox.');
    test.use({ hasTouch: true });

    test('a tap on a cell moves the honey cell there, and it stays', SMOKE, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      const strip = page.locator('.hero-strip');
      await strip.scrollIntoViewIfNeeded();
      const honey = async () => middle(await strip.locator('.hc-honey').boundingBox());
      const home = middle(await strip.locator('.hc-cell--home').boundingBox());
      // Two cells to the left of home, in the same row (cells are 48.5px apart).
      const target = { x: home.x - 97, y: home.y };

      await page.touchscreen.tap(target.x, target.y);
      await expect.poll(async () => near(await honey(), target), { message: 'moves to the tapped cell' }).toBe(true);
      await page.waitForTimeout(1200);
      expect(near(await honey(), target), 'stays on the tapped cell').toBe(true);
    });
  });
});

test.describe('main pages', () => {
  const MENU = ['/services', '/#work', '/government', '/about', BOOKING_URL];

  // One test per page: checking every page in one test is too slow in Safari.
  for (const path of ['/', '/about', '/services', '/government', '/contact']) {
    test(`${path}: the same menu shows which page is open, and works on phones`, SMOKE, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      const nav = page.locator('#main-nav');
      expect(await nav.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(MENU);

      // The menu marks the open page. The homepage and Contact aren't in the menu.
      const current = nav.locator('[aria-current="page"]');
      if (MENU.includes(path)) await expect(current).toHaveAttribute('href', path);
      else await expect(current).toHaveCount(0);

      await expect(nav).toBeHidden();
      await page.locator('#menu-toggle').click();
      for (const link of await nav.locator('a').all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press('Escape');
      await expect(nav).toBeHidden();

      // Every size from the first with the full menu fits on one line.
      for (const width of [820, 834, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(page.locator('#menu-toggle')).toBeHidden();
        const tops = await nav.locator('.main-nav__link').evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
        expect(new Set(tops).size, `menu lines at ${width}px`).toBe(1);
      }
    });
  }

  test('Work opens the portfolio form on the homepage, below the sticky header', SMOKE, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/about');
    await page.locator('#main-nav a[href="/#work"]').click();
    await expect(page).toHaveURL(/\/#work$/);
    await expect
      .poll(async () => {
        const header = (await page.locator('.site-header').boundingBox())!;
        const heading = (await page.locator('#work .eyebrow').first().boundingBox())!;
        return heading.y >= header.y + header.height && heading.y < 800;
      })
      .toBe(true);
  });

  test('the services page lists every service with what it can include, and its guide', SMOKE, async ({ page }) => {
    await page.goto('/services');
    await expect(page.locator('h2.service-row__word')).toHaveText(SERVICE_GROUPS.map((group) => group.word));
    const cards = page.locator('.service-card');
    await expect(cards.locator('h3')).toHaveText(SERVICES.map((service) => service.title));
    for (const [i, service] of SERVICES.entries()) {
      await expect(cards.nth(i).locator('li')).toHaveText(service.includes);
      const guide = cards.nth(i).locator('.service-card__guide a');
      if (service.guide) await expect(guide).toHaveAttribute('href', `/guides/${service.guide}`);
      else await expect(guide).toHaveCount(0);
    }
    // The homepage keeps the short cards.
    await page.goto('/');
    await expect(page.locator('.service-card li, .service-card__guide')).toHaveCount(0);
  });

  test('a link to one group of services lands below the header and lights that row', SMOKE, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/services#build');
    await expect(page.locator('.service-row[data-group="build"]')).toHaveClass(/is-lit/);
    await expect
      .poll(async () => {
        const header = (await page.locator('.site-header').boundingBox())!;
        const word = (await page.locator('#build .service-row__word').boundingBox())!;
        return word.y >= header.y + header.height && word.y < 800;
      })
      .toBe(true);
  });

  test('the government page lists every code, and the homepage keeps the short list', async ({ page }) => {
    await page.goto('/government');
    const codes = page.locator('.gov-codes');
    for (const line of [...GOV_CODES.flatMap((code) => code.lines), ...NIGP_CODES]) await expect(codes).toContainText(line);
    await page.goto('/');
    for (const line of GOV_CODES.flatMap((code) => code.lines)) await expect(codes).toContainText(line);
    await expect(codes).not.toContainText('NIGP');
  });

  test('the contact page offers a call, email, the portfolio form and government inquiries', SMOKE, async ({ page }) => {
    await page.goto('/contact');
    const links = page.locator('.contact-card a');
    expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual([
      BOOKING_URL,
      'mailto:hello@hivecrestsystems.com',
      '/#work',
      'mailto:hello@hivecrestsystems.com?subject=Hivecrest%20Systems%20Government%20Inquiry',
    ]);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!;
        expect(box.height, `at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width, `at ${width}px`).toBeLessThanOrEqual(width);
      }
    }
  });

  test('the homepage links to the main pages and three published guides', SMOKE, async ({ page }) => {
    await page.goto('/');
    for (const path of ['/about', '/services', '/government', '/guides']) {
      await expect(page.locator(`#main a[href="${path}"]`), path).toHaveCount(1);
    }
    const guides = await page.locator('.home-guides__list a').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(guides).toHaveLength(3);
    for (const href of guides) expect(PAGES.map((p) => p.path as string)).toContain(href);
  });
});

test.describe('booking a call', () => {
  test('every booking button goes to the booking page', SMOKE, async ({ page }) => {
    // Each page's booking buttons: the header, then the hero and the floating button on
    // the homepage, then the contact block (or the first card on the contact page).
    for (const [path, count] of [
      ['/', 4],
      ['/about', 2],
      ['/services', 2],
      ['/government', 2],
      ['/contact', 2],
      ['/guides', 2],
      ['/guides/small-business-website-cost', 2],
    ] as const) {
      await page.goto(path);
      const links = page.locator('a').filter({ hasText: /^\s*Book a/ });
      await expect(links, path).toHaveCount(count);
      for (const link of await links.all()) await expect(link, path).toHaveAttribute('href', BOOKING_URL);
    }
  });

  test('the contact block offers booking and email side by side, at every width', SMOKE, async ({ page }) => {
    for (const path of ['/', '/about', '/guides']) {
      await page.goto(path);
      const contact = page.locator('#contact');
      await expect(contact.getByRole('link', { name: 'Book a call' })).toHaveAttribute('href', BOOKING_URL);
      await expect(contact.getByRole('link', { name: 'hello@hivecrestsystems.com' })).toHaveAttribute('href', 'mailto:hello@hivecrestsystems.com');
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const button of await contact.locator('.button-row a').all()) {
          const box = (await button.boundingBox())!;
          expect(box.height, `${path} at ${width}px`).toBeGreaterThanOrEqual(44);
          expect(box.x + box.width, `${path} at ${width}px`).toBeLessThanOrEqual(width);
        }
      }
    }
  });

  test('the privacy policy and accessibility statement mention the booking page', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.locator('#p-share')).toContainText('Cal.com');
    await page.goto('/accessibility');
    await expect(page.locator('#a-limits')).toContainText('Cal.com');
  });
});

test.describe('Plan, Build and Support', () => {
  // How many cells each row fills in its honeycomb.
  const CELLS = { plan: 1, build: 4, support: 1 };
  type Group = keyof typeof CELLS;
  const GROUPS = Object.keys(CELLS) as Group[];

  /** Puts the middle of an element in the middle of the screen, below the sticky header. */
  const scrollToMiddle = (target: Locator) =>
    target.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const top = document.querySelector<HTMLElement>('.site-header')!.offsetHeight;
      const middle = top + (window.innerHeight - top) / 2;
      window.scrollTo({ top: window.scrollY + box.top + box.height / 2 - middle, behavior: 'instant' });
    });
  const row = (page: Page, group: Group) => page.locator(`.service-row[data-group="${group}"]`);
  const litRows = (page: Page) =>
    page.locator('.service-row.is-lit').evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.group));
  const activeCards = (page: Page) => page.locator('.service-card.is-active .item-title').allTextContents();
  /** How many of the matching cells are full of honey. */
  const filled = (target: Locator) =>
    target.locator('.service-cell__fill').evaluateAll(
      (fills) => fills.filter((f) => Math.abs(new DOMMatrix(getComputedStyle(f).transform).m42) < 1).length,
    );
  const hasHover = (page: Page) => page.evaluate(() => matchMedia('(hover: hover)').matches);

  test('scrolling lights one row at a time, which fills its own cells', SMOKE, async ({ page }) => {
    await page.goto('/');
    expect(await litRows(page), 'at the top of the page').toEqual([]);
    for (const group of [...GROUPS, ...GROUPS.toReversed()]) {
      await scrollToMiddle(row(page, group));
      await expect.poll(() => litRows(page)).toEqual([group]);
      for (const other of GROUPS) {
        const comb = row(page, other).locator('.service-comb');
        await expect.poll(() => filled(comb), `${other} cells while ${group} is lit`).toBe(other === group ? CELLS[group] : 0);
      }
    }
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await expect.poll(() => litRows(page), 'at the end of the page').toEqual([]);
  });

  test('a mouse never changes which row is lit', SMOKE, async ({ page, isMobile }) => {
    test.skip(isMobile, 'There is no mouse on phones.');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    // Puts the line between Plan and Build mid-screen, so there's plenty of both to point at.
    await row(page, 'build').evaluate((el) =>
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - window.innerHeight / 2, behavior: 'instant' }),
    );
    await expect.poll(async () => (await litRows(page)).length).toBe(1);
    const before = await litRows(page);
    for (const y of [300, 500, 340, 460]) {
      await page.mouse.move(80, y, { steps: 3 });
      await page.mouse.click(80, y);
      await page.waitForTimeout(100);
      expect(await litRows(page), `after pointing and clicking at ${y}px`).toEqual(before);
    }
  });

  test('on phone and tablet-sized windows, cards light up by scrolling, not hover', SMOKE, async ({ page, isMobile }) => {
    test.slow();
    for (const [width, height] of [[390, 844], [834, 1112], [1099, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const cards = page.locator('.service-card');
      const titles = await cards.locator('.item-title').allTextContents();
      expect(titles).toHaveLength(6);
      for (const [i, title] of titles.entries()) {
        await scrollToMiddle(cards.nth(i));
        await expect.poll(() => activeCards(page), `card lit at ${width}px`).toEqual([title]);
        await expect.poll(() => filled(page.locator('.service-card')), `icons filled at ${width}px`).toBe(1);
      }
      if (isMobile || !(await hasHover(page))) continue;
      await scrollToMiddle(cards.nth(2));
      await expect.poll(() => activeCards(page)).toEqual([titles[2]]);
      const next = (await cards.nth(3).boundingBox())!;
      await page.mouse.move(next.x + 20, Math.min(next.y + 20, height - 5));
      await page.waitForTimeout(600);
      expect(await filled(cards.nth(3)), `hovering does nothing at ${width}px`).toBe(0);
      await page.mouse.move(0, 0);
    }
  });

  test('on wide screens with a mouse, a card lights up on hover, not by scrolling', async ({ page, isMobile }) => {
    test.skip(isMobile, 'There is no mouse on phones.');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    test.skip(!(await hasHover(page)), 'This browser says it has no mouse here.');
    const cards = page.locator('.service-card');
    for (const i of [0, 2, 5]) {
      await page.mouse.move(0, 0);
      await scrollToMiddle(cards.nth(i));
      await expect.poll(async () => (await litRows(page)).length).toBe(1);
      await expect.poll(() => filled(cards.nth(i))).toBe(0);
      expect(await activeCards(page)).toEqual([]);
      await cards.nth(i).hover();
      await expect.poll(() => filled(cards.nth(i))).toBe(1);
    }
  });

  test('with reduced motion, every icon is filled and scrolling changes nothing', SMOKE, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    for (const group of GROUPS) {
      await scrollToMiddle(row(page, group));
      await page.waitForTimeout(150);
      expect(await litRows(page)).toEqual([]);
      expect(await activeCards(page)).toEqual([]);
      expect(await filled(row(page, group).locator('.service-comb'))).toBe(CELLS[group]);
    }
    expect(await filled(page.locator('.service-card'))).toBe(6);
    await expect(row(page, 'build').locator('.service-row__word')).toHaveCSS('color', 'rgb(24, 24, 27)');
  });

  test('without scripts, every icon is filled and no word is dimmed', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(row(page, 'build').locator('.service-row__word')).toHaveCSS('color', 'rgb(24, 24, 27)');
    await expect(page.locator('.service-card .service-cell__fill').first()).toHaveCSS('transform', 'none');
    await context.close();
  });

  test('a lit row meets WCAG 2.1 AA (axe)', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await scrollToMiddle(row(page, 'build'));
    await expect.poll(() => litRows(page)).toEqual(['build']);
    await page.waitForTimeout(1000); // Lets the colours finish changing.
    const { violations } = await new AxeBuilder({ page }).include('#services').withTags(WCAG_TAGS).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });

  test('the honeycomb lines up with the words and never covers them or the cards', SMOKE, async ({ page }) => {
    test.slow();
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 344, 360, 390, 425, 480, 600, 719, 720, 834, 1024, 1099, 1100, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const problems = await page.evaluate(() => {
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const textBox = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const middle = (box: DOMRect) => box.top + box.height / 2;
        return [...document.querySelectorAll<HTMLElement>('.service-row')].flatMap((el) => {
          const comb = el.querySelector('.service-comb')!.getBoundingClientRect();
          const word = textBox(el.querySelector('.service-row__word')!);
          const summary = textBox(el.querySelector('.service-row__summary')!);
          const cards = [...el.querySelectorAll('.service-card')].map((card) => card.getBoundingClientRect());
          const found: string[] = [];
          if (overlaps(comb, word) || overlaps(comb, summary)) found.push('covers the words');
          if (cards.some((card) => [comb, word, summary].some((box) => overlaps(card, box)))) found.push('a card covers something');
          if (word.right > window.innerWidth || comb.right > window.innerWidth) found.push('runs off the screen');
          if (window.innerWidth < 720) {
            const text = el.querySelector('.service-row__text')!.getBoundingClientRect();
            if (Math.abs(middle(text) - middle(comb)) > 1) found.push('is not centred beside the words');
            if (Math.abs(comb.right - cards[0].right) > 1) found.push('does not end where the cards end');
            if (comb.left - word.right < 8) found.push('is too close to the word');
          }
          return found.map((problem) => `${el.dataset.group}: ${problem}`);
        });
      });
      expect(problems, `honeycomb at ${width}px`).toEqual([]);
    }
  });
});

test('How we work shows its four steps two per row or four across', SMOKE, async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.process-step .item-title')).toHaveText(['Discover', 'Develop', 'Build', 'Run']);
  for (const width of [320, 390, 600, 719, 720, 834, 959, 960, 1024, 1099, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const perRow = await page.locator('.process-step').evaluateAll((steps) => {
      const rows = new Map<number, number>();
      for (const step of steps) {
        const top = Math.round(step.getBoundingClientRect().top);
        rows.set(top, (rows.get(top) ?? 0) + 1);
      }
      return [...rows.values()];
    });
    expect(perRow, `steps per row at ${width}px`).toEqual(width < 960 ? [2, 2] : [4]);
  }
});

test.describe('search engines', () => {
  const SITE = 'https://hivecrestsystems.com';

  test('the sitemap lists every page at its clean address, and each one loads', SMOKE, async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    const xml = await response.text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual(PAGES.map((p) => `${SITE}${p.path}`).sort());
    for (const url of listed) {
      expect(url, 'no .html addresses').not.toMatch(/\.html$/);
      expect((await request.get(url.replace(SITE, ''))).status(), url).toBe(200);
    }
  });

  test('robots.txt lets search engines in and points to the sitemap', SMOKE, async ({ request }) => {
    const text = await (await request.get('/robots.txt')).text();
    expect(text).toMatch(/^User-agent: \*$/m);
    expect(text).toMatch(/^Allow: \/$/m);
    expect(text).toMatch(/^Disallow: \/api\/$/m);
    expect(text).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });

  async function structuredData(page: Page) {
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks).toHaveLength(1);
    return JSON.parse(blocks[0]) as { '@graph': Record<string, any>[] };
  }

  test('the homepage describes the business, its services and where it works', SMOKE, async ({ page }) => {
    await page.goto('/');
    const graph = (await structuredData(page))['@graph'];
    expect(graph.map((n) => n['@type'])).toEqual(['Organization', 'ProfessionalService', 'WebSite']);
    const [organization, business, website] = graph;

    // One business name everywhere. The LLC name is only the legal name.
    expect(graph.map((n) => n.name)).toEqual(Array(3).fill('Hivecrest Systems'));
    expect(organization.legalName).toBe('Hivecrest Systems LLC');
    expect(website.alternateName).toBe('hivecrestsystems.com');

    // The services offered match the service cards on the page.
    const cards = await page.locator('.service-card .item-title').allTextContents();
    expect(business.hasOfferCatalog.itemListElement.map((o: any) => o.itemOffered.name)).toEqual(cards);

    // Maryland, the I-95 corridor from Virginia Beach to New York, and remote work nationwide.
    const areas = business.areaServed.map((a: any) => a.name);
    for (const name of ['Maryland', 'Virginia Beach', 'Washington', 'Baltimore', 'Philadelphia', 'New York', 'United States']) {
      expect(areas).toContain(name);
    }
    // Contact details match the page; no street address is published.
    expect(business.email).toBe('hello@hivecrestsystems.com');
    expect(business.address).toEqual({ '@type': 'PostalAddress', addressRegion: 'MD', addressCountry: 'US' });
  });

  test('each main page is marked up with its own name and place under the homepage', async ({ page }) => {
    for (const [path, type, name] of [
      ['/about', 'AboutPage', 'About'],
      ['/services', 'CollectionPage', 'Services'],
      ['/government', 'WebPage', 'Government'],
      ['/contact', 'ContactPage', 'Contact'],
    ]) {
      await page.goto(path);
      const [data, breadcrumbs] = (await structuredData(page))['@graph'];
      expect(data['@type']).toBe(type);
      expect(data.url).toBe(`${SITE}${path}`);
      expect(data.name).toBe(await page.title());
      expect(data.description).toBe(await page.locator('meta[name="description"]').getAttribute('content'));
      expect(breadcrumbs.itemListElement.map((i: any) => i.name)).toEqual(['Home', name]);
    }
  });

  test('no page tells search engines to stay away', async ({ page }) => {
    test.slow(); // visits every page
    for (const p of PAGES) {
      await page.goto(p.path);
      await expect(page.locator('meta[name="robots"]'), p.path).toHaveCount(0);
    }
  });

  test('each guide is marked up as an article that matches its page', async ({ page }) => {
    test.slow(); // visits every guide
    for (const guide of PAGES.filter((p) => p.path.startsWith('/guides/'))) {
      await page.goto(guide.path);
      const [article, breadcrumbs] = (await structuredData(page))['@graph'];
      expect(article['@type']).toBe('Article');
      expect(article.headline).toBe(await page.locator('h1').textContent());
      expect(article.url).toBe(`${SITE}${guide.path}`);
      expect(new Date(article.datePublished).getTime()).not.toBeNaN();
      expect(breadcrumbs.itemListElement.map((i: any) => i.name)).toEqual(['Home', 'Guides', article.headline]);
    }
  });

  test('every source in a guide became a link', async ({ page }) => {
    test.slow(); // visits every guide
    // A [label][key] whose key has no address at the bottom of the file shows up as raw text.
    for (const guide of PAGES.filter((p) => p.path.startsWith('/guides/'))) {
      await page.goto(guide.path);
      const text = await page.locator('article').innerText();
      expect(text.match(/\]\[[^\]]*\]/g), guide.path).toBeNull();
    }
  });

  // One test per page: checking every page in one test is too slow in Safari.
  for (const p of PAGES) {
    test(`the ${p.slug} footer says where we work and links to the main pages`, async ({ page }) => {
      await page.goto(p.path);
      const footer = page.locator('.footer-bar');
      await expect(footer).toContainText('© 2026 Hivecrest Systems LLC · Maryland, USA');
      await expect(footer).toContainText(
        'Based in Maryland, we work with clients across the Mid-Atlantic and remotely nationwide.',
      );
      expect(await footer.locator('.legal-nav a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual([
        '/about',
        '/services',
        '/government',
        '/contact',
        '/guides',
        '/privacy',
        '/accessibility',
      ]);
    });
  }
});

test.describe('links to other sites', () => {
  // Checked in one browser only, and only "gone" answers (404, 410) count as broken:
  // many sites refuse automated visitors or are briefly down, which says nothing about
  // whether the link still points at a real page.
  // These sites answer every automated request with 404, even for pages that load fine in a
  // browser, so their links can only be checked by hand.
  const BLOCKS_AUTOMATED_CHECKS = new Set(['ftc.gov', 'www.ftc.gov']);

  test('links to other sites still exist', async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Checked in one browser only.');
    test.setTimeout(480_000);
    const outside = new Map<string, string>();
    for (const p of PAGES) {
      await page.goto(p.path);
      const here = new URL(page.url());
      for (const href of await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') ?? ''))) {
        if (!/^https?:/.test(href) || new URL(href).origin === here.origin) continue;
        if (BLOCKS_AUTOMATED_CHECKS.has(new URL(href).hostname)) continue;
        if (!outside.has(href)) outside.set(href, p.path);
      }
    }
    const gone: string[] = [];
    const links = [...outside];
    // Eight at a time: the guides cite a few hundred sources, and one at a time takes too long.
    for (let i = 0; i < links.length; i += 8) {
      await Promise.all(
        links.slice(i, i + 8).map(async ([href, from]) => {
          try {
            const res = await request.get(href, { timeout: 20_000, maxRedirects: 5 });
            if ([404, 410].includes(res.status())) gone.push(`${from}: ${href} -> HTTP ${res.status()}`);
          } catch {
            // Network trouble isn't proof the link is broken.
          }
        }),
      );
    }
    expect(gone.sort()).toEqual([]);
  });
});
