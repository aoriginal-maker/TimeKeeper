const fs = require('node:fs');
const path = require('node:path');
const { _electron, expect, test } = require('@playwright/test');
const { issueDate } = require('../src/domain/newspaper.cjs');
const { sources } = require('../src/news/newspaper-feeds.cjs');

const testWithApp = test.extend({
  recoverSchedule: [false, { option: true }],
  desktop: async ({ recoverSchedule }, use, info) => {
    const profile = info.outputPath('profile');
    fs.mkdirSync(profile, { recursive: true });
    const now = Date.now();
    const schedule = JSON.stringify({
      version: 1,
      alarms: [],
      tasks: [],
      alerts: [],
      briefDate: '',
      settings: { theme: 'dark', startup: false, daily: false },
    });
    const scheduleFile = path.join(profile, 'schedule.json');
    fs.writeFileSync(scheduleFile, recoverSchedule ? '{' : schedule);
    if (recoverSchedule) fs.writeFileSync(scheduleFile + '.bak', schedule);
    const cache = Object.fromEntries(
      sources.map(({ id }) => [id, { date: issueDate(now), checkedAt: now, successAt: now, articles: [] }]),
    );
    fs.writeFileSync(path.join(profile, 'newspaper.json'), JSON.stringify(cache));
    const executablePath = process.env.TIMEKEEPER_TEST_EXE;
    const args = [
      '--force-device-scale-factor=1',
      '--force-color-profile=srgb',
      `--user-data-dir=${profile}`,
    ];
    if (!executablePath) args.unshift('.');
    const app = await _electron.launch({ executablePath, args });
    try {
      const page = await app.firstWindow();
      await expect(page.getByRole('heading', { name: '时间总览' })).toBeVisible();
      await use({ app, page });
    } finally {
      await app.close();
    }
  },
});

testWithApp('navigation keeps two balanced rows at 710 and 550 CSS pixels', async ({ desktop: { page } }) => {
  const nav = page.getByRole('navigation', { name: '主导航' });
  await expect(nav.getByRole('button')).toHaveCount(8);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  for (const width of [710, 550]) {
    await page.setViewportSize({ width, height: 740 });
    const layout = await nav.evaluate((navigation) => {
      const bounds = navigation.getBoundingClientRect();
      const buttons = [...navigation.querySelectorAll('button')].map((button) =>
        button.getBoundingClientRect(),
      );
      const rows = new Map();
      for (const button of buttons) {
        if (!rows.has(button.top)) rows.set(button.top, []);
        rows.get(button.top).push(button);
      }
      const grid = [...rows.values()];
      const fits = buttons.every(
        (button) =>
          button.width > 0 &&
          button.height >= 44 &&
          button.left >= bounds.left &&
          button.right <= bounds.right,
      );
      const firstRow = grid[0];
      const aligns = grid.every((row) =>
        row.every(
          (button, column) =>
            Math.abs(button.left - firstRow[column]?.left) < 1 &&
            Math.abs(button.width - firstRow[column]?.width) < 1,
        ),
      );
      return {
        rowSizes: grid.map((row) => row.length),
        fits: fits && bounds.left >= 0 && bounds.right <= innerWidth,
        aligns,
      };
    });
    expect(layout, `navigation layout at ${width}px`).toEqual({
      rowSizes: [4, 4],
      fits: true,
      aligns: true,
    });
  }
  await page.getByRole('button', { name: /日报/ }).click();
  await expect(nav.locator('[data-page=newspaper]')).toHaveAttribute('aria-current', 'page');
});

testWithApp(
  'newspaper emblems fit narrow headers and match the visual baseline',
  async ({ desktop: { page } }) => {
    await page.setViewportSize({ width: 550, height: 740 });
    await page.locator('[data-page=newspaper]').click();
    await expect(page.getByRole('heading', { name: '日报', exact: true })).toBeVisible();
    const emblems = page.locator('.paper-emblem');
    await expect(emblems).toHaveText(['AI', 'GPT', 'CL', 'GM']);
    const layout = await page.locator('.paper-desk-head').evaluateAll((headers) =>
      headers.map((header) => {
        const bounds = header.getBoundingClientRect();
        const title = header.querySelector('h2').getBoundingClientRect();
        const count = header.querySelector('.number').getBoundingClientRect();
        const emblem = header.querySelector('.paper-emblem').getBoundingClientRect();
        return (
          emblem.width === 40 &&
          emblem.height === 36 &&
          title.right <= count.left &&
          count.right <= emblem.left &&
          emblem.right <= bounds.right &&
          emblem.bottom <= bounds.bottom
        );
      }),
    );
    expect(layout).toEqual([true, true, true, true]);
    const emblem = emblems.first();
    // Inline CSSOM properties work under the app's CSP and avoid fractional crop coordinates.
    await emblem.evaluate((badge) => {
      Object.assign(badge.style, {
        position: 'fixed',
        inset: '16px auto auto 16px',
        inlineSize: '40px',
        background: 'var(--sheet)',
      });
    });
    expect(await emblem.boundingBox()).toEqual({ x: 16, y: 16, width: 40, height: 36 });
    await expect(emblem).toHaveScreenshot('newspaper-emblem.png');
  },
);

