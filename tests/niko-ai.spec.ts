import { test, expect } from "@playwright/test";

test("Neko AI opens directly to chat and keeps admin protected", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Neko AI" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open Neko AI" }).click();
  await expect(page).toHaveURL(/\/neko-ai/);
  await expect(page.getByRole("heading", { name: "What can I help with?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New Chat" })).toBeVisible();
  await expect(page.getByPlaceholder("Message Neko AI")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add attachment" })).toBeVisible();

  await expect(page.getByText("Neko AI chat is not connected yet")).toHaveCount(0);
  await expect(page.getByText("turned off by the administrator")).toHaveCount(0);
  await expect(page.getByText("Server Offline")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Image tools" })).toHaveCount(0);

  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  await page.goto("/neko-ai/admin");
  await expect(page).toHaveURL(/\/neko-ai\/?$/);
  await expect(page.getByRole("heading", { name: "What can I help with?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
});
