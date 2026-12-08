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
  TUTORIAL_VERSION,
  TUTORIAL_VERSION_PREF_KEY,
  LEGACY_TUTORIAL_SEEN_KEY,
  shouldShowTutorialOnLaunch,
  resolveTutorialModalVisible,
  hasSeenCurrentTutorial,
  markCurrentTutorialSeen,
} = load('tutorial');
const {
  DEFAULT_SWIPE_SPEED,
  parseSwipeSpeed,
  resolveSwipePhysics,
  computeSimulatedDrag,
} = load('swipe-physics');
const { getPref, setPref } = load('db');

function createDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE prefs (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');
  return {
    getFirstAsync: async (sql, ...values) => sqlite.prepare(sql).get(...values) ?? null,
    getAllAsync: async (sql, ...values) => sqlite.prepare(sql).all(...values),
    runAsync: async (sql, ...values) => sqlite.prepare(sql).run(...values),
    execAsync: async (sql) => sqlite.exec(sql),
    close: () => sqlite.close(),
  };
}

function flattenKeys(obj, prefix = '') {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flattenKeys(value, next));
    } else {
      out[next] = value;
    }
  }
  return out;
}

function extractPlaceholders(value) {
  return [...String(value).matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1].trim()).sort();
}

test('首次進入與舊版升級會顯示新版教學，標記後不再重複顯示', async () => {
  const db = createDb();
  try {
    assert.equal(shouldShowTutorialOnLaunch(''), true);
    assert.equal(shouldShowTutorialOnLaunch('1'), true);
    assert.equal(shouldShowTutorialOnLaunch(TUTORIAL_VERSION), false);

    assert.equal(await hasSeenCurrentTutorial(db), false);

    await setPref(db, LEGACY_TUTORIAL_SEEN_KEY, 'true');
    assert.equal(await hasSeenCurrentTutorial(db), false);

    await markCurrentTutorialSeen(db);
    assert.equal(await hasSeenCurrentTutorial(db), true);
    assert.equal(await getPref(db, TUTORIAL_VERSION_PREF_KEY, ''), TUTORIAL_VERSION);
    assert.equal(await getPref(db, LEGACY_TUTORIAL_SEEN_KEY, ''), 'true');
  } finally {
    db.close();
  }
});

test('教學彈窗在開場與公告結束並完成緩衝後即可顯示，不受 session boot 阻擋', () => {
  assert.equal(
    resolveTutorialModalVisible({
      splashSettled: false,
      announcementVisible: false,
      announcementSettled: true,
      tutorialVisible: true,
    }),
    false,
  );
  assert.equal(
    resolveTutorialModalVisible({
      splashSettled: true,
      announcementVisible: true,
      announcementSettled: true,
      tutorialVisible: true,
    }),
    false,
  );
  assert.equal(
    resolveTutorialModalVisible({
      splashSettled: true,
      announcementVisible: false,
      announcementSettled: false,
      tutorialVisible: true,
    }),
    false,
  );
  assert.equal(
    resolveTutorialModalVisible({
      splashSettled: true,
      announcementVisible: false,
      announcementSettled: true,
      tutorialVisible: false,
    }),
    false,
  );
  assert.equal(
    resolveTutorialModalVisible({
      splashSettled: true,
      announcementVisible: false,
      announcementSettled: true,
      tutorialVisible: true,
    }),
    true,
  );
});

