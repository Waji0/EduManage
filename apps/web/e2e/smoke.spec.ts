import { expect, test } from '@playwright/test';

test.describe('EduManage Security, PWA & Routing Smoke Suite', () => {
  test('renders /login with Staff & Parent tabs and zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const response = await page.goto('/login');
    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-frame-options']).toBe('DENY');
    expect(response?.headers()['x-content-type-options']).toBe('nosniff');

    await expect(page.getByText(/EduManage/i).first()).toBeVisible();
    await expect(page.getByRole('tab', { name: /Staff/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Parent/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const protectedRoute of [
    '/admin',
    '/teacher',
    '/accountant',
    '/parent',
  ]) {
    test(`redirects unauthenticated user from ${protectedRoute} to /login`, async ({
      page,
    }) => {
      await page.goto(protectedRoute);
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test('serves valid PWA Web App Manifest at /manifest.webmanifest', async ({
    request,
  }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const json = (await res.json()) as {
      name: string;
      short_name: string;
      display: string;
    };
    expect(json.short_name).toBe('EduManage');
    expect(json.display).toBe('standalone');
  });

  test('API /api/health returns security & request-id headers when E2E_LIVE=1', async ({
    request,
  }) => {
    test.skip(
      process.env.E2E_LIVE !== '1',
      'Set E2E_LIVE=1 with running API server on :4000 to verify live API headers',
    );
    const apiBase = process.env.E2E_API_URL ?? 'http://localhost:4000';
    const res = await request.get(`${apiBase}/api/health`);
    expect(res.status()).toBe(200);
    expect(res.headers()['x-request-id']).toBeTruthy();
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
  });
});
