// 模型禁用清单落盘：只验证纯文件逻辑，不出网、不碰账号。
//
// 跑法：
//   node --experimental-strip-types test/model-store.test.mjs
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { AstudioModelStore, astudioModelsPath } = await import('../src/model-store.ts')

const label = (what) => `astudio: ${what}`

/** 每个用例一个独立目录，互不影响。 */
async function withStore(run) {
  const dir = await mkdtemp(join(tmpdir(), 'ms-astudio-'))
  try {
    await run(new AstudioModelStore(join(dir, 'models.json')), join(dir, 'models.json'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// 1. 文件不存在 => 全部启用（老用户升级上来不该发现模型变少）
await withStore(async (store) => {
  assert.deepEqual(await store.load(), [], label('文件缺失应为全部启用'))
  assert.deepEqual(store.blocked(), [], label('blocked 同步可读'))
})

// 2. 读到已存清单
await withStore(async (store, file) => {
  await writeFile(file, JSON.stringify({ version: 1, disabledModels: ['a', 'b'] }), 'utf8')
  assert.deepEqual(await store.load(), ['a', 'b'], label('读已存清单'))
  assert.deepEqual(store.blocked(), ['a', 'b'], label('同步副本'))
})

// 3. 文件损坏 => 全部启用（读失败就把模型全禁掉，比全启用危险得多）
await withStore(async (store, file) => {
  await writeFile(file, 'not json', 'utf8')
  assert.deepEqual(await store.load(), [], label('损坏文件应为全部启用'))
})

// 4. 过滤垃圾项 + 去重 + 落盘
await withStore(async (store, file) => {
  await writeFile(file, JSON.stringify({ version: 1, disabledModels: ['a', '', 42, null, 'b'] }), 'utf8')
  assert.deepEqual(await store.load(), ['a', 'b'], label('过滤垃圾项'))
  await store.save(['x', 'x', 'y'])
  assert.deepEqual(store.blocked(), ['x', 'y'], label('内存立即生效 + 去重'))
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).disabledModels, ['x', 'y'], label('落盘'))
})

// 5. 并发写不丢最后一次
await withStore(async (store, file) => {
  await store.load()
  await Promise.all([store.save(['p']), store.save(['q']), store.save(['r'])])
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).disabledModels, [...store.blocked()], label('并发写以后写为止'))
})

// 6. 显式清空 = 全部启用
await withStore(async (store, file) => {
  await store.save(['a'])
  await store.save([])
  assert.deepEqual(store.blocked(), [], label('显式清空'))
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).disabledModels, [], label('清空也落盘'))
})

// 迁移只能看「文件在不在」：清单为空也可能是用户把所有模型都启用了。
await withStore(async (store) => {
  assert.equal(store.hasFile(), false, label('文件不存在时 hasFile 为 false'))
  await store.load()
  assert.equal(store.hasFile(), false, label('读失败不算存在过'))
  await store.save([])
  assert.equal(store.hasFile(), true, label('写过就算存在过'))
})

// 8. loadSync 必须在任何早写之前把磁盘内容读进内存：卡片路由在 apply() 里就注册了，
//    shim 却可能还没 ready，这中间的一次开关写入会把已有清单整份覆盖掉。
await withStore(async (store, file) => {
  await writeFile(file, JSON.stringify({ version: 1, disabledModels: ['keep1', 'keep2'] }), 'utf8')
  const fresh = new AstudioModelStore(file)
  fresh.loadSync()
  assert.equal(fresh.hasFile(), true, label('loadSync 之后 hasFile 为 true'))
  assert.deepEqual([...fresh.blocked()], ['keep1', 'keep2'], label('loadSync 读到已有条目'))
  await fresh.save([...fresh.blocked(), 'added'])
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).disabledModels, ['keep1', 'keep2', 'added'], label('早写不丢已有条目'))
})
// 7. 路径后缀
assert.match(astudioModelsPath(), /\.astudio-models\.json$/, label('路径后缀'))

console.log('PASS  astudio model store')
