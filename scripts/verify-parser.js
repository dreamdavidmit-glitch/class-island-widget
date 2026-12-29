const assert = require("node:assert/strict");
const { parseScheduleFromOcr, detectDay, cleanCourseText, findTimeRanges, normalizeWords } = require("../src/shared/schedule-parser");

function word(text, cx, cy, width = 46, height = 22) {
  return { text, confidence: 92, bbox: { x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 } };
}

const words = [
  word("周一", 200, 45), word("周二", 300, 45), word("周三", 400, 45), word("周四", 500, 45), word("周五", 600, 45),
  word("第1节", 85, 110), word("第2节", 85, 180),
  word("高等数学", 200, 110, 82), word("大学英语", 400, 110, 82), word("计算机基础", 300, 180, 96)
];

const result = parseScheduleFromOcr({ words });
assert.equal(result.courses.length, 3);
assert.ok(result.courses.some((course) => course.dayOfWeek === 1 && course.name === "高等数学" && course.startTime === "08:00"));
assert.ok(result.courses.some((course) => course.dayOfWeek === 3 && course.name === "大学英语"));
assert.ok(result.courses.some((course) => course.dayOfWeek === 2 && course.name === "计算机基础" && course.startTime === "08:55"));
assert.equal(detectDay("星期五"), 5);
assert.equal(detectDay("Monday"), 1);
assert.equal(detectDay("FRIDAY"), 5);
assert.equal(cleanCourseText("第3节 线性代数 10:00"), "线性代数");

const fallback = parseScheduleFromOcr({ text: "周一 第1节 高等数学\n周三 第2节 大学英语" });
assert.equal(fallback.courses.length, 2);

const timeGridWords = [];
const columnStarts = [120, 400, 680, 960, 1240];
for (const x of columnStarts) {
  timeGridWords.push(
    word("Pre-Calculus", x + 55, 100, 110),
    word("11", x + 128, 100, 24),
    word("Li,", x + 16, 125, 30),
    word("Jiaxi", x + 56, 125, 42),
    word("Kathy", x + 104, 125, 44),
    word("114", x + 17, 150, 32),
    word("08:00", x + 25, 175, 50),
    word("09:05", x + 94, 175, 50),
    word("English", x + 36, 260, 70),
    word("10", x + 82, 260, 24),
    word("Linton,", x + 30, 285, 58),
    word("Mathew", x + 85, 285, 52),
    word("306", x + 17, 310, 32),
    word("09:15", x + 25, 335, 50),
    word("10:20", x + 94, 335, 50)
  );
}
const timeGrid = parseScheduleFromOcr({ words: timeGridWords });
assert.equal(timeGrid.diagnostics.parserMode, "exact-time-grid");
assert.equal(timeGrid.courses.length, 10);
assert.ok(timeGrid.courses.some((course) => course.dayOfWeek === 1 && course.name === "Pre-Calculus 11" && course.startTime === "08:00" && course.endTime === "09:05"));
assert.ok(timeGrid.courses.some((course) => course.dayOfWeek === 5 && course.name === "English 10" && course.startTime === "09:15" && course.endTime === "10:20"));

// One Tesseract pass can split the first range into words and leave the
// second one as a single word. Headers must not become first-row titles.
const mixedGrid = [];
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const morning = ["English", "Physics", "History", "Math", "Biology"];
const late = ["Math", "Art", "English", "Music", "Science"];
for (const [index, day] of weekdays.entries()) {
  const x = 182 + 380 * index;
  mixedGrid.push(
    word(day, x, 55, 140, 38),
    word(morning[index], x, 168, 122, 38),
    word("08:00", x - 63, 228, 93, 28), word("-", x, 230, 10, 4), word("09:05", x + 63, 228, 92, 28),
    word(late[index], x, 351, 100, 30), word("09:15-10:20", x, 413, 219, 28)
  );
}
const fields = (course) => [course.dayOfWeek, course.name, course.startTime, course.endTime];
const expectedGrid = weekdays.flatMap((_, index) => [
  [index + 1, morning[index], "08:00", "09:05"],
  [index + 1, late[index], "09:15", "10:20"]
]);
const mixed = parseScheduleFromOcr({ words: mixedGrid });
assert.deepEqual(mixed.courses.map(fields), expectedGrid);
assert.equal(mixed.diagnostics.timeRangeCount, 10);

