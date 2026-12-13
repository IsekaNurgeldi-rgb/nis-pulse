import { describe, expect, it } from "vitest";
import { completeTimes, dayFromLabel, findDayAxis, findPeriodAxis, gridToText, headerTimes, readCard, segmentRow, type Box, type Rgb } from "@/lib/schedule/grid";
import { matchSubjectName } from "@/lib/grades/parse";

const box = (text: string, x: number, y: number, w = 30, h = 30): Box => ({ text, x0: x, y0: y, x1: x + w, y1: y + h });

describe("timetable grid", () => {
  it("reads weekday labels, including OCR look-alikes", () => {
    expect(["Пн", "Вт", "Cp", "Чт", "IIт", "Дс", "Жм", "Mon", "Fri"].map(dayFromLabel)).toEqual([1, 2, 3, 4, 5, 1, 5, 1, 5]);
    expect(dayFromLabel("Bio")).toBeNull();
  });

  it("finds rows and lesson columns even with misread or missing anchors", () => {
    const words = [box("Пн", 20, 285), box("Вт", 20, 510), box("Cp", 20, 735), box("Чт", 20, 960), box("ПТ", 20, 1185)];
    const days = findDayAxis(words, 2000)!;
    expect(days.first).toBe(1);
    expect(days.last).toBe(5);
    expect(Math.round(days.step)).toBe(225);
    const head = [box("2.", 310, 140, 20), box("3.", 480, 140, 20), box("7.", 1165, 140, 20), box("10.", 1678, 140, 20), box("1030", 480, 170, 40)];
    const cols = findPeriodAxis(head, days)!;
    expect(cols.last).toBe(10);
    expect(Math.round(cols.step)).toBe(171);
  });

  it("joins a double lesson into one card and splits on colour or border", () => {
    const bio: Rgb = [127, 127, 184], kaz: Rgb = [143, 201, 201], white: Rgb = [255, 255, 255];
    expect(segmentRow([bio, bio, kaz, kaz, white], [false, false, false, false])).toEqual([{ from: 0, to: 1 }, { from: 2, to: 3 }]);
    expect(segmentRow([bio, bio], [true])).toEqual([{ from: 0, to: 0 }, { from: 1, to: 1 }]);
  });

  it("takes the room from the top line and the subject from the middle", () => {
    expect(readCard([{ text: "CHB-201", y: 0.1 }, { text: "Bio", y: 0.45 }, { text: "Teacher Name", y: 0.92 }])).toEqual({ subject: "Bio", room: "CHB-201" });
    expect(readCard([{ text: "T-302", y: 0.1 }, { text: "Boost your", y: 0.42 }, { text: "English", y: 0.52 }])).toEqual({ subject: "Boost your English", room: "T-302" });
    expect(readCard([{ text: "SportHall2", y: 0.1 }, { text: "PE", y: 0.45 }]).room).toBe("SportHall2");
  });

  it("parses header times and fills unreadable ones", () => {
    expect(headerTimes("13:55 - 14:35")).toEqual(["13:55", "14:35"]);
    expect(headerTimes("1440-1520")).toEqual(["14:40", "15:20"]);
    expect(headerTimes("1030-1050")).toBeNull();
    expect(headerTimes("830-90")).toEqual(["08:30", "09:10"]);
    const read = new Map<number, [string, string] | null>([[1, null], [2, ["09:20", "10:00"]], [3, null], [7, ["13:55", "14:35"]], [8, ["14:40", "15:20"]], [9, null]]);
    const t = completeTimes(read, [1, 2, 3, 7, 8, 9]);
    expect(t.get(2)).toEqual(["09:20", "10:00"]);
    expect(t.get(1)).toEqual(["08:35", "09:15"]);
    expect(t.get(3)).toEqual(["10:05", "10:45"]);
    expect(t.get(9)).toEqual(["15:25", "16:05"]);
  });

  it("turns cards into week text the parser understands, abbreviations included", () => {
    const text = gridToText([
      { weekday: 1, period: 1, subject: "Bio", room: "CHB-201", times: ["08:30", "09:10"] },
      { weekday: 1, period: 2, subject: "Bio", room: "CHB-201", times: null },
    ]);
    expect(text).toBe("Понедельник\n1. 08:30-09:10 Bio каб. CHB-201\n2. Bio каб. CHB-201");
    const subjects = ["biology", "physics", "world_history", "kazakhstan_history", "informatics", "english", "physical_education"].map((code) => ({ id: code, code, aliases: [], names: [] }));
    expect(["Bio", "Phys", "WH", "HKz", "CS", "Boost your English", "Workout", "PE"].map((s) => matchSubjectName(s, subjects))).toEqual(["biology", "physics", "world_history", "kazakhstan_history", "informatics", "english", "physical_education", "physical_education"]);
  });
});
