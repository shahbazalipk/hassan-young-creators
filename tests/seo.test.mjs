import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BRAND_DOMAIN, BRAND_HOST } from "../lib/brand.ts";

test("canonical brand URL stays on the original Hassaan host", () => {
  assert.equal(BRAND_HOST, "hassaan.meetshahbaz.pk");
  assert.equal(BRAND_DOMAIN, "https://hassaan.meetshahbaz.pk");
});

test("robots.txt points crawlers at the original sitemap and host", () => {
  const source = readFileSync(new URL("../app/robots.ts", import.meta.url), "utf8");
  assert.match(source, /host:\s*BRAND_HOST/);
  assert.match(source, /sitemap:\s*`\$\{BRAND_DOMAIN\}\/sitemap\.xml`/);
  assert.match(source, /"\/admin"/);
  assert.match(source, /"\/login"/);
  assert.doesNotMatch(source, /host:\s*BRAND_DOMAIN/);
});

test("sitemap lists only original-domain public pages", () => {
  const source = readFileSync(new URL("../app/sitemap.ts", import.meta.url), "utf8");
  assert.match(source, /url:\s*BRAND_DOMAIN/);
  assert.match(source, /\$\{BRAND_DOMAIN\}\/fun-quiz/);
  assert.doesNotMatch(source, /nico-ai|niko-ai|neko-ai/);
  assert.match(source, /\$\{BRAND_DOMAIN\}\/kidmind-ai/);
  assert.match(source, /\$\{BRAND_DOMAIN\}\/flash-cards/);
  assert.doesNotMatch(source, /welcome|finland|login/i);
});

test("root layout does not force every page onto the homepage canonical", () => {
  const source = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /canonical:\s*"\/"/);
  assert.match(source, /BRAND_DOMAIN/);
  assert.doesNotMatch(source, /Finland/i);
});
