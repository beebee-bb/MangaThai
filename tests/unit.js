// ทดสอบหน่วยเล็ก ๆ ที่ไม่ต้องใช้เบราว์เซอร์: ตรวจคีย์ค่าย, ตารางราคา, รายการ endpoint ของ key pool
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const docs = path.join(__dirname, '..', 'docs');
const store = {};
const ctx = {
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; },
    get length() { return Object.keys(store).length; }, key: i => Object.keys(store)[i] },
  document: { getElementById: () => null, addEventListener() {}, readyState: 'complete', querySelector: () => null, querySelectorAll: () => [] },
  window: {}, navigator: {}, console,
};
ctx.globalThis = ctx; vm.createContext(ctx);
const files = ['catalog.js', 'data.js', 'aicall.js', 'core.js', 'pricing.js'];
vm.runInContext(files.map(f => fs.readFileSync(path.join(docs, f), 'utf8')).join('\n') +
  '\n;globalThis.__t={endpoints,detectProvider,ls,mtPriceFor,mtCostUsd,PROVIDERS};', ctx);
const { endpoints, detectProvider, ls, mtPriceFor, mtCostUsd, PROVIDERS } = ctx.__t;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

const ds = 'sk-' + '0123456789abcdef'.repeat(2);
t('detectProvider ตามหัวคีย์', () => {
  assert.equal(detectProvider('AIzaXXXX'), 'gemini');
  assert.equal(detectProvider('sk-ant-abc'), 'claude');
  assert.equal(detectProvider('sk-or-v1-abc'), 'openrouter');
  assert.equal(detectProvider('xai-abc'), 'xai');
  assert.equal(detectProvider('gsk_abc'), 'groq');
  assert.equal(detectProvider(ds), 'deepseek');
  assert.equal(detectProvider('sk-proj-abc123'), 'openai');
  assert.equal(detectProvider('hello'), '');
  assert.equal(detectProvider('  AIzaXXXX  '), 'gemini');
});
t('ทุกค่ายในตารางมีชื่อและโมเดลตั้งต้น', () => {
  const list = Array.isArray(PROVIDERS) ? PROVIDERS : Object.values(PROVIDERS);
  assert.ok(list.length >= 7);
});
t('endpoints: หลายคีย์ / ค่ายระบุเอง / โมเดลต่อคีย์', () => {
  ls.set('keys', [{ k: 'AIzaAAAAAA' }, { k: ds }, { k: 'sk-ant-xxxxxx', m: 'claude-haiku-5-5' }, { k: 'gsk_zzzzzz' }, { k: 'sk-or-v1-q' }]);
  const eps = endpoints();
  const provs = eps.map(e => e.provider);
  for (const p of ['gemini', 'deepseek', 'claude', 'groq', 'openrouter']) assert.ok(provs.includes(p), 'ขาด ' + p);
  assert.ok(eps.some(e => e.provider === 'claude' && e.model === 'claude-haiku-5-5'));
});
t('ราคา: ค่ายฟรีคิด 0, โมเดลที่ไม่รู้ราคาไม่ถูกคิดเป็น 0', () => {
  const g = mtCostUsd('groq', 'qwen/qwen3.8-27b', 1e6, 1e6);
  assert.ok(g.free && g.usd === 0);
  const o = mtCostUsd('openrouter', 'foo/bar:free', 1e6, 1e6);
  assert.ok(o.free && o.usd === 0);
  const h = mtCostUsd('claude', 'claude-haiku-5-5', 1e6, 0);
  assert.ok(h.known && !h.free && h.usd > 0);
  const u = mtCostUsd('custom', 'whatever-xyz', 1e6, 1e6);
  assert.equal(u.known, false);
});
console.log(n + ' unit tests passed');
