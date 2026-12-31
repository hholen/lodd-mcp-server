import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parsePeriod, getPreviousPeriod, dayRange, hostTimeZone } from "../dist/date-ranges.js";

// A period is two exact instants. A calendar day is the whole day in one
// named timezone (the machine's, unless another is given), so these tests
// name both the moment and the zone: the answers do not depend on where or
// when they run.
const OSLO = "Europe/Oslo";
const NOW = new Date("2026-12-19T10:30:00.000Z"); // 11:30 in Oslo
const iso = (range) => [range.start.toISOString(), range.end.toISOString()];

describe("parsePeriod", () => {
  test("today runs from the zone's midnight to now, by the hour", () => {
    const range = parsePeriod("today", NOW, OSLO);
    assert.deepEqual(iso(range), ["2026-12-18T23:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
    assert.equal(range.interval, "hour");
    assert.equal(range.timeZone, OSLO);
  });

  test("in UTC the same moment gives UTC's day", () => {
    assert.deepEqual(iso(parsePeriod("today", NOW, "UTC")), ["2026-12-19T00:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
  });

  test("yesterday is the whole of yesterday and ends before today starts", () => {
    const range = parsePeriod("yesterday", NOW, OSLO);
    assert.deepEqual(iso(range), ["2026-12-17T23:00:00.000Z", "2026-12-18T22:59:59.999Z"]);
    assert.equal(range.interval, "hour");
    // 2026-12-19 00:00:00 in Oslo belongs to exactly one day.
    assert.equal(range.end.getTime() + 1, parsePeriod("today", NOW, OSLO).start.getTime());
  });

  test("7d is the seven days before today and today so far", () => {
    const range = parsePeriod("7d", NOW, OSLO);
    assert.deepEqual(iso(range), ["2026-12-11T23:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
    assert.equal(range.interval, "day");
  });

  test("any number of days is a period, by the same rule", () => {
    assert.deepEqual(iso(parsePeriod("1d", NOW, OSLO)), ["2026-12-17T23:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
    assert.equal(parsePeriod("1d", NOW, OSLO).interval, "hour");
    assert.deepEqual(iso(parsePeriod("14d", NOW, OSLO)), ["2026-12-04T23:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
    assert.deepEqual(iso(parsePeriod("28d", NOW, OSLO)), ["2026-11-20T23:00:00.000Z", "2026-12-19T10:30:00.000Z"]);
    assert.equal(parsePeriod("90d", NOW, OSLO).interval, "day");
  });

  test("a range of dates is whole days in the zone", () => {
    const range = parsePeriod("2026-01-01..2026-01-31", NOW, OSLO);
    assert.deepEqual(iso(range), ["2025-12-31T23:00:00.000Z", "2026-01-31T22:59:59.999Z"]);
    assert.equal(range.interval, "day");
  });

  test("the day the clocks go back has 25 hours, the day they go forward 23", () => {
    const long = parsePeriod("2026-10-25..2026-10-25", NOW, OSLO);
    assert.deepEqual(iso(long), ["2026-10-24T22:00:00.000Z", "2026-10-25T22:59:59.999Z"]);
    const short = parsePeriod("2026-03-29..2026-03-29", NOW, OSLO);
    assert.deepEqual(iso(short), ["2026-03-28T23:00:00.000Z", "2026-03-29T21:59:59.999Z"]);
  });

  test("where midnight does not exist the day starts at the change", () => {
    // Santiago, 6 September 2026: 00:00 becomes 01:00.
    const range = parsePeriod("2026-09-06..2026-09-06", NOW, "America/Santiago");
    assert.deepEqual(iso(range), ["2026-09-06T04:00:00.000Z", "2026-09-07T02:59:59.999Z"]);
  });

  test("two days are read by the hour, three by the day", () => {
    assert.equal(parsePeriod("2026-04-01..2026-04-02", NOW, OSLO).interval, "hour");
    assert.equal(parsePeriod("2026-04-01..2026-04-03", NOW, OSLO).interval, "day");
  });

  // Counted in days, not in hours: the two days around the night the clocks
  // go back are 49 hours.
  test("two days are two days when one of them has 25 hours", () => {
    assert.equal(parsePeriod("2026-10-24..2026-10-25", NOW, OSLO).interval, "hour");
    assert.equal(parsePeriod("2026-10-25..2026-10-26", NOW, OSLO).interval, "hour");
    assert.equal(parsePeriod("2026-10-24..2026-10-26", NOW, OSLO).interval, "day");
    const mondayNoon = new Date("2026-10-26T11:00:00.000Z");
    assert.equal(parsePeriod("1d", mondayNoon, OSLO).interval, "hour");
    assert.equal(parsePeriod("2d", mondayNoon, OSLO).interval, "day");
  });

  // Samoa crossed the date line at the end of 29 December 2011: there was no
  // 30 December there. It was given a start after its end.
  test("a day the zone never had is refused", () => {
    assert.throws(() => parsePeriod("2011-12-30..2011-12-30", NOW, "Pacific/Apia"), /Invalid period/);
    const around = parsePeriod("2011-12-29..2011-12-31", NOW, "Pacific/Apia");
    assert.deepEqual(iso(around), ["2011-12-29T10:00:00.000Z", "2011-12-31T09:59:59.999Z"]);
  });

  test("a year is a year", () => {
    const range = parsePeriod("2025-05-01..2026-05-01", NOW, "UTC");
    assert.deepEqual(iso(range), ["2025-05-01T00:00:00.000Z", "2026-05-01T23:59:59.999Z"]);
  });

  test("a date that is not in the calendar is refused, not rolled over", () => {
    assert.throws(() => parsePeriod("2026-02-30..2026-03-02", NOW, OSLO), /Invalid period/);
    assert.throws(() => parsePeriod("2026-01-01..2026-13-01", NOW, OSLO), /Invalid period/);
  });

  test("anything else is refused", () => {
    for (const bad of ["invalid", "2026-01-01..abc", "", "7", "d", "-7d", "7.5d", "99999d", "7d ", "today..yesterday"]) {
      assert.throws(() => parsePeriod(bad, NOW, OSLO), /Invalid period/, JSON.stringify(bad));
    }
  });

  test("a range that ends before it starts is refused", () => {
    assert.throws(() => parsePeriod("2026-03-02..2026-03-01", NOW, OSLO), /Invalid period/);
  });

  test("without a zone it is the machine's", () => {
    const saved = process.env.TZ;
    try {
      process.env.TZ = "America/Los_Angeles";
      assert.equal(hostTimeZone(), "America/Los_Angeles");
      const range = parsePeriod("today", NOW);
      assert.equal(range.timeZone, "America/Los_Angeles");
      assert.equal(range.start.toISOString(), "2026-12-19T08:00:00.000Z");
    } finally {
      if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
    }
  });

  // A short name means one thing to JavaScript and another to the database
  // ("PST": Los Angeles with its summer time, or a fixed eight hours), so a
  // machine set to one reports in UTC.
  test("a machine whose zone is a short name without a place reports in UTC", () => {
    const saved = process.env.TZ;
    try {
      for (const zone of ["EST5EDT", "CET", "PST8PDT"]) {
        process.env.TZ = zone;
        const name = hostTimeZone();
        assert.ok(name === "UTC" || name.includes("/"), `${zone} gave ${name}`);
      }
      process.env.TZ = "UTC";
      assert.equal(hostTimeZone(), "UTC");
    } finally {
      if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
    }
  });
});

describe("getPreviousPeriod", () => {
  test("a period that ends now: the same length, ending just before it starts", () => {
    const range = parsePeriod("7d", NOW, OSLO);
    const prev = getPreviousPeriod(range);
    assert.equal(prev.end.getTime(), range.start.getTime() - 1);
    assert.equal(prev.end.getTime() - prev.start.getTime(), range.end.getTime() - range.start.getTime());
    assert.equal(prev.interval, "day");
    assert.equal(prev.timeZone, OSLO);
  });

  test("whole days: the same number of whole days before", () => {
    const prev = getPreviousPeriod(parsePeriod("2026-04-08..2026-04-14", NOW, OSLO));
    assert.deepEqual(iso(prev), ["2026-03-31T22:00:00.000Z", "2026-04-07T21:59:59.999Z"]);
  });

  test("the day before yesterday, also when it had 25 hours", () => {
    const afterChange = new Date("2026-10-27T10:00:00.000Z");
    const prev = getPreviousPeriod(parsePeriod("yesterday", afterChange, OSLO));
    assert.deepEqual(iso(prev), ["2026-10-24T22:00:00.000Z", "2026-10-25T22:59:59.999Z"]);
  });

  test("today so far is compared with the same length of time before midnight", () => {
    const prev = getPreviousPeriod(parsePeriod("today", NOW, OSLO));
    assert.deepEqual(iso(prev), ["2026-12-18T11:29:59.999Z", "2026-12-18T22:59:59.999Z"]);
    assert.equal(prev.interval, "hour");
  });
});

describe("dayRange", () => {
  test("the instants of a run of days in a zone", () => {
    const range = dayRange("2026-11-01", "2026-11-28", "America/Los_Angeles");
    // 1 November 2026: Pacific time goes back that night, so the day starts at 07:00 UTC.
    assert.deepEqual(iso(range), ["2026-11-01T07:00:00.000Z", "2026-11-29T07:59:59.999Z"]);
  });

  test("a day the zone never had is null", () => {
    assert.equal(dayRange("2011-12-30", "2011-12-30", "Pacific/Apia"), null);
  });

  test("a day that is not one is null", () => {
    assert.equal(dayRange("2026-02-30", "2026-03-01", "UTC"), null);
    assert.equal(dayRange("nope", "2026-03-01", "UTC"), null);
  });
});
