import { test, expect } from "@playwright/test";

test("Nico AI asks visitors to sign in first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Nico AI" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open Nico AI" }).click();
  await expect(page).toHaveURL(/\/nico-ai/);
  await expect(page.getByRole("heading", { name: "Nico AI" })).toBeVisible();
  await expect(page.getByPlaceholder("Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Forgot password" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  await page.goto("/nico-ai/admin");
  await expect(page).toHaveURL(/\/nico-ai\/?$/);
});
