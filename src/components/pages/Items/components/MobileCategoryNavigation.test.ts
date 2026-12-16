import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = fs.readFileSync(
  path.join(__dirname, "MobileCategoryNavigation.tsx"),
  "utf8",
);
const layoutSource = fs.readFileSync(
  path.join(__dirname, "ItemsLayout.tsx"),
  "utf8",
);
const navbarSource = fs.readFileSync(
  path.join(__dirname, "../../../layout/navbar/Navbar.tsx"),
  "utf8",
);
const itemsSource = fs.readFileSync(path.join(__dirname, "Items.tsx"), "utf8");

describe("MobileCategoryNavigation sticky positioning", () => {
  it("stays below the measured storefront navbar while the menu scrolls", () => {
    expect(source).toContain(
      "sticky top-[var(--storefront-sticky-offset,calc(4rem+env(safe-area-inset-top)))] z-30",
    );
    expect(source).toContain("max-w-full overflow-x-auto overscroll-x-contain");
    expect(source).toContain("lg:hidden");
    expect(layoutSource).not.toContain('<div className="lg:hidden">\n        <MobileCategoryTabs');
    expect(navbarSource).toContain("pt-[env(safe-area-inset-top)]");
    expect(navbarSource).toContain("data-storefront-navbar");
    expect(source).toContain('"--mobile-category-tabs-height"');
    expect(source).toContain("new ResizeObserver(updateCategoryTabsHeight)");
    expect(itemsSource).toContain(
      "var(--storefront-sticky-offset, 4rem) + var(--mobile-category-tabs-height, 4rem)",
    );
    expect(itemsSource).not.toContain('className="scroll-mt-32"');
    expect(source).not.toContain('className="sticky top-0 z-30');
  });

  it("never asks the browser to scroll the page when the active tab changes", () => {
    expect(source).not.toContain("scrollIntoView");
    expect(source).toContain("nav.scrollTo");
    expect(source).toContain("getHorizontalTabScrollLeft");
  });
});
