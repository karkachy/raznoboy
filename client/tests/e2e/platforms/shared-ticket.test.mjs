import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { _android, chromium, expect } from '@playwright/test';

const desktop = fileURLToPath(new URL('../../../../desktop/', import.meta.url));
const packageName = 'org.raznoboy.mobile';
const result = path.resolve('test-results', 'platforms');
const nativePort = 5229;

async function authenticate(page, route, { email, password, name }) {
  await page.goto(route);
  const modal = page.getByRole('dialog');
  if (name) await modal.locator('input[name=name]').fill(name);
  await modal.locator('input[name=email]').fill(email);
  await modal.locator('input[name=password]').fill(password);
  await modal.locator('form button').click();
  await expect(modal.getByRole('heading', { name: 'Профиль' })).toBeVisible();
}

test('E2E-PL-01 — Android оформляет билет, Web и Electron показывают тот же номер', { timeout: 90000 }, async () => {
  const serial = process.env.AFISHA_ANDROID_SERIAL;
  assert.ok(serial, 'Укажите AFISHA_ANDROID_SERIAL по выводу adb devices.');
  const root = await mkdtemp(path.join(tmpdir(), 'raznoboy-platform-e2e-'));
  let server, db, browser, desktopProcess, desktopBrowser;
  const devices = [];
  try {
    process.env.AFISHA_DATA_DIR = path.join(root, 'db');
    process.env.AFISHA_WEB_ROOT = fileURLToPath(new URL('../../../dist/', import.meta.url));
    process.env.AFISHA_HOST = '127.0.0.1';
    process.env.PORT = String(nativePort);
    ({ server } = await import('../../../../Server/index.js'));
    ({ db } = await import('../../../../Server/db/connection.js'));
    if (!server.listening) await once(server, 'listening');
    assert.equal(db.prepare('UPDATE EventDetails SET date=? WHERE Id=?').run('2099-11-25', 'machine').changes, 1);

    const local = 'http://127.0.0.1:' + nativePort;
    const deviceOrigin = 'http://10.0.2.2:' + nativePort;
    const credentials = { email: randomUUID() + '@example.org', password: 'platform-e2e-password' };
    await mkdir(result, { recursive: true });
    browser = await chromium.launch();
    const web = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await authenticate(web, local + '/register', { ...credentials, name: 'Зритель' });

    devices.push(...await _android.devices());
    const device = devices.find((item) => item.serial() === serial);
    assert.ok(device, 'Не найден тестовый эмулятор ' + serial);
    await device.shell('am start -S -n ' + packageName + '/.AfishaActivity');
    const mobile = await (await device.webView({ pkg: packageName })).page();
    await expect(mobile.getByRole('heading', { name: 'На слуху' })).toBeVisible();
    assert.equal(new URL(mobile.url()).origin, deviceOrigin);
    assert.equal(await mobile.evaluate(() => typeof crypto.randomUUID), 'undefined');
    await authenticate(mobile, deviceOrigin + '/login', credentials);
    await mobile.goto(deviceOrigin + '/events/machine/checkout');
    await mobile.getByRole('button', { name: 'Ряд 3, место 6', exact: true }).click();
    await mobile.getByRole('button', { name: 'Подтвердить покупку' }).click();
    await expect(mobile.locator('.af-profile-tickets')).toContainText('Ряд 3, место 6');
    const ticketNumber = await mobile.locator('.af-profile-ticket small').innerText();
    assert.match(ticketNumber, /\d+/);
    await device.screenshot({ path: path.join(result, 'mobile.png') });

    const executablePath = process.env.AFISHA_ELECTRON_EXE || createRequire(path.join(desktop, 'package.json'))('electron');
    const desktopEnv = { ...process.env, AFISHA_SITE_URL: local };
    delete desktopEnv.ELECTRON_RUN_AS_NODE;
    const desktopProfile = path.join(root, 'electron');
    desktopProcess = spawn(executablePath, ['.', '--remote-debugging-port=0', '--user-data-dir=' + desktopProfile], {
      cwd: desktop,
      env: desktopEnv,
      windowsHide: true,
      stdio: 'ignore',
    });
    await once(desktopProcess, 'spawn');
    const portFile = path.join(desktopProfile, 'DevToolsActivePort');
    let endpoint;
    await expect.poll(async () => {
      if (desktopProcess.exitCode !== null) throw new Error('Electron завершился с кодом ' + desktopProcess.exitCode);
      try {
        const [port, websocket] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
        endpoint = 'ws://127.0.0.1:' + port + websocket;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      return endpoint;
    }, { timeout: 15000 }).toBeTruthy();
    desktopBrowser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
    const [window] = desktopBrowser.contexts()[0].pages();
    assert.ok(window, 'Electron не открыл окно.');
    await expect(window.getByRole('heading', { name: 'На слуху' })).toBeVisible();
    await authenticate(window, local + '/login', credentials);
    await expect(window.locator('.af-profile-ticket small')).toHaveText(ticketNumber);
    await window.screenshot({ path: path.join(result, 'desktop.png') });

    await web.reload();
    await expect(web.locator('.af-profile-ticket small')).toHaveText(ticketNumber);
    await expect(web.locator('.af-profile-tickets')).toContainText('Ряд 3, место 6');
    await web.screenshot({ path: path.join(result, 'web.png') });
    await writeFile(path.join(result, 'passed.json'), JSON.stringify({ scenario: 'E2E-PL-01', ticketNumber, serial }, null, 2));
  } finally {
    try {
      await Promise.allSettled([desktopBrowser?.close(), browser?.close(), ...devices.map((device) => device.close())]);
      if (desktopProcess?.exitCode === null && desktopProcess.kill()) {
        await once(desktopProcess, 'exit');
      }
      if (server?.listening) await new Promise((resolve) => server.close(resolve));
      db?.close();
    } finally {
      if (path.dirname(root) === path.resolve(tmpdir()) && path.basename(root).startsWith('raznoboy-platform-e2e-')) {
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }
  }
});
