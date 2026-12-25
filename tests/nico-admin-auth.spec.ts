import { test, expect } from "@playwright/test";

const adminEmail = process.env.ADMIN_EMAIL || "parent@example.com";
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe-StrongPassword-123!";

test("guest visitors never see Nico AI admin controls", async ({ page }) => {
  await page.goto("/nico-ai");
  await expect(page.getByRole("heading", { name: "Nico AI" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  const adminApi = await page.request.get("/api/niko/admin");
  expect(adminApi.status()).toBe(403);
  await page.goto("/nico-ai/admin");
  await expect(page).toHaveURL(/\/nico-ai\/?$/);
});

test("main website admin gets Nico AI admin through shared login", async ({ page }) => {
  const bootstrap = await page.request.get("/api/auth");
  const login = await page.request.post("/api/auth", {
    data: {
      email: adminEmail,
      password: adminPassword,
      csrfToken: (await bootstrap.json()).csrfToken,
    },
  });
  expect(login.ok(), await login.text()).toBeTruthy();
  await page.goto("/nico-ai");
  await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page).toHaveURL(/\/nico-ai\/admin/);
  await expect(page.getByRole("heading", { name: "Nico AI Admin" })).toBeVisible();
});
