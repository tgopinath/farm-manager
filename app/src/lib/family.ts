/**
 * Family links. Each animal can name its sire (father) and dam (mother) with
 * `sireId` and `damId`; a birth recorded in the app fills both in.
 */
type A = { id: string; sireId?: string; damId?: string; [k: string]: any }

/**
 * Three generations as rows: [self], [sire, dam], [sire's sire, sire's dam, dam's sire, dam's dam].
 * A missing parent is null.
 */
export function pedigree<T extends A>(animals: T[], id: string, generations = 3): (T | null)[][] {
  const byId = new Map(animals.map((a) => [a.id, a]))
  const rows: (T | null)[][] = [[byId.get(id) ?? null]]
  for (let g = 1; g < generations; g++) {
    rows.push(rows[g - 1].flatMap((a) => [a?.sireId ? byId.get(a.sireId) ?? null : null, a?.damId ? byId.get(a.damId) ?? null : null]))
  }
  return rows
}

/** Animals that name this one as their sire or dam, oldest first. */
export function offspring<T extends A>(animals: T[], id: string): T[] {
  return animals
    .filter((a) => a.sireId === id || a.damId === id)
    .sort((x, y) => String(x.birthDate ?? '').localeCompare(String(y.birthDate ?? '')))
}

/** Ancestor ids up to `depth` generations back. */
function ancestors(byId: Map<string, A>, id: string | undefined, depth: number, out = new Set<string>()) {
  const a = id ? byId.get(id) : undefined
  if (!a || depth <= 0) return out
  for (const p of [a.sireId, a.damId]) {
    if (!p || out.has(p)) continue
    out.add(p)
    ancestors(byId, p, depth - 1, out)
  }
  return out
}

/**
 * True when two animals are close kin: one is the other's parent or grandparent,
 * or they share a parent or grandparent. Used to warn before mating them.
 */
export function related(animals: A[], x?: string, y?: string) {
  if (!x || !y || x === y) return false
  const byId = new Map(animals.map((a) => [a.id, a]))
  const ax = ancestors(byId, x, 2)
  const ay = ancestors(byId, y, 2)
  if (ax.has(y) || ay.has(x)) return true
  for (const id of ax) if (ay.has(id)) return true
  return false
}
