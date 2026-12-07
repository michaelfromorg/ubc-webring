import { describe, expect, it } from "vitest";
import websitesCsv from "../data/websites.csv?raw";
import {
  fitView,
  focusView,
  layoutNetwork,
  type NetworkLayout,
} from "./network-layout";
import { parseWebsitesCsv } from "./websites-csv";
import { domain, type Website } from "./websites";

function site(overrides: Partial<Website> = {}): Website {
  return {
    name: "Ada Lovelace",
    year: "2025",
    website: "https://ada.dev",
    ...overrides,
  };
}

function sitesFor(years: string[], perYear: number): Website[] {
  return years.flatMap((year) =>
    Array.from({ length: perYear }, (_, i) =>
      site({ year, website: `https://student-${year}-${i}.example.dev` }),
    ),
  );
}

type Box = { label: string; left: number; right: number; top: number; bottom: number };

// Approximates the rendered label boxes: hubs are 22px bold years with 4px
// padding; nodes are 10px text capped at 150px wide (see index.css).
function labelBoxes(layout: NetworkLayout): Box[] {
  const box = (label: string, x: number, y: number, w: number, h: number) => ({
    label,
    left: x - w / 2,
    right: x + w / 2,
    top: y - h / 2,
    bottom: y + h / 2,
  });

  return layout.groups.flatMap((group) => [
    box(group.year, group.hub.x, group.hub.y, 64, 30),
    ...group.sites.map(({ site, point }) => {
      const text = domain(site.website);
      return box(text, point.x, point.y, Math.min(150, text.length * 6.5), 12);
    }),
  ]);
}

function overlaps(boxes: Box[]) {
  const pairs: string[] = [];
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
        pairs.push(`${a.label} <-> ${b.label}`);
      }
    }),
  );
  return pairs;
}

function outOfBounds(layout: NetworkLayout) {
  return labelBoxes(layout)
    .filter(
      (b) => b.left < 0 || b.top < 0 || b.right > layout.width || b.bottom > layout.height,
    )
    .map((b) => b.label);
}

const realSites = parseWebsitesCsv(websitesCsv);

describe("layoutNetwork", () => {
  it("creates one hub per year, newest first", () => {
    const sites = [
      site({ year: "2023", website: "https://a.dev" }),
      site({ year: "2029", website: "https://b.dev" }),
      site({ year: "2026", website: "https://c.dev" }),
      site({ year: "2029", website: "https://d.dev" }),
    ];

    const layout = layoutNetwork(sites, "landscape");

    expect(layout.groups.map((g) => g.year)).toEqual(["2029", "2026", "2023"]);
  });

  it("places every site exactly once", () => {
    const layout = layoutNetwork(realSites, "landscape");

    expect(layout.groups.flatMap((g) => g.sites).length).toBe(realSites.length);
  });

  it("connects each site to its own year's hub", () => {
    const layout = layoutNetwork(sitesFor(["2028", "2027"], 3), "landscape");

    const mismatched = layout.groups.flatMap((g) =>
      g.sites.filter((s) => s.hub !== g.hub || s.site.year !== g.year),
    );
    expect(mismatched).toEqual([]);
  });

  it("keeps the real webring's labels from overlapping in landscape", () => {
    expect(overlaps(labelBoxes(layoutNetwork(realSites, "landscape")))).toEqual([]);
  });

  it("keeps the real webring's labels from overlapping in portrait", () => {
    expect(overlaps(labelBoxes(layoutNetwork(realSites, "portrait")))).toEqual([]);
  });

  it("keeps labels apart for 12 years of 12 sites each", () => {
    const years = Array.from({ length: 12 }, (_, i) => String(2020 + i));

    const layout = layoutNetwork(sitesFor(years, 12), "landscape");

    expect(overlaps(labelBoxes(layout))).toEqual([]);
  });

  it("keeps labels apart in a portrait column of 12-site years", () => {
    const years = Array.from({ length: 6 }, (_, i) => String(2020 + i));

    const layout = layoutNetwork(sitesFor(years, 12), "portrait");

    expect(overlaps(labelBoxes(layout))).toEqual([]);
  });

  it("sizes the canvas to contain every label in landscape", () => {
    expect(outOfBounds(layoutNetwork(realSites, "landscape"))).toEqual([]);
  });

  it("sizes the canvas to contain every label in portrait", () => {
    expect(outOfBounds(layoutNetwork(realSites, "portrait"))).toEqual([]);
  });

  it("stacks portrait hubs in a single column", () => {
    const layout = layoutNetwork(sitesFor(["2026", "2025", "2024"], 1), "portrait");

    expect(new Set(layout.groups.map((g) => g.hub.x)).size).toBe(1);
  });
});

describe("fitView", () => {
  it("scales a large canvas down and centres it", () => {
    const view = fitView({ width: 1000, height: 500 }, { width: 2000, height: 800 }, 0.3);

    expect(view).toEqual({ scale: 0.5, x: 0, y: 50 });
  });

  it("does not zoom a small canvas past 100%", () => {
    const view = fitView({ width: 1000, height: 800 }, { width: 600, height: 400 }, 0.3);

    expect(view).toEqual({ scale: 1, x: 200, y: 200 });
  });

  it("fits the width of a tall canvas and starts at the top", () => {
    const view = fitView({ width: 400, height: 800 }, { width: 500, height: 2400 }, 0.6);

    expect(view).toEqual({ scale: 0.8, x: 0, y: 0 });
  });

  it("never shrinks below the minimum scale, even for a wide canvas", () => {
    const view = fitView({ width: 400, height: 800 }, { width: 1000, height: 2400 }, 0.6);

    expect(view).toEqual({ scale: 0.6, x: -100, y: 0 });
  });
});

describe("focusView", () => {
  it("keeps the fitted view when there is nothing to focus", () => {
    const view = focusView({ width: 400, height: 800 }, { width: 400, height: 2000 }, [], 0.6);

    expect(view).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("keeps the fitted view when every match is already on screen", () => {
    const view = focusView(
      { width: 1000, height: 600 },
      { width: 1000, height: 600 },
      [{ x: 500, y: 300 }],
      0.6,
    );

    expect(view).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("pans to centre matches below the fold, keeping the scale", () => {
    const view = focusView(
      { width: 400, height: 800 },
      { width: 400, height: 2000 },
      [
        { x: 150, y: 1500 },
        { x: 250, y: 1600 },
      ],
      0.6,
    );

    expect(view).toEqual({ scale: 1, x: 0, y: -1150 });
  });

  it("starts at the topmost match when matches are taller than the screen", () => {
    const view = focusView(
      { width: 400, height: 800 },
      { width: 400, height: 3000 },
      [
        { x: 200, y: 1000 },
        { x: 200, y: 2500 },
      ],
      0.6,
    );

    expect(view).toEqual({ scale: 1, x: 0, y: -920 });
  });
});
