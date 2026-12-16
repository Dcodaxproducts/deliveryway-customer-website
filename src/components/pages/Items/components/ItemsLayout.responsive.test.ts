import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const itemsLayoutSource = readFileSync(
  new URL("./ItemsLayout.tsx", import.meta.url),
  "utf8",
);

describe("ItemsLayout responsive deals surface", () => {
  it("renders one shared deals section outside viewport-specific markup", () => {
    expect(itemsLayoutSource.match(/<CustomerDealsSection/g)).toHaveLength(1);
    expect(itemsLayoutSource.match(/<section id="deals">/g)).toHaveLength(1);
    expect(itemsLayoutSource).not.toMatch(/if \(isMobileItemsViewport\) \{\s+return/);
  });

  it("keeps mobile and desktop navigation responsive without hiding the shared content", () => {
    expect(itemsLayoutSource).not.toContain(
      '<div className="lg:hidden">\n        <MobileCategoryTabs',
    );
    expect(itemsLayoutSource).toContain("<MobileCategoryTabs");
    expect(itemsLayoutSource).toContain(
      'className="hidden min-w-0 shrink-0 lg:sticky',
    );
    expect(itemsLayoutSource).toContain(
      'className="min-w-0 flex-1 pt-5 lg:pt-0"',
    );
  });
});
