/** What {@link nextRoutine} needs to know about each routine on the Train screen. */
export interface RotationItem {
  id: string
  /** Parsed fine, so it can be started. */
  ok: boolean
  favorite: boolean
  sectionId?: string | null
  /** When it was last trained; absent if never. */
  lastAt?: number
}

/**
 * The routine to suggest next.
 *
 * A section is a program, done in the order you gave it: after a routine in a
 * section of two or more, the next one there (Push → Pull → Legs → Push…).
 * Otherwise, the routine trained longest ago (or never): the likeliest one to
 * be next in a rotation. Favourites, when there are any, are that rotation —
 * otherwise a routine you keep around but never do would be suggested every
 * single day.
 *
 * `items` are in the library's stored order; `sectionIds` are the sections
 * that still exist.
 */
export function nextRoutine<T extends RotationItem>(
  items: T[],
  sectionIds: Set<string>,
): T | undefined {
  const ok = items.filter((item) => item.ok)

  const last = ok.reduce<T | undefined>(
    (latest, item) => ((item.lastAt ?? 0) > (latest?.lastAt ?? 0) ? item : latest),
    undefined,
  )
  if (last?.sectionId && sectionIds.has(last.sectionId)) {
    const program = ok.filter((item) => item.sectionId === last.sectionId)
    if (program.length > 1) return program[(program.indexOf(last) + 1) % program.length]
  }

  const favorites = ok.filter((item) => item.favorite)
  const startable = favorites.length ? favorites : ok
  if (!startable.length) return undefined
  return startable.reduce((oldest, item) =>
    (item.lastAt ?? 0) < (oldest.lastAt ?? 0) ? item : oldest,
  )
}
