import { test, expect } from "@playwright/test";

const adminEmail = process.env.ADMIN_EMAIL || "parent@example.com";
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe-StrongPassword-123!";

async function dismissWelcome(page: import("@playwright/test").Page) {
  const welcome = page.getByRole("button", { name: "Enter FunLab" });
  if (await welcome.isVisible().catch(() => false)) {
    await welcome.click();
  }
}

test("guest visitors never see Neko AI admin controls", async ({ page }) => {
  await page.goto("/neko-ai");
  await expect(page.getByRole("heading", { name: "What can I help with?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  const adminApi = await page.request.get("/api/niko/admin");
  expect(adminApi.status()).toBe(403);
  const boot = await page.request.get("/api/niko/bootstrap");
  const settingsPatch = await page.request.patch("/api/niko/settings", {
    headers: { "x-csrf-token": (await boot.json()).csrfToken },
    data: { chatModel: "guest-should-not-change-model" },
  });
  expect(settingsPatch.status()).toBe(403);

  await page.goto("/neko-ai/admin");
  await expect(page).toHaveURL(/\/neko-ai\/?$/);
  await expect(page.getByRole("heading", { name: "Neko AI Admin" })).toHaveCount(0);
});

test("regular users cannot see or open Neko AI admin", async ({ page }) => {
  const boot = await page.request.get("/api/user/auth");
  const csrf = (await boot.json()).csrfToken;
  const email = `neko-user-${Date.now()}@example.com`;
  const register = await page.request.post("/api/user/auth", {
    data: {
      action: "register",
      email,
      password: "StudentPass123",
      displayName: "Neko Student",
      dateOfBirth: "2016-05-01",
      parentalConsent: true,
      csrfToken: csrf,
    },
  });
  expect(register.ok(), await register.text()).toBeTruthy();

  await page.goto("/neko-ai");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  const adminApi = await page.request.get("/api/niko/admin");
  expect(adminApi.status()).toBe(403);
  const nikoBoot = await page.request.get("/api/niko/bootstrap");
  const settingsPatch = await page.request.patch("/api/niko/settings", {
    headers: { "x-csrf-token": (await nikoBoot.json()).csrfToken },
    data: { chatModel: "user-should-not-change-model" },
  });
  expect(settingsPatch.status()).toBe(403);

  await page.goto("/neko-ai/admin");
  await expect(page).toHaveURL(/\/neko-ai\/?$/);
  await expect(page.getByRole("heading", { name: "Neko AI Admin" })).toHaveCount(0);
});

test("main website admin gets Neko AI admin through shared login", async ({ page }) => {
  await page.goto("/");
  await dismissWelcome(page);
  const bootstrap = await page.request.get("/api/auth");
  const login = await page.request.post("/api/auth", {
    data: {
      email: adminEmail,
      password: adminPassword,
      csrfToken: (await bootstrap.json()).csrfToken,
    },
  });
  expect(login.ok(), await login.text()).toBeTruthy();

  await page.goto("/neko-ai");
  await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page).toHaveURL(/\/neko-ai\/admin/);
  await expect(page.getByRole("heading", { name: "Neko AI Admin" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin Login" })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/neko-ai");
  await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();

  await page.request.delete("/api/auth");
  await page.goto("/neko-ai");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  const adminApi = await page.request.get("/api/niko/admin");
  expect(adminApi.status()).toBe(403);
  await page.goto("/neko-ai/admin");
  await expect(page).toHaveURL(/\/neko-ai\/?$/);
});
