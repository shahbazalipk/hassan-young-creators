import { test, expect } from "@playwright/test";

test("Nico AI opens directly to chat and keeps admin protected", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Nico AI" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open Nico AI" }).click();
  await expect(page).toHaveURL(/\/nico-ai/);
  await expect(page.getByRole("heading", { name: "Hi, I’m Nico AI. How can I help you today?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Explain this simply" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New Chat" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Image" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Video" })).toBeVisible();
  await expect(page.getByText("Nico AI chat is not connected yet")).toHaveCount(0);
  await expect(page.getByText("turned off by the administrator")).toHaveCount(0);
  await expect(page.getByText("Server Offline")).toHaveCount(0);

  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  await page.goto("/nico-ai/admin");
  await expect(page).toHaveURL(/\/nico-ai\/?$/);
  await expect(page.getByRole("heading", { name: "Hi, I’m Nico AI. How can I help you today?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
});
