import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

test("Niko AI visitor and admin flows", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Niko AI" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open Niko AI" }).click();
  await expect(page).toHaveURL(/\/niko-ai/);
  await expect(page.getByRole("heading", { name: "Welcome to Niko AI" })).toBeVisible();
  await expect(
    page.getByText("Chat, create images, edit videos, and bring your ideas to life.")
  ).toBeVisible();

  await page.getByRole("button", { name: "New Chat" }).click();
  await page.getByPlaceholder("Ask Niko anything friendly and creative…").fill("Hello Niko");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Niko AI chat is not connected yet")).toBeVisible();

  const imagePath = path.join("/tmp/niko-fixtures/sample.png");
  const docPath = path.join("/tmp/niko-fixtures/notes.txt");
  const videoPath = path.join("/tmp/niko-fixtures/clip.mp4");
  test.skip(!fs.existsSync(imagePath) || !fs.existsSync(videoPath), "fixtures missing");

  await page.getByRole("button", { name: "Attach" }).click();
  await page.locator('input[type="file"]').setInputFiles(imagePath);
  await expect(page.getByText("sample.png uploaded.")).toBeVisible();

  await page.getByRole("button", { name: "Attach" }).click();
  await page.locator('input[type="file"]').setInputFiles(docPath);
  await expect(page.getByText("notes.txt uploaded.")).toBeVisible();

  await page.getByRole("button", { name: "Attach" }).click();
  await page.locator('input[type="file"]').setInputFiles(videoPath);
  await expect(page.getByText("clip.mp4 uploaded.")).toBeVisible();

  await page.getByRole("button", { name: "Create" }).click();
  await page.getByLabel("Prompt").fill("A friendly robot reading a book");
  await page.getByRole("button", { name: "Generate image" }).click();
  await expect(page.getByText("Image generation is not connected yet")).toBeVisible();
  await page.getByLabel("Choose a file from Library").selectOption({ label: "video: clip.mp4" });
  await page.getByRole("button", { name: "Trim 3s" }).click();
  await expect(page.getByText("Done.")).toBeVisible({ timeout: 20000 });

  await page.getByRole("button", { name: "Library" }).click();
  await expect(page.getByRole("heading", { name: "Library", level: 2 })).toBeVisible();
  await expect(page.getByText("sample.png")).toBeVisible();
  const download = page.getByRole("link", { name: "Download" }).first();
  await expect(download).toBeVisible();

  await page.goto("/niko-ai/admin");
  await expect(page).toHaveURL(/\/admin\/login/);

  const email = process.env.ADMIN_EMAIL || "";
  const password = process.env.ADMIN_PASSWORD || "";
  test.skip(!email || !password, "admin env missing");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page.getByRole("heading", { name: "Niko AI Admin" })).toBeVisible();
});
