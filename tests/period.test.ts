import { describe, expect, it } from "vitest";
import { isoWeek, periodKey } from "@/lib/period";

const TZ = "Europe/Minsk"; // UTC+3

describe("periodKey", () => {
  it("день считается по часовому поясу семьи", () => {
    // 22:30 UTC 17 декабря = 01:30 18 декабря в Минске
    expect(periodKey("daily", new Date("2026-12-17T22:30:00Z"), TZ)).toBe("d:2026-12-18");
    expect(periodKey("daily", new Date("2026-12-17T20:59:00Z"), TZ)).toBe("d:2026-12-17");
  });

  it("неделя — ISO, с понедельника", () => {
    // Воскресенье 20.12.2026 и понедельник 21.12.2026 (по Минску)
    expect(periodKey("weekly", new Date("2026-12-20T12:00:00Z"), TZ)).toBe("w:2026-W51");
    expect(periodKey("weekly", new Date("2026-12-20T21:30:00Z"), TZ)).toBe("w:2026-W52");
  });

  it("разово и без ограничений", () => {
    expect(periodKey("once", new Date(), TZ)).toBe("once");
    expect(periodKey("unlimited", new Date(), TZ)).toBeNull();
  });
});

describe("isoWeek", () => {
  it("граница года", () => {
    expect(isoWeek(2027, 1, 1)).toEqual({ year: 2026, week: 53 });
    expect(isoWeek(2025, 12, 29)).toEqual({ year: 2026, week: 1 });
  });
});
