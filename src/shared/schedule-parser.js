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
const TIME_PATTERN = /(?<!\d)(?:[01]?\d|2[0-3])[:：][0-5]\d(?!\d)/;
const ALL_TIMES = new RegExp(TIME_PATTERN.source, "g");
const TIME_RANGE = new RegExp(`${TIME_PATTERN.source}\\s*[-–—−~～至到]\\s*${TIME_PATTERN.source}`);

function timesIn(text) {
  return (text.match(ALL_TIMES) || []).map((time) => time.replace("：", ":").padStart(5, "0"));
}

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
    if (DAY_PATTERNS[day].test(text) || DAY_PATTERNS[day].test(compact)) return day;
  }
  return null;
}

function detectHeaders(words) {
  const height = median(words.map((word) => word.y1 - word.y0)) || 16;
  const grouped = clusterBy(words, (word) => word.cy, Math.max(8, height * 0.65));
  for (const line of grouped) {
    const sorted = [...line].sort((a, b) => a.cx - b.cx);
    const candidates = [];
    for (let index = 0; index < sorted.length; index++) {
      const first = sorted[index];
      let { text, x1, y1 } = first;
      // Only join incomplete weekday prefixes, and stop at a column gutter.
      // Overlapping OCR boxes are common, so use their union, not mean centers.
      while (/^(?:周|星|星期)$/.test(text)) {
        const next = sorted[index + 1];
        if (!next || next.x0 - x1 > height) break;
        if (!/^(?:星期|(?:周|星期)[一二三四五六七日天1-7])$/.test(text + next.text)) break;
        text += next.text;
        x1 = Math.max(x1, next.x1);
        y1 = Math.max(y1, next.y1);
        index++;
      }
      const day = detectDay(text);
      if (day !== null) candidates.push({ day, cx: (first.x0 + x1) / 2, y1, text });
    }
    const unique = uniqueHeaders(candidates);
    if (unique.length >= 2) return unique;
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
  const weekStart = headers[0].day === 0 ? 0 : 1;
  const sorted = headers
    .map((header) => ({ ...header, column: (header.day - weekStart + 7) % 7 }))
    .sort((a, b) => a.column - b.column);
  const slopes = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const dayDiff = sorted[index].column - sorted[index - 1].column;
    if (dayDiff > 0) slopes.push((sorted[index].cx - sorted[index - 1].cx) / dayDiff);
  }
  const step = median(slopes.filter((value) => value > 0));
  if (!Number.isFinite(step)) return [];
  const anchor = median(sorted.map((header) => header.cx - header.column * step));
  return Array.from({ length: 7 }, (_, column) => ({
    day: (weekStart + column) % 7,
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

  const courseWords = words.filter((word) =>
    word.cy > headerBottom && word.cx >= firstDayX - dayCenters[0].step * 0.45 &&
    !TIME_PATTERN.test(word.text) && !/^[-–—|:]+$/.test(word.text)
  );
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
    .replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "")
    .trim()
    .replace(/(?:星期|周)[一二三四五六七日天1-7]/g, "")
    .replace(/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi, "")
    .replace(/第?\d{1,2}节/g, "")
    .replace(TIME_RANGE, " ")
    .replace(ALL_TIMES, "")
    .trim()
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
  const dayCenters = inferDayCenters(headers);
  if (dayCenters.length < 2) {
    return {
      courses: parsePlainText(text, periods),
      confidence: "low",
      warnings: ["没有可靠识别到至少两个星期标题，请在保存前手动校对。"],
      diagnostics: { headerCount: headers.length, wordCount: normalized.length }
    };
  }

  const headerBottom = Math.max(...headers.map((item) => item.y1 || item.cy));
  const rowCenters = rowCentersFromWords(normalized, headerBottom, dayCenters);
  const axis = normalized.filter((word) =>
    word.cy > headerBottom && word.cx < dayCenters[0].cx - dayCenters[0].step * 0.5
  );
  const explicitRows = new Map();
  const height = median(normalized.map((word) => word.y1 - word.y0)) || 16;
  for (const range of findTimeRanges(axis, height)) {
    const row = closestIndex(rowCenters, range.cy);
    if (row.index >= 0 && row.distance <= height * 1.5) explicitRows.set(row.index, range);
  }
  const cellMap = new Map();

  for (const word of normalized) {
    if (word.cy <= headerBottom + 4 || TIME_PATTERN.test(word.text) || NOISE_PATTERN.test(word.text)) continue;
    const dayMatch = closestIndex(dayCenters.map((item) => item.cx), word.cx);
    if (dayMatch.index < 0 || dayMatch.distance > dayCenters[0].step * 0.48) continue;
    const rowMatch = closestIndex(rowCenters, word.cy);
    if (rowMatch.index < 0 || (rowMatch.index >= periods.length && !explicitRows.has(rowMatch.index))) continue;
    const key = `${dayCenters[dayMatch.index].day}:${rowMatch.index}`;
    const list = cellMap.get(key) || [];
    list.push(word);
    cellMap.set(key, list);
  }

  const rawCourses = [];
  for (const [key, cellWords] of cellMap.entries()) {
    const [day, rowIndex] = key.split(":").map(Number);
    const name = cleanCourseText(courseLines(cellWords, height).join(" "));
    if (!name || name.length < 2 || NOISE_PATTERN.test(name)) continue;
    const period = explicitRows.get(rowIndex) || periods[rowIndex] || DEFAULT_PERIODS[rowIndex];
    rawCourses.push({
      id: randomId("course"),
      dayOfWeek: day,
      name,
      room: "",
      teacher: "",
      startTime: period?.startTime || "08:00",
      endTime: period?.endTime || "08:45",
      source: explicitRows.has(rowIndex) ? "ocr-time-axis" : "ocr"
    });
  }

  // Keep a lone, unambiguous exact lesson without losing any other cells
  // whose times still have to come from the period grid.
  if (exactTimeGrid.courses.length === 1) {
    const exact = exactTimeGrid.courses[0];
    const matches = rawCourses.filter((course) =>
      course.dayOfWeek === exact.dayOfWeek && course.name === exact.name
    );
    if (matches.length === 1) Object.assign(matches[0], exact);
  }
  const courses = mergeAdjacentDuplicates(rawCourses, periods);
  const warnings = [];
  const fromPeriods = courses.filter((course) => course.source === "ocr").length;
  if (!courses.length) warnings.push("识别到了星期标题，但没有得到可靠课程，请手动添加。");
  if (fromPeriods) warnings.push(`有 ${fromPeriods} 门课按作息表填入时间，请核对节次和起止时间。`);
  if (courses.length) warnings.push("请核对课程名、教师和教室。");
  return {
    courses,
    confidence: courses.length ? "medium" : "low",
    warnings,
    diagnostics: {
      headerCount: headers.length,
      rowCount: rowCenters.length,
      wordCount: normalized.length,
      timeRangeCount: explicitRows.size + courses.filter((course) => course.source === "ocr-time-grid").length
    }
  };
}

// Keep times from unrelated weekdays apart before pairing OCR tokens. A
// weekday header is enough to locate a column, even if it has only one class.
function columnsWithTimes(words, headers, height) {
  const centers = inferDayCenters(headers);
  if (centers.length) {
    const bottom = Math.max(...headers.map((header) => header.y1 || header.cy));
    return centers.map(({ day, cx, step }) => {
      const cellWords = words.filter((word) => word.cy > bottom && Math.abs(word.cx - cx) < step / 2);
      return { day, words: cellWords, ranges: findTimeRanges(cellWords, height) };
    }).filter((column) => column.ranges.length);
  }

  // Without headers, require repeated time positions in at least two columns.
  // A single vertical list of times is usually the shared schedule axis.
  const ranges = findTimeRanges(words, height);
  const starts = clusterBy(ranges, (range) => range.x0, Math.max(18, height * 2))
    .filter((items) => items.length >= 2)
    .map((items) => median(items.map((item) => item.x0)))
    .slice(0, 7);
  if (starts.length < 2) return [];
  const spacing = median(starts.slice(1).map((start, index) => start - starts[index]));
  return starts.map((start, index) => ({
    day: (index + 1) % 7,
    inferred: true,
    words: words.filter((word) =>
      word.x0 >= start - spacing * 0.06 && word.x0 < (starts[index + 1] ?? start + spacing) - spacing * 0.06
    ),
    ranges: ranges.filter((range) => Math.abs(range.x0 - start) <= spacing * 0.22)
  }));
}

function parseExactTimeGrid(words, headers = []) {
  const height = median(words.map((word) => word.y1 - word.y0).filter((value) => value > 3)) || 16;
  const columns = columnsWithTimes(words, headers, height);
  const inferredWeekdays = Boolean(columns[0]?.inferred);
  const lookback = Math.max(130, height * 12);
  const courses = [];

  for (const column of columns) {
    let previousBottom = Number.NEGATIVE_INFINITY;
    for (const range of column.ranges) {
      const lowerY = Math.max(range.cy - lookback, previousBottom);
      previousBottom = range.cy + height * 0.7;
      const cellWords = column.words.filter((word) =>
        word.cy >= lowerY &&
        word.cy < range.cy - height * 0.45 &&
        !TIME_PATTERN.test(word.text) &&
        !/^[-–—|:]+$/.test(word.text) &&
        !NOISE_PATTERN.test(word.text)
      );
      const details = parseCourseCell(cellWords, height);
      if (!details.name) continue;
      courses.push({
        id: randomId("course"),
        dayOfWeek: column.day,
        ...details,
        startTime: range.startTime,
        endTime: range.endTime,
        color: "#9b78ff",
        source: inferredWeekdays ? "ocr-time-grid-inferred" : "ocr-time-grid"
      });
    }
  }

  const warnings = ["已按课程格中的具体起止时间导入，请重点校对课程名、教师和教室。"];
  if (inferredWeekdays) {
    warnings.unshift(
      columns.length === 5
        ? "OCR 漏掉了英文星期标题，已按五列从左到右推断为 Monday–Friday。"
        : `OCR 漏掉了星期标题，已按 ${columns.length} 列从左到右推断星期。`
    );
  }
  return {
    courses: deduplicateCourses(courses),
    warnings,
    inferredWeekdays,
    columnCount: columns.length,
    timeRangeCount: columns.reduce((total, column) => total + column.ranges.length, 0)
  };
}

function findTimeRanges(words, medianHeight = 16) {
  const ranges = [];
  const tokens = [];
  for (const word of words) {
    const times = timesIn(word.text);
    if (times.length === 1) {
      tokens.push({ ...word, time: times[0] });
    } else if (times.length === 2 && times[0] < times[1]) {
      // For a fused token like 09:15–10:20, don't pair its start with the
      // next column. All times are zero-padded, so string comparison is safe.
      ranges.push({ startTime: times[0], endTime: times[1], x0: word.x0, cy: word.cy });
    }
  }
  const lines = clusterBy(tokens, (word) => word.cy, Math.max(5, medianHeight * 0.55));
  const maxPairGap = Math.max(105, medianHeight * 9.5);
  for (const line of lines) {
    const sorted = [...line].sort((a, b) => a.x0 - b.x0);
    for (let index = 0; index < sorted.length - 1; index++) {
      const start = sorted[index];
      const end = sorted[index + 1];
      const gap = end.x0 - start.x0;
      if (gap > 0 && gap <= maxPairGap && start.time < end.time) {
        ranges.push({
          startTime: start.time,
          endTime: end.time,
          x0: start.x0,
          cy: (start.cy + end.cy) / 2
        });
        index++;
      }
    }
  }
  return ranges.sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
}

function courseLines(words, height) {
  return clusterBy(words, (word) => word.cy, Math.max(6, height * 0.7))
    .map((line) => line.sort((a, b) => a.x0 - b.x0).map((word) => word.text).join(" ").trim())
    .filter((text) => text && !NOISE_PATTERN.test(normalizedText(text)));
}

function parseCourseCell(words, medianHeight) {
  const lines = courseLines(words, medianHeight);
  if (!lines.length) return { name: "", teacher: "", room: "" };

  let roomIndex = -1;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (/^(?:room\s*)?[A-Z]?\d{2,4}[A-Z]?$/i.test(lines[index].replace(/\s+/g, ""))) {
      roomIndex = index;
      break;
    }
  }
  const contentEnd = roomIndex >= 0 ? roomIndex : lines.length;
  let teacherIndex = lines.slice(0, contentEnd).findIndex((line) => /,/.test(line));
  if (teacherIndex < 0 && contentEnd >= 3) teacherIndex = contentEnd - 1;
  const nameEnd = teacherIndex >= 0 ? teacherIndex : Math.min(1, contentEnd);
  const name = lines.slice(0, nameEnd).join(" ").trim();
  const teacher = teacherIndex >= 0
    ? lines.slice(teacherIndex, contentEnd).join(" ").trim()
    : "";
  const room = roomIndex >= 0 ? lines[roomIndex].replace(/^room\s*/i, "").trim() : "";
  return { name: cleanCourseText(name), teacher, room };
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

function mergeAdjacentDuplicates(courses, periods) {
  const sorted = [...courses].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
  const result = [];
  for (const course of sorted) {
    const previous = result.at(-1);
    if (
      previous &&
      previous.dayOfWeek === course.dayOfWeek &&
      previous.name === course.name &&
      previous.source === "ocr" && course.source === "ocr" &&
      periods.some((period, index) =>
        period.endTime === previous.endTime && periods[index + 1]?.startTime === course.startTime
      )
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
    const times = timesIn(line);
    const explicit = times.length === 2 && times[0] < times[1];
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
      startTime: explicit ? times[0] : period.startTime,
      endTime: explicit ? times[1] : period.endTime,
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
