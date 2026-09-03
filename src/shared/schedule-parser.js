const { DEFAULT_PERIODS } = require("./default-periods");

const DAY_PATTERNS = [
  /(?:(?:星期|周)[日天7七]|\bsun(?:day)?\b)/i,
  /(?:(?:星期|周)[一1]|\bmon(?:day)?\b)/i,
  /(?:(?:星期|周)[二2]|\btue(?:sday)?\b)/i,
  /(?:(?:星期|周)[三3]|\bwed(?:nesday)?\b)/i,
  /(?:(?:星期|周)[四4]|\bthu(?:rsday)?\b)/i,
  /(?:(?:星期|周)[五5]|\bfri(?:day)?\b)/i,
  /(?:(?:星期|周)[六6]|\bsat(?:urday)?\b)/i
];

const NOISE_PATTERN = /^(课程表|课表|时间|节次|上午|下午|晚上|教师|教室|地点|星期|周次|备注|第?\d{1,2}节|weeklyschedule|currentyearschedule|matrixschedule|studenttrack)$/i;
const TIME_PATTERN = /([01]?\d|2[0-3])[:：][0-5]\d/;

function normalizedText(value) {
  return String(value || "")
    .replace(/\s+/g, "")
    .replace(/[|｜]/g, "")
    .trim();
}

function normalizeWords(words = []) {
  return words
    .map((word) => {
      const bbox = word.bbox || word.boundingBox || {};
      const x0 = Number(bbox.x0 ?? bbox.left ?? word.x0);
      const y0 = Number(bbox.y0 ?? bbox.top ?? word.y0);
      const x1 = Number(bbox.x1 ?? ((bbox.left ?? word.x0) + (bbox.width || 0)));
      const y1 = Number(bbox.y1 ?? ((bbox.top ?? word.y0) + (bbox.height || 0)));
      return {
        text: normalizedText(word.text),
        confidence: Number(word.confidence ?? word.conf ?? 0),
        x0,
        y0,
        x1,
        y1,
        cx: (x0 + x1) / 2,
        cy: (y0 + y1) / 2
      };
    })
    .filter((word) => word.text && [word.x0, word.y0, word.x1, word.y1].every(Number.isFinite));
}

function detectDay(text) {
  const compact = normalizedText(text);
  for (let day = 0; day < DAY_PATTERNS.length; day += 1) {
    if (DAY_PATTERNS[day].test(compact)) return day;
  }
  return null;
}

function detectHeaders(words) {
  const direct = words
    .map((word) => ({ ...word, day: detectDay(word.text) }))
    .filter((word) => word.day !== null);
  if (direct.length >= 2) return uniqueHeaders(direct);

  const topWords = [...words].sort((a, b) => a.cy - b.cy).slice(0, Math.max(21, Math.ceil(words.length * 0.25)));
  const grouped = clusterBy(topWords, (word) => word.cy, 18);
  for (const line of grouped) {
    const merged = [...line].sort((a, b) => a.cx - b.cx);
    const candidates = [];
    for (let index = 0; index < merged.length; index += 1) {
      const segment = merged.slice(index, index + 3);
      const text = segment.map((item) => item.text).join("");
      const day = detectDay(text);
      if (day !== null) {
        candidates.push({
          day,
          cx: segment.reduce((sum, item) => sum + item.cx, 0) / segment.length,
          cy: segment.reduce((sum, item) => sum + item.cy, 0) / segment.length,
          text
        });
      }
    }
    if (candidates.length >= 2) return uniqueHeaders(candidates);
  }
  return [];
}

function uniqueHeaders(headers) {
  const byDay = new Map();
  for (const header of headers) {
    if (!byDay.has(header.day)) byDay.set(header.day, header);
  }
  return [...byDay.values()].sort((a, b) => a.cx - b.cx);
}

function clusterBy(items, valueOf, tolerance) {
  const sorted = [...items].sort((a, b) => valueOf(a) - valueOf(b));
  const clusters = [];
  for (const item of sorted) {
    const last = clusters.at(-1);
    if (!last) {
      clusters.push([item]);
      continue;
    }
    const center = last.reduce((sum, entry) => sum + valueOf(entry), 0) / last.length;
    if (Math.abs(valueOf(item) - center) <= tolerance) last.push(item);
    else clusters.push([item]);
  }
  return clusters;
}

function inferDayCenters(headers) {
  if (headers.length < 2) return [];
  const sorted = headers
    .map((header) => ({ ...header, column: header.day === 0 ? 6 : header.day - 1 }))
    .sort((a, b) => a.column - b.column);
  const slopes = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const dayDiff = sorted[index].column - sorted[index - 1].column;
    if (dayDiff > 0) slopes.push((sorted[index].cx - sorted[index - 1].cx) / dayDiff);
  }
  const step = median(slopes.filter((value) => value > 0));
  if (!Number.isFinite(step)) return [];
  const anchor = sorted[0].cx - sorted[0].column * step;
  return Array.from({ length: 7 }, (_, column) => ({
    day: column === 6 ? 0 : column + 1,
    column,
    cx: anchor + column * step,
    step
  }));
}

