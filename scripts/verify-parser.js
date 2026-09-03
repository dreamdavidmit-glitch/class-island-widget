const assert = require("node:assert/strict");
const { parseScheduleFromOcr, detectDay, cleanCourseText } = require("../src/shared/schedule-parser");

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

console.log("Schedule parser checks passed.");
