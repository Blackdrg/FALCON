import { test, expect } from '@playwright/test';

// This is a basic E2E test outline for encrypted messaging between two users.
test('Encrypted messaging between two users', async ({ page, browser }) => {
  // User 1 registration/login
  await page.goto('/');
  await page.fill('input[placeholder="Username"]', 'alice');
  await page.fill('input[placeholder="Password"]', 'alicepass');
  await page.click('button:has-text("Register")');
  await expect(page.locator('text=Encryption keys configured')).toBeVisible({ timeout: 10000 });

  // Open a new browser context for User 2
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await page2.goto('/');
  await page2.fill('input[placeholder="Username"]', 'bob');
  await page2.fill('input[placeholder="Password"]', 'bobpass');
  await page2.click('button:has-text("Register")');
  await expect(page2.locator('text=Encryption keys configured')).toBeVisible({ timeout: 10000 });

  // User 1 starts chat with User 2
  await page.fill('input[placeholder="Recipient"]', 'bob');
  await page.fill('input[placeholder="Type a message"]', 'Hello Bob!');
  await page.click('button:has-text("Send")');
  await expect(page.locator('text=Hello Bob!')).toBeVisible();

  // User 2 receives and decrypts the message
  await expect(page2.locator('text=Hello Bob!')).toBeVisible({ timeout: 10000 });

  // User 2 replies
  await page2.fill('input[placeholder="Recipient"]', 'alice');
  await page2.fill('input[placeholder="Type a message"]', 'Hi Alice!');
  await page2.click('button:has-text("Send")');
  await expect(page2.locator('text=Hi Alice!')).toBeVisible();

  // User 1 receives and decrypts the reply
  await expect(page.locator('text=Hi Alice!')).toBeVisible({ timeout: 10000 });

  // Clean up
  await context2.close();
});
