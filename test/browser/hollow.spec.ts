import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const opened = async (page: Page, hash = '') => {
  const errors: string[] = [], outside: string[] = [];
  page.on('pageerror', error => errors.push(String(error))); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!/^(http:\/\/127\.0\.0\.1:4230|data:|blob:)/.test(request.url())) outside.push(request.url()); });
  await page.goto(`./${hash}`); await expect(page.locator('html')).toHaveAttribute('data-ready', 'true'); await heard(page, 1);
  return { errors, outside };
};
const heard = (page: Page, least: number) => expect.poll(async () => Number(await page.locator('html').getAttribute('data-heard')), { timeout: 20_000 }).toBeGreaterThanOrEqual(least);
const seconds = async (page: Page) => Number(await page.locator('.rings strong').textContent());

test('a room is chosen, changed by hand and heard, and is kept', async ({ page }, info) => {
  const { errors, outside } = await opened(page), shot = (name: string) => page.screenshot({ path: info.outputPath(`${info.project.name}-${name}.png`), fullPage: true });
  await shot('first'); expect(await seconds(page)).toBeGreaterThan(4);
  await page.getByRole('button', { name: 'Clap' }).click(); await page.waitForTimeout(1300); await shot('clap');
  await page.getByLabel('Rooms to start from').selectOption({ label: 'The room next door' }); await heard(page, 2);
  const before = await seconds(page); expect(before).toBeLessThan(3);
  await page.getByRole('button', { name: 'Drums' }).click(); await expect(page.getByRole('button', { name: 'Drums' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(900); await shot('next-door');
  await page.getByRole('button', { name: 'Heavy curtain' }).click(); await expect.poll(() => seconds(page)).toBeLessThan(before * 0.6);
  const wall = page.getByRole('button', { name: /^Wall 7, / }); await wall.click(); await expect(wall).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Glass' }).click(); await expect(page.getByRole('button', { name: 'Wall 7, Glass' })).toBeVisible();
  // Yourself, dragged and then moved by key; and not through a wall.
  const you = page.getByRole('button', { name: 'You', exact: true }), spot = async () => (await you.boundingBox())!; await page.locator('.plan').scrollIntoViewIfNeeded(); await you.scrollIntoViewIfNeeded(); const was = await spot(), many = Number(await page.locator('html').getAttribute('data-heard'));
  await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2); await page.mouse.down(); await page.mouse.move(was.x + was.width / 2 - 20, was.y + was.height / 2 + 30, { steps: 6 }); await page.mouse.up();
  const moved = await spot(); expect(moved.y - was.y).toBeGreaterThan(20); await heard(page, many + 1);
  await you.focus(); await page.keyboard.press('ArrowRight'); await expect.poll(async () => (await spot()).x).toBeGreaterThan(moved.x);
  for (let n = 0; n < 30; n++) await page.keyboard.press('Shift+ArrowRight'); const plan = (await page.locator('.plan').boundingBox())!; expect((await spot()).x).toBeLessThan(plan.x + plan.width);
  await page.getByRole('slider', { name: 'Ceiling height' }).fill('12'); await expect(page.locator('output[for=height]')).toHaveText('12.0 m');
  await page.waitForTimeout(600); await page.reload(); await heard(page, 1);
  await expect(page.locator('output[for=height]')).toHaveText('12.0 m'); await expect(page.getByRole('button', { name: 'Wall 7, Glass' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(outside).toEqual([]); expect(errors).toEqual([]);
});
test('a corner is added and taken away, and the files are saved', async ({ page }) => {
  await opened(page); await page.getByLabel('Rooms to start from').selectOption({ label: 'Bathroom' }); await heard(page, 2); await expect(page.locator('.corner')).toHaveCount(4);
  await page.getByRole('button', { name: /^Wall 1, / }).click(); await page.getByRole('button', { name: 'Add a Corner' }).click(); await expect(page.locator('.corner')).toHaveCount(5);
  await page.getByRole('button', { name: 'Take Its Corner Away' }).click(); await expect(page.locator('.corner')).toHaveCount(4);
  for (const [button, name] of [['Save the Echo Alone', /echo\.wav$/], ['Save the Sound in Here', /^Clap in .*\.wav$/]] as const) {
    const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: button }).click(); const download = await waiting; expect(download.suggestedFilename()).toMatch(name);
    const data = readFileSync((await download.path())!); expect(data.toString('latin1', 0, 4)).toBe('RIFF'); let peak = 0; for (let at = 44; at < data.length; at += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(at))); expect(peak).toBeGreaterThan(29000);
  }
});
test('in Discobot it takes a voice, gives it back with its echo on time, and keeps the room', async ({ page }, info) => {
  await page.route('**/host.html', route => route.fulfill({ contentType: 'text/html', body: readFileSync('test/browser/host.html', 'utf8') })); await page.goto('./host.html');
  const seen = () => page.evaluate(() => (window as any).seen), hollow = page.frameLocator('#g');
  await expect.poll(async () => (await seen()).ready?.name).toBe('Hollow');
  // A small room, where the way from the sound to the ears is a few thousandths of a second.
  await hollow.getByLabel('Rooms to start from').selectOption({ label: 'Bathroom' }); await expect.poll(async () => Number(await hollow.locator('.rings strong').textContent())).toBeLessThan(5);
  await hollow.getByLabel('Put in this room').selectOption({ label: 'Drums' }); await expect.poll(async () => (await seen()).chosen).toBe('drums');
  await expect.poll(async () => (await seen()).first, { timeout: 15_000 }).toBeGreaterThan(0).catch(async cause => { console.log(JSON.stringify(await seen())); throw cause; }); await page.waitForTimeout(1500);
  const got = await seen(), ahead = got.clicks.find((at: number) => at > got.first - 300) - got.first; console.log(`came back ${Math.round(ahead)} ms before it is heard, rang ${Math.round(got.tail - got.first)} ms, late ${got.late}`);
  // Discobot asked for everything 150 ms early.
  expect(Math.abs(ahead - 150)).toBeLessThan(45); expect(got.tail - got.first).toBeGreaterThan(700);
  await page.evaluate(() => (window as any).send({ type: 'getState', id: 1 })); await expect.poll(async () => (await seen()).states.at(-1)?.voice).toBe('drums');
  await page.evaluate(() => { const { send, seen } = window as any; send({ type: 'setState', state: { ...seen.states.at(-1), room: { ...seen.states.at(-1).room, height: 9 }, voice: 'synth:1' } }); });
  await expect(hollow.locator('output[for=height]')).toHaveText('9.0 m'); await expect.poll(async () => (await seen()).chosen).toBe('synth:1');
  await page.screenshot({ path: info.outputPath(`${info.project.name}-framed.png`) });
});
