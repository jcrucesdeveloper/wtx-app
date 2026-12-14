import { describe, it, expect } from 'vitest'
import { emailError, nameError, passwordError, suggestEmail } from '../authFields'

describe('emailError', () => {
  it('asks for an email when empty', () => {
    expect(emailError('  ')).toBe('auth.errors.emailRequired')
  })

  it('accepts a normal address, with stray spaces around it', () => {
    expect(emailError(' ana@example.com ')).toBe('')
    expect(emailError('ana.b+gym@mail.co.uk')).toBe('')
  })

  it('flags addresses that cannot work', () => {
    for (const bad of ['ana', 'ana@', 'ana@gmail', '@gmail.com', 'ana @gmail.com', 'ana@gmail.c']) {
      expect(emailError(bad)).toBe('auth.errors.emailInvalid')
    }
    expect(emailError(`${'a'.repeat(250)}@x.com`)).toBe('auth.errors.emailInvalid')
  })
})

describe('passwordError', () => {
  it('only needs something typed to log in', () => {
    expect(passwordError('', false)).toBe('auth.errors.passwordRequired')
    expect(passwordError('abc', false)).toBe('')
  })

  it('needs at least 6 characters for a new password', () => {
    expect(passwordError('abcde', true)).toBe('auth.errors.weakPassword')
    expect(passwordError('abcdef', true)).toBe('')
  })

  it('refuses more than 72 bytes, counting accented letters as two', () => {
    expect(passwordError('a'.repeat(72), true)).toBe('')
    expect(passwordError('a'.repeat(73), true)).toBe('auth.errors.passwordTooLong')
    expect(passwordError('ñ'.repeat(37), true)).toBe('auth.errors.passwordTooLong')
  })
})

describe('nameError', () => {
  it('asks for a name when empty, and flags one that breaks the rules', () => {
    expect(nameError('   ')).toBe('auth.errors.nameEmpty')
    expect(nameError(' Ana ')).toBe('')
    expect(nameError('.')).toBe('auth.errors.nameRequired')
    expect(nameError('a'.repeat(25))).toBe('auth.errors.nameRequired')
  })
})

describe('suggestEmail', () => {
  it('fixes a one-letter slip in a popular domain', () => {
    expect(suggestEmail('ana@gmial.com')).toBe('ana@gmail.com')
    expect(suggestEmail('ana@gmail.con')).toBe('ana@gmail.com')
    expect(suggestEmail('ana@gmai.com')).toBe('ana@gmail.com')
    expect(suggestEmail('ana@hotmial.com')).toBe('ana@hotmail.com')
    expect(suggestEmail('Ana.B@Outlok.com')).toBe('Ana.B@outlook.com')
  })

  it('leaves correct and real lookalike domains alone', () => {
    for (const ok of [
      'ana@gmail.com',
      'ana@mail.com',
      'ana@ymail.com',
      'ana@company.cl',
      'ana',
      'ana@',
    ]) {
      expect(suggestEmail(ok)).toBe('')
    }
  })
})