function median(values) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function extractTimes(words, headerBottom) {
  return words
    .filter((word) => word.cy > headerBottom && TIME_PATTERN.test(word.text))
    .map((word) => ({ word, time: word.text.match(TIME_PATTERN)[0].replace("：", ":") }))
    .sort((a, b) => a.word.cy - b.word.cy);
}

function rowCentersFromWords(words, headerBottom, dayCenters) {
  const firstDayX = Math.min(...dayCenters.map((item) => item.cx));
  const leftMarkers = words.filter((word) => word.cy > headerBottom && word.cx < firstDayX - dayCenters[0].step * 0.35);
  const numbered = leftMarkers.filter((word) => /^第?\d{1,2}(?:节)?$/.test(word.text));
  let centers = clusterBy(numbered, (word) => word.cy, 20).map((cluster) => median(cluster.map((item) => item.cy)));

  if (centers.length < 2) {
    const times = extractTimes(leftMarkers, headerBottom);
    centers = clusterBy(times.map((item) => item.word), (word) => word.cy, 25).map((cluster) => median(cluster.map((item) => item.cy)));
  }
  if (centers.length >= 2) return centers;

  const courseWords = words.filter((word) => word.cy > headerBottom && word.cx >= firstDayX - dayCenters[0].step * 0.45);
  const lines = clusterBy(courseWords, (word) => word.cy, 22).map((cluster) => median(cluster.map((item) => item.cy)));
  return lines.slice(0, DEFAULT_PERIODS.length);
}

function closestIndex(values, target) {
  let bestIndex = -1;
  let bestDistance = Infinity;
  values.forEach((value, index) => {
    const distance = Math.abs(value - target);
    if (distance < bestDistance) {
      bestIndex = index;
      bestDistance = distance;
    }
  });
  return { index: bestIndex, distance: bestDistance };
}

