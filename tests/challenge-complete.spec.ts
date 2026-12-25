import { test, expect } from "@playwright/test";

async function completeChallengeFlow(page: import("@playwright/test").Page) {
  await page.goto("/#challenges");
  const welcome = page.getByRole("button", { name: "Enter the website" });
  if (await welcome.isVisible().catch(() => false)) {
    await welcome.click();
  }

  await expect(page.getByText("Set Challenges")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Set Challenges" })).toHaveCount(0);

  const card = page.locator(".weekly-challenge-card").first();
  await expect(card).toBeVisible();
  const title = await card.locator("h3").innerText();
  await card.getByRole("button", { name: "I Complete This" }).click();

  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  await expect(modal.getByLabel("Nickname")).toBeVisible();
  await expect(modal.getByLabel("What did you try?")).toHaveCount(1);
  await expect(modal.getByLabel("Why did you try it?")).toBeVisible();
  await expect(modal.getByRole("button", { name: "Submit Challenge" })).toBeVisible();
  await expect(modal.getByRole("button", { name: "Cancel" })).toBeVisible();

  await modal.getByLabel("Nickname").fill("Star Kid");
  await expect(modal.getByLabel("What did you try?")).toHaveCount(1);
  await expect(page.getByLabel("What did you try?")).toHaveCount(1);
  await modal.getByLabel("What did you try?").fill("I drew a paper rocket");
  await modal.getByLabel("Why did you try it?").fill("I wanted to practice drawing");
  await expect(modal.getByLabel("Nickname")).toHaveValue("Star Kid");
  await expect(modal.getByLabel("What did you try?")).toHaveValue("I drew a paper rocket");
  await expect(modal.getByLabel("Why did you try it?")).toHaveValue("I wanted to practice drawing");

  await modal.getByRole("button", { name: "Submit Challenge" }).click();
  await expect(page.getByText("Your submission has been sent to the admin for approval.")).toBeVisible();
  await expect(card).toBeVisible();
  await expect(card.locator("h3")).toHaveText(title);
  await expect(page.getByRole("heading", { name: "My Goals" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Weekly Creative Challenges" })).toBeVisible();
}

test("challenge submit modal works on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await completeChallengeFlow(page);
});

test("challenge submit modal works on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await completeChallengeFlow(page);
});
