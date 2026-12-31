import { describe, expect, it } from "vitest";

import { resolveResourceIcon, resourceTypeIcon } from "@/domains/catalog/resourceTypes";

describe("resolveResourceIcon", () => {
  it("returns valid permissive custom visual_icon values verbatim", () => {
    expect(
      resolveResourceIcon({ resource_type: "vocabulary", visual_icon: "lucide:plane" }),
    ).toBe("lucide:plane");
    expect(
      resolveResourceIcon({
        resource_type: "recipe",
        visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
      }),
    ).toBe("fluent-emoji-flat:shallow-pan-of-food");
  });

  it("falls back to resourceTypeIcon when visual_icon is missing, empty, malformed, or uses a disallowed prefix", () => {
    const invalidIcons = [null, undefined, "", "lucide:-bad", "not-an-icon", "mdi:airplane", "twemoji:airplane"];

    for (const visual_icon of invalidIcons) {
      expect(resolveResourceIcon({ resource_type: "vocabulary", visual_icon })).toBe(
        resourceTypeIcon("vocabulary"),
      );
      expect(resolveResourceIcon({ resource_type: "song", visual_icon })).toBe("lucide:music");
    }
  });

  it("falls back to lucide:file-text for unknown resource_type when visual_icon is missing or invalid", () => {
    expect(resolveResourceIcon({ resource_type: "unknown_type" })).toBe("lucide:file-text");
    expect(
      resolveResourceIcon({ resource_type: "unknown_type", visual_icon: "mdi:airplane" }),
    ).toBe("lucide:file-text");
  });
});
