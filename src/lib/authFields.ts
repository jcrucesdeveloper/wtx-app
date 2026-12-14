import { NAME_MAX, NAME_MIN, isValidDisplayName } from '@/lib/profileFields'
import { containsBlockedTerms } from '@/lib/contentFilter'

/**
 * The account form rules, in one place. Each check returns the i18n key of
 * what's wrong, or '' when the value is fine. Pass {@link RULE_PARAMS} to `t()`
 * so the messages show the same numbers.
 */

/** Supabase Auth's minimum password length (dashboard → Authentication → Email). Change both together. */
export const PASSWORD_MIN = 6
/** Supabase Auth refuses passwords over 72 bytes (bcrypt's limit). */
export const PASSWORD_MAX_BYTES = 72
/** The longest address SMTP allows. */
export const EMAIL_MAX = 254

export const RULE_PARAMS = {
  min: PASSWORD_MIN,
  max: NAME_MAX,
  nameMin: NAME_MIN,
  maxPassword: PASSWORD_MAX_BYTES,
}

/** Loose on purpose: something@something.tld. Supabase does the strict check. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function emailError(email: string): string {
  const value = email.trim()
  if (!value) return 'auth.errors.emailRequired'
  if (value.length > EMAIL_MAX || !EMAIL_SHAPE.test(value)) return 'auth.errors.emailInvalid'
  return ''
}

/** `isNew`: sign-up and reset check the rules; log in only needs something typed. */
export function passwordError(password: string, isNew: boolean): string {
  if (!password) return 'auth.errors.passwordRequired'
  if (!isNew) return ''
  if (password.length < PASSWORD_MIN) return 'auth.errors.weakPassword'
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES)
    return 'auth.errors.passwordTooLong'
  return ''
}

export function nameError(name: string): string {
  const value = name.trim()
  if (!value) return 'auth.errors.nameEmpty'
  if (!isValidDisplayName(value)) return 'auth.errors.nameRequired'
  // The server would quietly swap a filtered name for a neutral one; say so up front instead.
  if (containsBlockedTerms(value)) return 'social.moderation.filter.name'
  return ''
}

/** Common providers, checked for one-letter slips (gmial.com, gmail.con, hotmal.com…). */
const POPULAR_DOMAINS = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'yahoo.com',
  'icloud.com',
  'live.com',
  'hotmail.es',
  'outlook.es',
  'yahoo.es',
  'proton.me',
]
/** Real domains one letter away from a popular one: never "correct" these. */
const ALSO_REAL = ['mail.com', 'gmx.com', 'ymail.com', 'me.com', 'msn.com', 'aol.com', 'live.cl']

/**
 * The address with a likely-mistyped domain fixed (`ana@gmial.com` →
 * `ana@gmail.com`), or '' when there's nothing to suggest.
 */
export function suggestEmail(email: string): string {
  const value = email.trim()
  const at = value.lastIndexOf('@')
  if (at < 1) return ''
  const domain = value.slice(at + 1).toLowerCase()
  if (POPULAR_DOMAINS.includes(domain) || ALSO_REAL.includes(domain)) return ''
  const match = POPULAR_DOMAINS.find((d) => oneEditApart(domain, d))
  return match ? `${value.slice(0, at)}@${match}` : ''
}

/** One letter added, removed, changed, or two neighbours swapped. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}
