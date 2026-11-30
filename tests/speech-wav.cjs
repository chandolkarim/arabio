// AI 발음 확인 전에 녹음을 16kHz 모노 WAV로 바꾸는 함수 시험 (web/app.js의 encodeWav16, toMono16k)
// 배경: 사파리 녹음이 서버에서 무음으로 읽혀 0점이 나던 문제(2026-11-30)를 WAV 변환으로 막는다
// 실행: 저장소 최상위에서  node tests/speech-wav.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const node = { addEventListener() {} };
const context = vm.createContext({
  console, document: { getElementById: () => node, addEventListener() {} },
  window: {}, localStorage: { getItem() { return null; } },
});
vm.runInContext(fs.readFileSync('web/app.js', 'utf8').split('(async function boot()')[0], context);
const { encodeWav16, toMono16k } = vm.runInContext('({ encodeWav16, toMono16k })', context);

// 1) WAV 머리글: RIFF/WAVE, PCM 1채널 16kHz 16비트, 데이터 길이
const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2]); // 2는 1로 잘림
const bytes = encodeWav16(samples, 16000);
const view = new DataView(bytes.buffer);
const ascii = (at, n) => String.fromCharCode(...bytes.slice(at, at + n));
assert.equal(ascii(0, 4), 'RIFF');
assert.equal(ascii(8, 4), 'WAVE');
assert.equal(ascii(12, 4), 'fmt ');
assert.equal(view.getUint16(20, true), 1, 'PCM');
assert.equal(view.getUint16(22, true), 1, '모노');
assert.equal(view.getUint32(24, true), 16000, '16kHz');
assert.equal(view.getUint16(34, true), 16, '16비트');
assert.equal(ascii(36, 4), 'data');
assert.equal(view.getUint32(40, true), samples.length * 2);
assert.equal(bytes.length, 44 + samples.length * 2);
assert.deepEqual(
  Array.from({ length: samples.length }, (_, i) => view.getInt16(44 + i * 2, true)),
  [0, 16383, -16384, 32767, -32768, 32767],
);

// 2) 48kHz 스테레오 1초 → 16kHz 모노 1초, 채널 평균, peak 계산
const left = new Float32Array(48000).fill(0.4);
const right = new Float32Array(48000).fill(0.2);
const mono = toMono16k([left, right], 48000);
assert.equal(mono.samples.length, 16000);
assert.ok(Math.abs(mono.samples[100] - 0.3) < 1e-6, '두 채널 평균');
assert.ok(Math.abs(mono.peak - 0.3) < 1e-6);

// 3) 무음 녹음은 peak 0 → checkSpeech가 서버로 보내지 않고 안내하는 기준(SILENT_PEAK) 아래
const silent = toMono16k([new Float32Array(44100)], 44100);
assert.equal(silent.peak, 0);
assert.ok(silent.peak < vm.runInContext('SILENT_PEAK', context));

// 4) 15초 녹음도 서버 한도(1MB) 안
assert.ok(44 + 15 * 16000 * 2 < 1024 * 1024);

console.log('speech-wav: 통과');
