const DAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function pad(value) {
  return String(value).padStart(2, "0");
}

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseTimeOnDate(dateKey, time) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  const [hour, minute] = String(time || "00:00").split(":").map(Number);
  return new Date(year, month - 1, day, hour || 0, minute || 0, 0, 0);
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function minutesUntil(target, now = new Date()) {
  return Math.ceil((target.getTime() - now.getTime()) / 60000);
}

function formatCountdown(minutes) {
  if (!Number.isFinite(minutes)) return "--";
  if (minutes <= 0) return "正在上课";
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}

function dayOfWeekForDateKey(dateKey) {
  return parseTimeOnDate(dateKey, "12:00").getDay();
}

module.exports = {
  DAY_NAMES,
  addDays,
  dayOfWeekForDateKey,
  formatCountdown,
  localDateKey,
  minutesUntil,
  parseTimeOnDate
};
