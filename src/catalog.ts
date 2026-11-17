/**
 * The account's model list.
 *
 * Rows come from the desktop backend's catalog, which is the list AStudio's own
 * picker renders and the only one whose slugs the inference gateway accepts.
 * Nothing secret lives in a row — the credential is the account-wide JWT the
 * shim attaches — so this is a plain name/limit table.
 *
 * @module dsh-connect-astudio/catalog
 */

import type { AstudioModel } from './account.ts'
import type { AstudioWebModel } from './status-paths.ts'

export type { AstudioModel }

export class AstudioCatalog {
  private discovered: AstudioModel[] = []
  private served: AstudioModel[] = []
  private blocked: readonly string[] = []

  /** Models DSH can actually call: the ones the user has not disabled. */
  current(): readonly AstudioModel[] {
    return this.served
  }

  /** Everything the account lists, for the card's table. */
  all(): readonly AstudioModel[] {
    return this.discovered
  }

  /** The catalog row for one wire slug. */
  entry(id: string): AstudioModel | undefined {
    return this.discovered.find(model => model.id === id)
  }

  count(): number {
    return this.served.length
  }

  blockedIds(): readonly string[] {
    return this.blocked
  }

  /** Apply the user's disabled-model list; the filter survives a refresh. */
  setBlocked(ids: readonly string[]): void {
    this.blocked = [...ids]
    this.recompute()
  }

  /**
   * Replace the discovered list with a successful read.
   *
   * An empty list is not accepted: "the account answered with nothing" is a
   * response failure, not a decision to serve nothing, and keeping the previous
   * list is less misleading than emptying the picker over one bad reply.
   */
  accept(models: readonly AstudioModel[]): void {
    if (models.length === 0) return
    this.discovered = [...models]
    this.recompute()
  }

  /** Forget everything — no session means nothing can be served. */
  clear(): void {
    this.discovered = []
    this.recompute()
  }

  /** The browser-safe projection of the list. */
  publicModels(): AstudioWebModel[] {
    return this.discovered.map(model => ({
      id: model.id,
      name: model.name,
      ...model.contextWindow === undefined ? {} : { contextWindow: model.contextWindow },
      ...model.reasoningEfforts === undefined ? {} : { reasoningEfforts: [...model.reasoningEfforts] },
      ...model.supportsImages === true ? { image: true } : {},
    }))
  }

  private recompute(): void {
    this.served = this.discovered.filter(model => !this.blocked.includes(model.id))
  }
}
