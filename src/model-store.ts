/**
 * 模型禁用清单的落盘文件。
 *
 * **不放进 DSH 的 settings 文档**：那份文档的生命周期不由插件控制。实测
 * `cordis.patch.yml` 被整体重写过一次，整条 entry 连同 `disabledModels` 一起消失，
 * 插件于是按 schema 默认值挂载 —— 默认是空数组，语义正好是「全部启用」，
 * 用户配好的禁用就这么静默没了，没有任何提示。
 *
 * 语义与之前一致：**空数组 = 全部启用**。
 *
 * @module dsh-connect-astudio/model-store
 */

import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** 磁盘上的形状；`version` 留作以后改结构时的门。 */
interface StoreFile {
  version: number
  disabledModels: string[]
}

/** DSH 数据目录（`$DSH_HOME`，缺省 `~/.dsh`）。 */
function dshDataDir(home?: string): string {
  const configured = home ?? process.env.DSH_HOME
  if (configured !== undefined && configured.trim() !== '') return configured.trim()
  return join(homedir(), '.dsh')
}

/** 模型禁用清单文件。 */
export function astudioModelsPath(home?: string): string {
  return join(dshDataDir(home), '.astudio-models.json')
}

/** 原子写一个 JSON 文件（0600）。 */
async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const body = JSON.stringify(value, null, 2)
  // tmp 名必须唯一：连点开关会并发落库，共用一个 tmp 时先完成的 rename
  // 会把 tmp 挪走，后一个 chmod 就 ENOENT。
  const tmp = `${path}.${process.pid}-${Math.random().toString(36).slice(2, 10)}.tmp`
  try {
    await writeFile(tmp, body, { mode: 0o600 })
    // chmod 只是尽力而为（Windows 上近乎空操作），失败不能把整个流程掀翻。
    await rename(tmp, path)
  } catch {
    await unlink(tmp).catch(() => {})
    await writeFile(path, body, { mode: 0o600 })
  }
}

/** 去掉非字符串与空串，并按首次出现顺序去重。 */
function sanitize(ids: unknown): string[] {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))]
}

/**
 * 模型禁用清单（黑名单）。
 *
 * `blocked()` 必须同步返回：目录是同步读的，换成异步会让 provider 注册后的
 * 第一次选择器查询拿到空清单（= 全部启用），禁用形同虚设。
 */
export class AstudioModelStore {
  private readonly path: string
  /** 内存副本，`blocked()` 的同步来源。 */
  private cached: string[] = []
  private loaded = false
  /**
   * 文件是否存在过。
   *
   * 迁移判断只能看这个、不能看「清单是不是空的」：用户把模型全部重新启用后
   * 清单也是空的，按清单判断会让旧配置里的禁用下次启动又搬回来。
   */
  private found = false
  /** 写盘串行：卡片连点开关会并发 save，共用一条队列才不会被后写覆盖。 */
  private writeChain: Promise<void> = Promise.resolve()

  constructor(path: string) {
    this.path = path
  }

  /**
   * 同步版 load()。
   *
   * **必须在 apply() 里就调用**：卡片的路由在同一时刻注册，shim 却可能再过几百
   * 毫秒才 ready。这中间用户点一下开关，界面拿到的是空清单（全部启用语义），
   * 算出的「下一份清单」会把磁盘上已有的值整份覆盖掉。
   */
  loadSync(): string[] {
    if (this.loaded) return this.cached
    let next: string[]
    let found = false
    try {
      const raw = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<StoreFile>
      next = sanitize(raw.disabledModels)
      found = true
    } catch {
      next = []
    }
    this.cached = next
    this.loaded = true
    this.found = found
    return this.cached
  }

  /** 读一次盘填进内存。启动时调一次即可，之后再调是幂等的。 */
  async load(): Promise<string[]> {
    if (this.loaded) return this.cached
    let next: string[]
    let found = false
    try {
      const raw = JSON.parse(await readFile(this.path, 'utf8')) as Partial<StoreFile>
      next = sanitize(raw.disabledModels)
      found = true
    } catch {
      // 文件不存在 / 坏掉：当作「全部启用」。读失败就把用户模型全禁掉，
      // 比「全部启用」危险得多。
      next = []
    }
    // 读盘期间可能有 save 抢先落库（启动那一刻的并发窗口）：以内存为准。
    if (!this.loaded) {
      this.cached = next
      this.loaded = true
      this.found = found
    }
    return this.cached
  }

  /** 清单文件是否已经存在（决定要不要跑一次性迁移）。 */
  hasFile(): boolean {
    return this.found
  }

  /** 内存里的当前禁用清单（同步，给目录过滤用）。 */
  blocked(): readonly string[] {
    return this.cached
  }

  /** 写清单：先更新内存（下一次目录快照就生效），再落盘。 */
  async save(ids: readonly string[]): Promise<void> {
    const next = sanitize(ids)
    this.cached = next
    this.loaded = true
    this.found = true
    const body: StoreFile = { version: 1, disabledModels: next }
    // 队列本身不能因为某次失败就断掉，失败由调用方拿到。
    const run = this.writeChain.then(
      () => writeJsonAtomic(this.path, body),
      () => writeJsonAtomic(this.path, body),
    )
    this.writeChain = run.then(
      () => undefined,
      () => undefined,
    )
    await run
  }
}
