/* Hero slides schema (t158u). Run: node --test shared/siteContent.test.js */
import test from "node:test";
import assert from "node:assert/strict";
import {
  activeHeroSlides, activeTrustItems, cleanObjectPosition, emptyContent, emptyListItem,
  isActiveItem, isBlankListItem, sectionFor, validateContent, safeLink,
} from "./siteContent.js";

test("hero slides keep Inactive items and drop fully empty ones", () => {
  const { errors, content } = validateContent("home.hero", {
    slides: [
      { headline: "Trek the Sahyadris", accent: "this weekend", image: "https://cdn.example.test/site-images/hero/a.jpg", active: "false" },
      { headline: "", image: "", active: "true" },
    ],
  });
  assert.equal(Object.keys(errors).length, 0);
  assert.equal(content.slides.length, 1);
  assert.equal(content.slides[0].active, "false");
  assert.equal(content.slides[0].headline, "Trek the Sahyadris");
  assert.deepEqual(activeHeroSlides(content.slides), []);
  assert.equal(isActiveItem({}), true);
  assert.equal(isActiveItem({ active: "false" }), false);
});

test("hero photo fields reject data: URLs so site_content never stores base64", () => {
  const { errors, content } = validateContent("home.hero", {
    slides: [{ headline: "Hi", image: "data:image/jpeg;base64,/9j/xxxx" }],
  });
  assert.ok(errors["slides.0.image"]);
  assert.equal(content.slides[0].image, "");
  assert.equal(safeLink("data:image/jpeg;base64,xx").ok, false);
});

test("hero photo accepts a site-images https URL and a site path", () => {
  const { errors, content } = validateContent("home.hero", {
    slides: [
      { headline: "A", image: "https://cdn.example.test/site-images/hero/slide-20261204-abc.jpg", imageMobile: "/TrekImages/mumbaitrek.png", objectPosition: "50% 40%", alt: "A misty Sahyadri fort" },
    ],
  });
  assert.equal(Object.keys(errors).length, 0);
  assert.match(content.slides[0].image, /site-images\/hero\//);
  assert.equal(content.slides[0].objectPosition, "50% 40%");
  assert.equal(content.slides[0].alt, "A misty Sahyadri fort");
});

test("object-position is cleaned and invalid values are rejected", () => {
  assert.equal(cleanObjectPosition(""), "center");
  assert.equal(cleanObjectPosition("center top"), "center top");
  assert.equal(cleanObjectPosition("80% 20%"), "80% 20%");
  assert.equal(cleanObjectPosition("150% 10%"), "");
  const { errors, content } = validateContent("home.hero", { objectPosition: "bottom left", slides: [] });
  assert.equal(content.objectPosition, "bottom left");
  const bad = validateContent("home.hero", { objectPosition: "left 10px", image: "https://cdn.example.test/site-images/x.jpg" });
  assert.ok(bad.errors.objectPosition);
  assert.equal(bad.content.objectPosition, "center");
});

test("emptyListItem starts Active and is treated as blank until filled", () => {
  const fields = sectionFor("home.hero").list.fields;
  const item = emptyListItem(fields);
  assert.equal(item.active, "true");
  assert.equal(item.headline, "");
  assert.equal(isBlankListItem(item, fields), true);
  assert.equal(isBlankListItem({ ...item, headline: "Go" }, fields), false);
});

test("trust chips: Inactive items stay in the draft and are hidden on the site", () => {
  const { content } = validateContent("home.heroTrust", {
    items: [
      { icon: "✅", text: "MTDC registered", active: "true" },
      { icon: "📸", text: "Old handle", active: "false" },
    ],
  });
  assert.equal(content.items.length, 2);
  assert.deepEqual(activeTrustItems(content.items).map((x) => x.text), ["MTDC registered"]);
});

test("empty hero draft is still saveable", () => {
  const { errors, content } = validateContent("home.hero", emptyContent("home.hero"));
  assert.equal(Object.keys(errors).length, 0);
  assert.deepEqual(content.slides, []);
});
