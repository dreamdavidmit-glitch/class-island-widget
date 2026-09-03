const fs = require("node:fs");
const path = require("node:path");

const sampleRate = 44_100;
const duration = 1.15;
const frames = Math.floor(sampleRate * duration);
const pcm = Buffer.alloc(frames * 2);

for (let index = 0; index < frames; index += 1) {
  const time = index / sampleRate;
  const attack = Math.min(1, time / 0.018);
  const decay = Math.exp(-3.7 * time);
  const first = Math.sin(2 * Math.PI * 659.25 * time);
  const secondStart = 0.18;
  const secondTime = Math.max(0, time - secondStart);
  const second = time >= secondStart ? Math.sin(2 * Math.PI * 987.77 * secondTime) * Math.exp(-3.2 * secondTime) : 0;
  const shimmer = Math.sin(2 * Math.PI * 1318.51 * time) * 0.12;
  const sample = Math.max(-1, Math.min(1, (first * 0.42 + second * 0.48 + shimmer) * attack * decay));
  pcm.writeInt16LE(Math.round(sample * 32767), index * 2);
}

const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write("WAVE", 8);
header.write("fmt ", 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(sampleRate, 24);
header.writeUInt32LE(sampleRate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(pcm.length, 40);

const output = path.join(__dirname, "../assets/sounds/class-chime.wav");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, Buffer.concat([header, pcm]));
console.log(`Generated ${output}`);