function cleanCourseText(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?:星期|周)[一二三四五六日天1-7]/g, "")
    .replace(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi, "")
    .replace(/第?\d{1,2}节/g, "")
    .replace(/([01]?\d|2[0-3])[:：][0-5]\d/g, "")
    .replace(/^[·•—_-]+|[·•—_-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseScheduleFromOcr({ words = [], text = "", periods = DEFAULT_PERIODS } = {}) {
  const normalized = normalizeWords(words);
  const headers = detectHeaders(normalized);
  const exactTimeGrid = parseExactTimeGrid(normalized, headers);
  if (exactTimeGrid.courses.length >= 2) {
    return {
      courses: exactTimeGrid.courses,
      confidence: exactTimeGrid.inferredWeekdays ? "medium" : "high",
      warnings: exactTimeGrid.warnings,
      diagnostics: {
        parserMode: "exact-time-grid",
        headerCount: headers.length,
        columnCount: exactTimeGrid.columnCount,
        timeRangeCount: exactTimeGrid.timeRangeCount,
        wordCount: normalized.length
      }
    };
  }
  if (headers.length < 2) {
    return {
      courses: parsePlainText(text, periods),
      confidence: "low",
      warnings: ["没有可靠识别到至少两个星期标题，请在保存前手动校对。"],
      diagnostics: { headerCount: headers.length, wordCount: normalized.length }
    };
  }

  const dayCenters = inferDayCenters(headers);
  const headerBottom = Math.max(...headers.map((item) => item.y1 || item.cy));
  const rowCenters = rowCentersFromWords(normalized, headerBottom, dayCenters);
  const cellMap = new Map();

  for (const word of normalized) {
    if (word.cy <= headerBottom + 4 || TIME_PATTERN.test(word.text) || NOISE_PATTERN.test(word.text)) continue;
    const dayMatch = closestIndex(dayCenters.map((item) => item.cx), word.cx);
    if (dayMatch.index < 0 || dayMatch.distance > dayCenters[0].step * 0.48) continue;
    const rowMatch = closestIndex(rowCenters, word.cy);
    if (rowMatch.index < 0 || rowMatch.index >= periods.length) continue;
    const key = `${dayCenters[dayMatch.index].day}:${rowMatch.index}`;
    const list = cellMap.get(key) || [];
    list.push(word);
    cellMap.set(key, list);
  }

  const rawCourses = [];
  for (const [key, cellWords] of cellMap.entries()) {
    const [day, rowIndex] = key.split(":").map(Number);
    const name = cleanCourseText(
      [...cellWords]
        .sort((a, b) => (Math.abs(a.cy - b.cy) > 10 ? a.cy - b.cy : a.cx - b.cx))
        .map((item) => item.text)
        .join("")
    );
    if (!name || name.length < 2 || NOISE_PATTERN.test(name)) continue;
    const period = periods[rowIndex] || DEFAULT_PERIODS[rowIndex];
    rawCourses.push({
      id: randomId("course"),
      dayOfWeek: day,
      name,
      room: "",
      teacher: "",
      startTime: period?.startTime || "08:00",
      endTime: period?.endTime || "08:45",
      source: "ocr"
    });
  }

  const courses = mergeAdjacentDuplicates(rawCourses, periods);
  const warnings = [];
  if (!rowCenters.length) warnings.push("没有识别到节次位置，课程时间使用默认作息。 ");
  if (!courses.length) warnings.push("识别到了星期标题，但没有得到可靠课程，请手动添加。 ");
  warnings.push("OCR 可能把教师、教室与课程名合并，请逐行确认。 ");
  return {
    courses,
    confidence: courses.length ? "medium" : "low",
    warnings,
    diagnostics: { headerCount: headers.length, rowCount: rowCenters.length, wordCount: normalized.length }
  };
}

function parseExactTimeGrid(words, headers) {
  const medianHeight = median(words.map((word) => word.y1 - word.y0).filter((value) => value > 3)) || 16;
  const ranges = findTimeRanges(words, medianHeight);
  if (ranges.length < 2) return { courses: [], warnings: [], columnCount: 0, timeRangeCount: ranges.length };

  const columnClusters = clusterBy(ranges, (range) => range.x0, Math.max(18, medianHeight * 2))
    .map((items) => ({
      x0: median(items.map((item) => item.x0)),
      count: items.length
    }))
    .filter((column) => column.count >= 2)
    .sort((a, b) => a.x0 - b.x0)
    .slice(0, 7);
  if (columnClusters.length < 2) {
    return { courses: [], warnings: [], columnCount: columnClusters.length, timeRangeCount: ranges.length };
  }

  const dayCenters = headers.length >= 2 ? inferDayCenters(headers) : [];
  const inferredWeekdays = dayCenters.length < 2;
  const medianSpacing = median(columnClusters.slice(1).map((column, index) => column.x0 - columnClusters[index].x0)) || 240;
  const lookback = Math.max(130, medianHeight * 12);
  const courses = [];

  for (const range of ranges) {
    const columnMatch = closestIndex(columnClusters.map((column) => column.x0), range.x0);
    if (columnMatch.index < 0 || columnMatch.distance > medianSpacing * 0.22) continue;
    const column = columnClusters[columnMatch.index];
    const nextColumn = columnClusters[columnMatch.index + 1];
    const left = column.x0 - medianSpacing * 0.06;
    const right = nextColumn ? (column.x0 + nextColumn.x0) / 2 + medianSpacing * 0.45 : column.x0 + medianSpacing * 0.94;
    const previousRange = ranges
      .filter((candidate) => Math.abs(candidate.x0 - column.x0) <= medianSpacing * 0.22 && candidate.cy < range.cy)
      .sort((a, b) => b.cy - a.cy)[0];
    const lowerY = Math.max(
      range.cy - lookback,
      previousRange ? previousRange.cy + medianHeight * 0.7 : Number.NEGATIVE_INFINITY
    );
    const cellWords = words.filter((word) =>
      word.x0 >= left &&
      word.x0 < right &&
      word.cy >= lowerY &&
      word.cy < range.cy - medianHeight * 0.45 &&
      !TIME_PATTERN.test(word.text) &&
      !/^[-–—|:]+$/.test(word.text) &&
      !NOISE_PATTERN.test(word.text)
    );
    const details = parseCourseCell(cellWords, medianHeight);
    if (!details.name) continue;

    let dayOfWeek;
    if (inferredWeekdays) {
      dayOfWeek = columnMatch.index < 6 ? columnMatch.index + 1 : 0;
    } else {
      const estimatedCellCenter = column.x0 + medianSpacing * 0.44;
      const dayMatch = closestIndex(dayCenters.map((day) => day.cx), estimatedCellCenter);
      dayOfWeek = dayCenters[dayMatch.index]?.day;
    }
    if (!Number.isInteger(dayOfWeek)) continue;
    courses.push({
      id: randomId("course"),
      dayOfWeek,
      name: details.name,
      teacher: details.teacher,
      room: details.room,
      startTime: range.startTime,
      endTime: range.endTime,
      color: "#9b78ff",
      source: inferredWeekdays ? "ocr-time-grid-inferred" : "ocr-time-grid"
    });
  }

  const warnings = ["已按课程格中的具体起止时间导入，请重点校对课程名、教师和教室。"];
  if (inferredWeekdays) {
    warnings.unshift(
      columnClusters.length === 5
        ? "OCR 漏掉了英文星期标题，已按五列从左到右推断为 Monday–Friday。"
        : `OCR 漏掉了星期标题，已按 ${columnClusters.length} 列从左到右推断星期。`
    );
  }
  return {
    courses: deduplicateCourses(courses),
    warnings,
    inferredWeekdays,
    columnCount: columnClusters.length,
    timeRangeCount: ranges.length
  };
}

function findTimeRanges(words, medianHeight) {
  const tokens = words
    .map((word) => {
      const match = word.text.match(TIME_PATTERN);
      return match ? { ...word, time: match[0].replace("：", ":") } : null;
    })
    .filter(Boolean);
  const lines = clusterBy(tokens, (word) => word.cy, Math.max(5, medianHeight * 0.55));
  const maxPairGap = Math.max(105, medianHeight * 9.5);
  const ranges = [];
  for (const line of lines) {
    const sorted = [...line].sort((a, b) => a.x0 - b.x0);
    let index = 0;
    while (index < sorted.length - 1) {
      const start = sorted[index];
      const end = sorted[index + 1];
      const gap = end.x0 - start.x0;
      if (gap > 0 && gap <= maxPairGap && timeToMinutes(start.time) < timeToMinutes(end.time)) {
        ranges.push({
          startTime: start.time,
          endTime: end.time,
          x0: start.x0,
          cy: (start.cy + end.cy) / 2
        });
        index += 2;
      } else {
        index += 1;
      }
    }
  }
  return ranges;
}

function parseCourseCell(words, medianHeight) {
  if (!words.length) return { name: "", teacher: "", room: "" };
  const lines = clusterBy(words, (word) => word.cy, Math.max(6, medianHeight * 0.7))
    .map((line) => ({
      cy: median(line.map((word) => word.cy)),
      text: [...line].sort((a, b) => a.x0 - b.x0).map((word) => word.text).join(" ").trim()
    }))
    .filter((line) => line.text && !NOISE_PATTERN.test(normalizedText(line.text)))
    .sort((a, b) => a.cy - b.cy);
  if (!lines.length) return { name: "", teacher: "", room: "" };

  let roomIndex = -1;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (/^(?:room\s*)?[A-Z]?\d{2,4}[A-Z]?$/i.test(lines[index].text.replace(/\s+/g, ""))) {
      roomIndex = index;
      break;
    }
  }
  const contentEnd = roomIndex >= 0 ? roomIndex : lines.length;
  let teacherIndex = lines.slice(0, contentEnd).findIndex((line) => /,/.test(line.text));
  if (teacherIndex < 0 && contentEnd >= 3) teacherIndex = contentEnd - 1;
  const nameEnd = teacherIndex >= 0 ? teacherIndex : Math.min(1, contentEnd);
  const name = lines.slice(0, nameEnd).map((line) => line.text).join(" ").trim();
  const teacher = teacherIndex >= 0
    ? lines.slice(teacherIndex, contentEnd).map((line) => line.text).join(" ").trim()
    : "";
  const room = roomIndex >= 0 ? lines[roomIndex].text.replace(/^room\s*/i, "").trim() : "";
  return { name: cleanCourseText(name), teacher, room };
}

function timeToMinutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function deduplicateCourses(courses) {
  const seen = new Set();
  return courses
    .filter((course) => {
      const key = `${course.dayOfWeek}:${course.startTime}:${course.endTime}:${course.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
}

function mergeAdjacentDuplicates(courses) {
  const sorted = [...courses].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
  const result = [];
  for (const course of sorted) {
    const previous = result.at(-1);
    if (
      previous &&
      previous.dayOfWeek === course.dayOfWeek &&
      previous.name === course.name &&
      previous.endTime <= course.startTime
    ) {
      previous.endTime = course.endTime;
    } else {
      result.push({ ...course });
    }
  }
  return result;
}

function parsePlainText(text, periods = DEFAULT_PERIODS) {
  const courses = [];
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const day = detectDay(line);
    if (day === null) continue;
    const periodMatch = line.match(/第?(\d{1,2})节/);
    const periodIndex = Math.max(0, Number(periodMatch?.[1] || 1) - 1);
    const name = cleanCourseText(line);
    if (!name || name.length < 2) continue;
    const period = periods[periodIndex] || periods[0] || DEFAULT_PERIODS[0];
    courses.push({
      id: randomId("course"),
      dayOfWeek: day,
      name,
      room: "",
      teacher: "",
      startTime: period.startTime,
      endTime: period.endTime,
      source: "ocr-text"
    });
  }
  return courses;
}

function randomId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

module.exports = {
  cleanCourseText,
  detectDay,
  findTimeRanges,
  normalizeWords,
  parseScheduleFromOcr,
  parseExactTimeGrid
};