// A sparse timetable is not a reason to discard times for a weekday.
const sparse = parseScheduleFromOcr({ words: mixedGrid.slice(0, -2) });
assert.deepEqual(sparse.courses.map(fields), expectedGrid.slice(0, -1));
const singleClass = [
  word("Monday", 150, 40), word("Tuesday", 450, 40),
  word("History", 150, 130), word("11:15–12:30", 150, 170)
];
assert.deepEqual(parseScheduleFromOcr({ words: singleClass }).courses.map(fields), [
  [1, "History", "11:15", "12:30"]
]);
assert.deepEqual(parseScheduleFromOcr({ words: [
  ...singleClass, word("English", 423, 130), word("10", 481, 130)
] }).courses.map(fields), [
  [1, "History", "11:15", "12:30"], [2, "English 10", "08:00", "08:45"]
]);
assert.deepEqual(findTimeRanges(normalizeWords([
  word("09:15–08:10", 80, 30), word("25:00–26:30", 80, 90)
]), 20), []);

// OCR commonly gives overlapping boxes for 星期 + 一 and for separate Han
// characters. Joining a fixed three-token window would cross columns.
const splitChinese = parseScheduleFromOcr({ words: [
  word("星期", 182, 52, 114, 35), word("一", 230, 59, 25, 55),
  word("星期", 562, 52, 114, 35), word("二", 608, 56, 26, 49),
  word("化", 182, 166, 74, 36), word("学", 208, 169, 26, 50),
  word("08:00", 117, 228, 97, 31), word("09:05", 249, 228, 97, 31),
  word("地", 562, 166, 74, 36), word("理", 588, 169, 26, 50),
  word("08:00", 497, 228, 97, 31), word("09:05", 629, 228, 97, 31)
] });
assert.deepEqual(splitChinese.courses.map(fields), [
  [1, "化学", "08:00", "09:05"], [2, "地理", "08:00", "09:05"]
]);

const sundayFirst = parseScheduleFromOcr({ words: [
  word("Sunday", 170, 40), word("Monday", 410, 40),
  word("Art", 170, 100), word("09:10-10:00", 170, 144),
  word("Music", 410, 100), word("11:15-11:45", 410, 144)
] });
assert.deepEqual(sundayFirst.courses.map(fields), [
  [0, "Art", "09:10", "10:00"], [1, "Music", "11:15", "11:45"]
]);

const axis = parseScheduleFromOcr({ words: [
  word("周一", 260, 36), word("周二", 480, 36),
  word("8：10–9：05", 74, 100, 124), word("数学", 260, 100), word("历史", 480, 100),
  word("09:30", 35, 172), word("-", 73, 172, 8), word("10:25", 108, 172), word("数学", 260, 172)
] });
assert.deepEqual(axis.courses.map(fields), [
  [1, "数学", "08:10", "09:05"], [1, "数学", "09:30", "10:25"], [2, "历史", "08:10", "09:05"]
]);

const scaled = parseScheduleFromOcr({ words: [
  word("Monday", 550, 88, 240, 62), word("Tuesday", 1210, 88, 240, 62),
  word("08:00–09:05", 165, 300, 285, 56), word("09:15–10:20", 165, 530, 285, 56),
  word("English", 522, 308, 216, 65), word("10", 696, 294, 65, 55)
] });
assert.deepEqual(scaled.courses.map(fields), [[1, "English 10", "08:00", "09:05"]]);

const separated = parseScheduleFromOcr({ words: [
  word("周一", 210, 40), word("周二", 380, 40),
  word("第1节", 64, 100), word("历史", 210, 100),
  word("第2节", 64, 180), word("数学", 380, 180),
  word("第3节", 64, 260), word("历史", 210, 260)
] });
assert.deepEqual(separated.courses.filter((course) => course.dayOfWeek === 1).map(fields), [
  [1, "历史", "08:00", "08:45"], [1, "历史", "10:00", "10:45"]
]);

const textOnly = parseScheduleFromOcr({ text: "Monday 9:15–10:20 English 10\n周二 13:20-14:00 数学" });
assert.deepEqual(textOnly.courses.map(fields), [
  [1, "English 10", "09:15", "10:20"], [2, "数学", "13:20", "14:00"]
]);
console.log("Schedule parser checks passed: period grid, exact times, mixed OCR tokens, sparse columns, time axis and text.");