testWithApp(
  'shortcut panels start empty and persist local entries independently',
  async ({ desktop: { app, page } }) => {
    await app.evaluate(({ app, dialog }) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [app.getPath('exe')],
      });
    });
    const quick = page.locator('[data-shortcuts=quick]');
    await expect(quick.locator('.shortcut-open')).toHaveCount(0);
    await quick.getByRole('button', { name: '添加快捷入口' }).click();
    await expect(quick.locator('.shortcut-open')).toHaveCount(1);
    await page.locator('[data-page=accelerators]').click();
    await expect(page.locator('[data-shortcuts=accelerators] .shortcut-open')).toHaveCount(0);
    await page.locator('[data-page=workbench]').click();
    await expect(page.locator('[data-shortcuts=agents] .shortcut-open')).toHaveCount(0);
    await page.reload();
    await expect(quick.locator('.shortcut-open')).toHaveCount(1);
    await quick.getByRole('button', { name: /移除快捷入口/ }).click();
    await expect(quick.locator('.shortcut-open')).toHaveCount(0);
  },
);

testWithApp(
  'sandboxed preload validates the sender and delivers a themed reminder',
  async ({ desktop: { app, page } }) => {
    const bridge = await page.evaluate(async () => {
      const state = await window.timekeeper.snapshot();
      try {
        await window.timekeeper.alertAction({ action: 'dismiss' });
        return { theme: state.settings.theme, unsupported: typeof window.require };
      } catch (error) {
        return { theme: state.settings.theme, unsupported: typeof window.require, message: error.message };
      }
    });
    expect(bridge).toEqual({ theme: 'dark', unsupported: 'undefined', message: '操作来源无效。' });
    await page.getByRole('button', { name: '设置' }).click();
    if (!process.env.TIMEKEEPER_TEST_EXE) await expect(page.locator('#setting-startup')).toBeDisabled();
    const opened = app.waitForEvent('window');
    await page.getByRole('button', { name: '测试桌面提醒' }).click();
    const popup = await opened;
    await expect(popup.getByRole('heading', { name: '桌面提醒测试' })).toBeVisible();
    await expect(popup.locator('html')).toHaveAttribute('data-theme', 'dark');
    await popup.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(popup.getByRole('heading', { name: '桌面提醒测试' })).toHaveCount(0);
  },
);

testWithApp(
  'workbench displays only a selected local picture and restores sketch and picture on reload',
  async ({ desktop: { page } }) => {
    const tab = page.locator('[data-page=workbench]');
    await tab.click();
    const gallery = page.locator('.wb-picture');
    await expect(gallery.getByRole('heading', { name: '今日的大白龙' })).toBeVisible();
    await expect(gallery.locator('img')).toBeHidden();
    await expect(page.locator('.wb-agents').getByRole('button', { name: '添加快捷入口' })).toBeVisible();
    for (const name of ['VS Code', 'IAR'])
      await expect(page.getByRole('button', { name: '导入到 ' + name })).toBeVisible();
    await gallery.locator('input').setInputFiles(path.join(__dirname, '../src/ui/shared/warning-icon.png'));
    await expect(gallery.getByRole('button', { name: '更换图片' })).toBeVisible();
    const image = await gallery.locator('img').getAttribute('src');
    expect(image).toMatch(/^data:image\/webp/);
    const sheet = page.locator('[data-sheet]');
    const box = await sheet.boundingBox();
    await page.mouse.move(box.x + 12, box.y + 14);
    await page.mouse.down();
    await page.mouse.move(box.x + 55, box.y + 46, { steps: 4 });
    await page.mouse.up();
    await expect(sheet.locator('polyline')).toHaveCount(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(sheet.locator('polyline')).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await page.reload();
    await tab.click();
    await expect(sheet.locator('polyline')).toHaveCount(1);
    await expect(gallery.locator('img')).toHaveAttribute('src', image);
  },
);

testWithApp.describe('damaged profile recovery', () => {
  testWithApp.use({ recoverSchedule: true });

  testWithApp('opens a backup and keeps the task editor usable', async ({ desktop: { page } }) => {
    await expect(page.locator('#footer-status')).toContainText('已从备份恢复数据');
    await page.getByRole('button', { name: /日志清单/ }).click();
    await page.getByRole('button', { name: /新建任务/ }).click();
    const editor = page.getByRole('dialog', { name: '新建任务' });
    await editor.getByRole('button', { name: '保存' }).click();
    await expect(editor.getByRole('alert')).toBeVisible();
    await editor.getByLabel('名称').fill('恢复后新增');
    await editor.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('恢复后新增', { exact: true })).toBeVisible();
  });
});

