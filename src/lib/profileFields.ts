/** Mirrors the `profiles.display_name` check constraint. */
export const NAME_MAX = 24
/** Letters or numbers a name needs, so "." or "--" can't be a name. */
export const NAME_MIN = 2
/** Mirrors the `profiles.bio` check constraint. */
export const BIO_MAX = 150

/** Letters (any language), numbers, spaces and . _ - ' only. */
const NAME_CHARS = /^[\p{L}\p{M}\p{N} ._'-]+$/u
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/gu

/** 2–24 characters once trimmed, allowed characters only, at least 2 letters or numbers. */
export function isValidDisplayName(name: string): boolean {
  const n = name.trim()
  return (
    n.length <= NAME_MAX &&
    NAME_CHARS.test(n) &&
    (n.match(LETTER_OR_NUMBER)?.length ?? 0) >= NAME_MIN
  )
}

/** A bio is optional; it only has to fit once trimmed. */
export function isValidBio(bio: string): boolean {
  return bio.trim().length <= BIO_MAX
}