test('四語系檔案鍵值完整同步且 SpotlightTutorial 使用的所有翻譯鍵皆存在', () => {
  const localesDir = path.resolve(__dirname, '../src/i18n/locales');
  const localeNames = ['zh-TW', 'en', 'ja', 'ko'];
  const maps = {};
  for (const name of localeNames) {
    const raw = JSON.parse(fs.readFileSync(path.join(localesDir, `${name}.json`), 'utf8'));
    maps[name] = flattenKeys(raw);
  }

  const baseKeys = Object.keys(maps['zh-TW']).sort();
  for (const name of localeNames) {
    const keys = Object.keys(maps[name]).sort();
    assert.deepEqual(keys, baseKeys, `${name}.json 鍵集合與 zh-TW.json 不一致`);
    for (const key of baseKeys) {
      assert.equal(typeof maps[name][key], 'string', `${name}.${key} 不是字串`);
      assert.ok(maps[name][key].trim().length > 0, `${name}.${key} 不可為空`);
      assert.deepEqual(
        extractPlaceholders(maps[name][key]),
        extractPlaceholders(maps['zh-TW'][key]),
        `${name}.${key} 佔位符不一致`,
      );
    }
  }

  const checkedFiles = [
    '../src/components/SpotlightTutorial.tsx',
    '../src/components/ClassifyPhoto.tsx',
    '../src/components/ActiveSessionsSection.tsx',
    '../src/app/settings.tsx',
  ];
  for (const rel of checkedFiles) {
    const source = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    const usedKeys = [...source.matchAll(/t\('([^']+)'/g)].map((m) => m[1]);
    assert.ok(usedKeys.length > 0, `${rel} 應有翻譯鍵`);
    for (const key of usedKeys) {
      for (const name of localeNames) {
        assert.ok(key in maps[name], `${name}.json 缺少翻譯鍵 ${key}（來自 ${rel}）`);
      }
    }
  }
});

test('滑動速度、各方向高靈敏度倍率與模擬手指位置計算正確', () => {
  assert.equal(parseSwipeSpeed('normal'), 'normal');
  assert.equal(parseSwipeSpeed('fast'), 'fast');
  assert.equal(parseSwipeSpeed('instant'), 'instant');
  assert.equal(parseSwipeSpeed('invalid'), DEFAULT_SWIPE_SPEED);

  const normal = resolveSwipePhysics('normal', false);
  const fast = resolveSwipePhysics('fast', false);
  const instant = resolveSwipePhysics('instant', false);
  const highDpi = resolveSwipePhysics('normal', true);

  assert.ok(normal.flyDuration > fast.flyDuration);
  assert.ok(fast.flyDuration > instant.flyDuration);
  assert.ok(highDpi.upMultiplier > normal.upMultiplier);
  assert.ok(highDpi.horizontalMultiplier > highDpi.upMultiplier);
  assert.ok(highDpi.downMultiplier > highDpi.upMultiplier);
  assert.ok(Math.abs(highDpi.upThreshold) < Math.abs(normal.upThreshold));
  assert.ok(highDpi.downThreshold < normal.downThreshold);
  assert.ok(highDpi.horizontalThreshold < normal.horizontalThreshold);
  assert.ok(highDpi.velocityThreshold < normal.velocityThreshold);

  const normalDrag = computeSimulatedDrag(150, 480, -40, 100, normal);
  assert.equal(normalDrag.pointerX, 150);
  assert.equal(normalDrag.pointerY, 480);

  const highDragDown = computeSimulatedDrag(150, 480, -40, 100, highDpi);
  assert.equal(highDragDown.tx, -40 * highDpi.horizontalMultiplier);
  assert.equal(highDragDown.ty, 100 * highDpi.downMultiplier);
  assert.equal(highDragDown.pointerX, 190 + highDragDown.tx);
  assert.equal(highDragDown.pointerY, 380 + highDragDown.ty);
  assert.ok(highDragDown.pointerY > 480);

  const highDragUp = computeSimulatedDrag(190, 320, 0, -60, highDpi);
  assert.equal(highDragUp.ty, -60 * highDpi.upMultiplier);
  assert.equal(highDragUp.pointerY, 380 + highDragUp.ty);

  const clamped = computeSimulatedDrag(190, 500, -80, 120, highDpi, { width: 390, height: 840, margin: 12 });
  assert.equal(clamped.pointerX, 12);
  assert.equal(clamped.pointerY, 828);
});