testWithApp(
  'calendar navigates months and saves and completes a task on the selected date',
  async ({ desktop: { page } }) => {
    await page.locator('[data-page=calendar]').click();
    const month = page.locator('.calendar-layout .board').first();
    const heading = month.getByRole('heading');
    const original = await heading.textContent();
    await month.getByRole('button', { name: '下个月' }).click();
    await expect(heading).not.toHaveText(original);
    const day = month.locator('.calendar-day:not(.outside)').nth(1);
    await day.click();
    const date = await day.getAttribute('data-date');
    await page.locator('[data-action=new-task]').click();
    await expect(page.locator('#item-date')).toHaveValue(date);
    await page.getByLabel('名称').fill('日历回归任务');
    await page.locator('#editor').getByRole('button', { name: '保存' }).click();
    const toggle = page.getByRole('button', { name: '完成 日历回归任务' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await month.getByRole('button', { name: '今天', exact: true }).click();
    await expect(heading).toHaveText(original);
    await expect(page.getByText('日历回归任务', { exact: true })).toHaveCount(0);
  },
);

testWithApp('mind map canvas pans on drag and fit restores the camera', async ({ desktop: { page } }) => {
  await page.locator('[data-page=mind-maps]').click();
  await page.locator('.page-head [data-map-action=create-map]').click();
  await page.getByLabel('中心主题').fill('画布拖动测试');
  await page.locator('[data-map-dialog]').getByRole('button', { name: '创建' }).click();
  const viewport = page.locator('[data-map-viewport]');
  const world = page.locator('[data-map-world]');
  await expect(world.getByRole('button', { name: '画布拖动测试' })).toBeVisible();
  await page.locator('[data-map-action=fit]').click();
  const camera = () =>
    world.evaluate((element) => {
      const matrix = new DOMMatrix(getComputedStyle(element).transform);
      return [matrix.e, matrix.f, matrix.a];
    });
  const baseline = await camera();
  const { x, y } = await viewport.boundingBox();
  await page.mouse.move(x + 22, y + 22);
  await page.mouse.down();
  await page.mouse.move(x + 88, y + 67, { steps: 5 });
  await page.mouse.up();
  const moved = await camera();
  expect(moved[0] - baseline[0]).toBeCloseTo(66, 0);
  expect(moved[1] - baseline[1]).toBeCloseTo(45, 0);
  await page.locator('[data-map-action=fit]').click();
  expect(await camera()).toEqual(baseline);
});

testWithApp(
  'newspaper refresh publishes a partial edition and opens a known article',
  async ({ desktop: { app, page } }) => {
    const link = 'https://openai.com/news/timekeeper-fixture';
    const date = issueDate(Date.now());
    await app.evaluate(
      ({ session, shell }, fixture) => {
        shell.openExternal = async (url) => {
          globalThis.openedStory = url;
        };
        session.defaultSession.protocol.handle('https', async (request) => {
          await new Promise((resolve) => setTimeout(resolve, 400));
          const { hostname } = new URL(request.url);
          if (hostname === 'inbrief.info') return new Response('', { status: 503 });
          if (hostname === 'aihot.news') return Response.json({ items: [] });
          if (hostname === 'www.anthropic.com')
            return new Response(
              `<main><article><time datetime="${fixture.date}">发布日期</time><h2><a href="/news/fixture">测试公告</a></h2></article></main>`,
            );
          const item =
            hostname === 'openai.com'
              ? `<item><title>界面测试新闻</title><link>${fixture.link}</link><pubDate>${fixture.date}</pubDate></item>`
              : '';
          return new Response(`<rss><channel>${item}</channel></rss>`);
        });
      },
      { link, date },
    );
    await page.locator('[data-page=newspaper]').click();
    const refresh = page.locator('[data-paper-refresh]');
    await expect(refresh).toHaveText('刷新日报');
    await refresh.click();
    await expect(refresh).toHaveText('更新中…');
    await expect(refresh).toHaveText('刷新日报');
    await expect(page.locator('.paper-message')).toContainText('InBrief');
    await page.getByRole('button', { name: /界面测试新闻/ }).click();
    await expect.poll(() => app.evaluate(() => globalThis.openedStory)).toBe(link);
  },
);
