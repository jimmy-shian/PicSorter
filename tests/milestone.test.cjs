const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');

const cache = new Map();
function load(relative) {
  const file = path.resolve(__dirname, '../src/lib', `${relative}.ts`);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInThisContext(`(function(require, module, exports) {${code}\n})`, { filename: file })(
    (name) => {
      if (name === 'expo-sqlite') return {};
      return name.startsWith('./') ? load(name.slice(2)) : require(name);
    },
    module,
    module.exports,
  );
  return module.exports;
}

const {
  MILESTONE_INTERVAL,
  MILESTONE_WATERMARKS_PREF_KEY,
  floorMilestone,
  resolveSessionBaseline,
  evaluateSessionMilestone,
  parseSessionWatermarks,
  upsertSessionWatermark,
  loadSessionMilestoneWatermark,
  saveSessionMilestoneWatermark,
  clearLegacyMilestonePrefs,
} = load('milestone');
const { clearAllRecords, getPref, setPref } = load('db');

function createDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY NOT NULL);
    CREATE TABLE decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL);
    CREATE TABLE prefs (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  `);
  return {
    getFirstAsync: async (sql, ...values) => sqlite.prepare(sql).get(...values) ?? null,
    getAllAsync: async (sql, ...values) => sqlite.prepare(sql).all(...values),
    runAsync: async (sql, ...values) => sqlite.prepare(sql).run(...values),
    execAsync: async (sql) => sqlite.exec(sql),
    close: () => sqlite.close(),
  };
}

test('每滿 50 張嚴格觸發一次且僅顯示 50 倍數', () => {
  assert.equal(MILESTONE_INTERVAL, 50);
  let watermark = resolveSessionBaseline(0, 0);
  const triggeredAt = [];
  for (let count = 1; count <= 155; count += 1) {
    const res = evaluateSessionMilestone(count, watermark);
    if (res.triggered) {
      triggeredAt.push(res.nextMilestone);
      watermark = res.nextMilestone;
    }
  }
  assert.deepEqual(triggeredAt, [50, 100, 150]);
});

test('撤銷或移除決定後重分類不會灌水也不會重彈已看過的里程碑', () => {
  let watermark = resolveSessionBaseline(0, 0);
  assert.deepEqual(evaluateSessionMilestone(30, watermark), { triggered: false, nextMilestone: 0 });
  assert.deepEqual(evaluateSessionMilestone(25, watermark), { triggered: false, nextMilestone: 0 });
  assert.deepEqual(evaluateSessionMilestone(49, watermark), { triggered: false, nextMilestone: 0 });

  const first = evaluateSessionMilestone(50, watermark);
  assert.deepEqual(first, { triggered: true, nextMilestone: 50 });
  watermark = first.nextMilestone;

  assert.deepEqual(evaluateSessionMilestone(49, watermark), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(50, watermark), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(40, watermark), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(50, watermark), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(99, watermark), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(100, watermark), { triggered: true, nextMilestone: 100 });
});

test('恢復既有工作時對齊基準，不誤彈且不會出現 289 張', () => {
  const resumeMid = resolveSessionBaseline(30, 0);
  assert.equal(resumeMid, 0);
  assert.deepEqual(evaluateSessionMilestone(49, resumeMid), { triggered: false, nextMilestone: 0 });
  assert.deepEqual(evaluateSessionMilestone(50, resumeMid), { triggered: true, nextMilestone: 50 });

  const resumeLegacy289 = resolveSessionBaseline(289, 0);
  assert.equal(resumeLegacy289, 250);
  assert.deepEqual(evaluateSessionMilestone(289, resumeLegacy289), { triggered: false, nextMilestone: 250 });
  assert.deepEqual(evaluateSessionMilestone(299, resumeLegacy289), { triggered: false, nextMilestone: 250 });
  assert.deepEqual(evaluateSessionMilestone(300, resumeLegacy289), { triggered: true, nextMilestone: 300 });

  const resumeAfterUndo = resolveSessionBaseline(48, 50);
  assert.equal(resumeAfterUndo, 50);
  assert.deepEqual(evaluateSessionMilestone(50, resumeAfterUndo), { triggered: false, nextMilestone: 50 });
  assert.deepEqual(evaluateSessionMilestone(100, resumeAfterUndo), { triggered: true, nextMilestone: 100 });
});

test('不同工作各自獨立保存水位，開新工作歸零且淘汰過舊項目', async (t) => {
  const db = createDb();
  t.after(db.close);

  await saveSessionMilestoneWatermark(db, 's-old', 289);
  assert.equal(await loadSessionMilestoneWatermark(db, 's-old'), 250);
  assert.equal(await loadSessionMilestoneWatermark(db, 's-new'), 0);

  const newBaseline = resolveSessionBaseline(0, await loadSessionMilestoneWatermark(db, 's-new'));
  assert.equal(newBaseline, 0);
  assert.deepEqual(evaluateSessionMilestone(50, newBaseline), { triggered: true, nextMilestone: 50 });

  await saveSessionMilestoneWatermark(db, 's-new', 50);
  assert.equal(await loadSessionMilestoneWatermark(db, 's-old'), 250);
  assert.equal(await loadSessionMilestoneWatermark(db, 's-new'), 50);

  let capped = {};
  for (let i = 1; i <= 5; i += 1) {
    capped = upsertSessionWatermark(capped, `s-${i}`, i * 50, 3);
  }
  assert.deepEqual(Object.keys(capped), ['s-3', 's-4', 's-5']);
});

test('損毀資料安全解析，清除舊鍵與清除全部紀錄保留其他偏好', async (t) => {
  assert.equal(floorMilestone(-10), 0);
  assert.equal(floorMilestone(Number.NaN), 0);
  assert.equal(floorMilestone(289), 250);
  assert.deepEqual(parseSessionWatermarks('{bad'), {});
  assert.deepEqual(parseSessionWatermarks('[]'), {});
  assert.deepEqual(parseSessionWatermarks('{"a":289,"b":49,"c":"50","d":-50}'), { a: 250 });

  const db = createDb();
  t.after(db.close);

  await setPref(db, 'milestone_sorted_total', '289');
  await setPref(db, 'milestone_since_last_ad', '39');
  await setPref(db, 'up_target_id', 'album-1');
  await saveSessionMilestoneWatermark(db, 's-1', 100);

  await clearLegacyMilestonePrefs(db);
  assert.equal(await getPref(db, 'milestone_sorted_total', 'missing'), 'missing');
  assert.equal(await getPref(db, 'milestone_since_last_ad', 'missing'), 'missing');
  assert.equal(await loadSessionMilestoneWatermark(db, 's-1'), 100);

  await db.runAsync('INSERT INTO sessions (id) VALUES (?)', 's-1');
  await db.runAsync('INSERT INTO decisions (session_id) VALUES (?)', 's-1');
  await clearAllRecords(db);

  assert.equal(await getPref(db, MILESTONE_WATERMARKS_PREF_KEY, 'missing'), 'missing');
  assert.equal(await getPref(db, 'up_target_id', 'missing'), 'album-1');
  assert.equal((await db.getAllAsync('SELECT * FROM sessions')).length, 0);
  assert.equal((await db.getAllAsync('SELECT * FROM decisions')).length, 0);
});
