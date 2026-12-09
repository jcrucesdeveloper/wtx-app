import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const auth = vi.hoisted(() => ({
  signUp: vi.fn<(email: string, password: string, name: string) => Promise<string>>(),
  signIn: vi.fn<(email: string, password: string) => Promise<void>>(),
  requestPasswordReset: vi.fn<(email: string) => Promise<void>>(),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/sync', () => ({
  useSyncStore: () => ({ syncNow: vi.fn<() => Promise<void>>() }),
}))

let wrapper: VueWrapper

/** A fresh module each time: the form's draft lives at module level. */
async function render(mode: 'login' | 'signup') {
  vi.resetModules()
  const { i18n } = await import('@/i18n')
  i18n.global.locale.value = 'en'
  const { default: AuthForm, openAuthMode } = await import('../AuthForm.vue')
  openAuthMode(mode)
  wrapper = mount(AuthForm, {
    attachTo: document.body,
    global: { plugins: [i18n], stubs: { RouterLink: true } },
  })
}

const text = (id: string) => wrapper.find(`#${id}`).text()
const has = (id: string) => wrapper.find(`#${id}`).exists()

describe('AuthForm', () => {
  beforeEach(() => {
    auth.signUp.mockReset()
    auth.signIn.mockReset()
  })

  afterEach(() => {
    wrapper.unmount()
  })

  it('keeps the button enabled and puts every problem under its own field', async () => {
    await render('signup')
    const button = wrapper.find('button[type="submit"]')
    expect(button.attributes('disabled')).toBeUndefined()

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(text('auth-name-error')).toBe('Enter a name (up to 24 characters).')
    expect(text('auth-email-error')).toBe('Enter your email.')
    expect(text('auth-password-error')).toBe('Enter your password.')
    expect(text('consent-error')).toContain('16 or older')
    expect(wrapper.find('#auth-name').attributes('aria-invalid')).toBe('true')
    expect(document.activeElement?.id).toBe('auth-name')
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('waits until a field is left to complain, then clears the error as it is fixed', async () => {
    await render('signup')
    const email = wrapper.find('#auth-email')

    await email.setValue('ana@')
    expect(has('auth-email-error')).toBe(false)

    await email.trigger('blur')
    expect(text('auth-email-error')).toBe("That email doesn't look right. Check it for typos.")

    await email.setValue('ana@example.com')
    expect(has('auth-email-error')).toBe(false)
  })

  it('ticks the password rule once it is long enough', async () => {
    await render('signup')
    const rule = () => wrapper.find('#auth-password-rule')
    expect(rule().text()).toBe('At least 6 characters')
    expect(rule().classes()).not.toContain('rule--met')

    await wrapper.find('#auth-password').setValue('secret')
    expect(rule().classes()).toContain('rule--met')
  })

  it('offers a fix for a mistyped email domain', async () => {
    await render('signup')
    const email = wrapper.find('#auth-email')
    await email.setValue('ana@gmial.com')
    await email.trigger('blur')
    expect(text('auth-email-hint')).toBe('Did you mean ana@gmail.com?')

    await wrapper.find('#auth-email-hint button').trigger('click')
    expect((email.element as HTMLInputElement).value).toBe('ana@gmail.com')
    expect(has('auth-email-hint')).toBe(false)
  })

  it('offers to log in when the email already has an account', async () => {
    auth.signUp.mockRejectedValue({ code: 'user_already_exists' })
    await render('signup')
    await wrapper.find('#auth-name').setValue('Ana')
    await wrapper.find('#auth-email').setValue('ana@example.com')
    await wrapper.find('#auth-password').setValue('secret1')
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(text('auth-email-error')).toContain('An account with that email already exists.')
    // Leaving the field (as tapping the button does) keeps the offer up.
    await wrapper.find('#auth-email').trigger('blur')
    await wrapper.find('#auth-email-error button').trigger('click')

    expect(wrapper.find('h2').text()).toBe('Log in')
    expect((wrapper.find('#auth-email').element as HTMLInputElement).value).toBe('ana@example.com')
    expect(has('auth-email-error')).toBe(false)
  })

  it('only needs a password typed to log in, and shows wrong credentials above the button', async () => {
    auth.signIn.mockRejectedValue({ code: 'invalid_credentials' })
    await render('login')
    expect(has('auth-password-rule')).toBe(false)
    await wrapper.find('#auth-email').setValue('ana@example.com')
    await wrapper.find('#auth-password').setValue('abc')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(auth.signIn).toHaveBeenCalledWith('ana@example.com', 'abc')
    expect(wrapper.find('[role="alert"]').text()).toBe('Wrong email or password.')
  })
})
