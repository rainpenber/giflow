import { describe, expect, it } from "vitest";
import {
  isExcludedBangumiOrCheese,
  isSupportedPage,
  matchesVideoUrls,
} from "./page-match";

describe("page-match", () => {
  it("matches /video/", () => {
    expect(matchesVideoUrls("https://www.bilibili.com/video/BV1xx411c7mD")).toBe(true);
    expect(matchesVideoUrls("https://www.bilibili.com/video/BV1xx411c7mD?p=2&t=1")).toBe(
      true,
    );
  });

  it("matches festival / list / medialist", () => {
    expect(matchesVideoUrls("https://www.bilibili.com/festival/foo")).toBe(true);
    expect(matchesVideoUrls("https://www.bilibili.com/list/watchlater")).toBe(true);
    expect(matchesVideoUrls("https://www.bilibili.com/list/ml123")).toBe(true);
    expect(matchesVideoUrls("https://www.bilibili.com/medialist/play/watchlater")).toBe(
      true,
    );
  });

  it("excludes bangumi and cheese", () => {
    expect(isExcludedBangumiOrCheese("https://www.bilibili.com/bangumi/play/ss1")).toBe(
      true,
    );
    expect(matchesVideoUrls("https://www.bilibili.com/bangumi/play/ss1")).toBe(false);
    expect(matchesVideoUrls("https://www.bilibili.com/cheese/play/ep1")).toBe(false);
  });

  it("rejects homepage", () => {
    expect(matchesVideoUrls("https://www.bilibili.com/")).toBe(false);
  });

  it("isSupportedPage requires progress", () => {
    const url = "https://www.bilibili.com/video/BV1xx411c7mD";
    expect(isSupportedPage(url, () => null)).toBe(false);
    expect(isSupportedPage(url, () => 12.3)).toBe(true);
    expect(isSupportedPage("https://www.bilibili.com/", () => 1)).toBe(false);
    expect(isSupportedPage("https://www.bilibili.com/bangumi/play/ss1", () => 1)).toBe(
      false,
    );
  });
});
