<script lang="ts">
import { reactive } from 'vue'

/**
 * Kept outside the component so the form (and which mode it's in) survives a
 * trip to the Terms / Privacy pages and back. Never persisted.
 */
const draft = reactive({
  mode: 'login' as 'login' | 'signup' | 'forgot',
  name: '',
  email: '',
  password: '',
  consent: false,
})

/** Opens the form already on log in or sign up, for a caller that has asked which. */
export function openAuthMode(mode: 'login' | 'signup') {
  draft.mode = mode
}

/** Opens the form on "forgot password" — e.g. from an expired reset link. */
export function openForgotPassword() {
  draft.mode = 'forgot'
}
</script>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check } from '@lucide/vue'
import ConsentNotice from '@/components/social/ConsentNotice.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { NAME_MAX } from '@/lib/profileFields'
import {
  PASSWORD_MIN,
  RULE_PARAMS,
  emailError,
  nameError,
  passwordError,
  suggestEmail,
} from '@/lib/authFields'

const emit = defineEmits<{
  /** Logged in (or signed up) and the first sync has run. */
  done: []
}>()

const { t } = useI18n()
const auth = useAuthStore()
const sync = useSyncStore()

type Field = 'name' | 'email' | 'password' | 'consent'
const FIELDS: Field[] = ['name', 'email', 'password', 'consent']

const phase = ref<'form' | 'working' | 'syncing' | 'confirm-email' | 'reset-sent'>('form')
/** One message per field, shown under it. Empty when the field is fine. */
const errors = reactive<Record<Field, string>>({ name: '', email: '', password: '', consent: '' })
/** A problem that isn't one field's (wrong credentials, rate limit…), shown above the button. */
const formError = ref('')
/** An email Supabase said already has an account: stays an error until it's changed. */
const takenEmail = ref('')
/** `ana@gmail.com` when `ana@gmial.com` was typed. */
const suggestion = ref('')
const formEl = ref<HTMLFormElement>()

/** Offer to log in with that email instead. */
const emailTaken = computed(() => !!takenEmail.value && draft.email.trim() === takenEmail.value)
const passwordLongEnough = computed(() => draft.password.length >= PASSWORD_MIN)
/** Only counts down near the limit, so it isn't noise the rest of the time. */
const showNameCount = computed(() => draft.name.length >= NAME_MAX - 4)

function clearErrors() {
  for (const field of FIELDS) errors[field] = ''
  formError.value = ''
  takenEmail.value = ''
  suggestion.value = ''
}

function setMode(mode: 'login' | 'signup' | 'forgot') {
  draft.mode = mode
  clearErrors()
  phase.value = 'form'
}

/** The i18n key of what's wrong with a field in the current mode, '' if nothing. */
function problem(field: Field): string {
  if (field === 'name') return draft.mode === 'signup' ? nameError(draft.name) : ''
  if (field === 'email') {
    if (draft.mode === 'signup' && emailTaken.value) return 'auth.errors.emailTaken'
    return emailError(draft.email)
  }
  if (field === 'password') {
    return draft.mode === 'forgot' ? '' : passwordError(draft.password, draft.mode === 'signup')
  }
  return draft.mode === 'signup' && !draft.consent ? 'auth.errors.consentRequired' : ''
}

/** Checks one field: on leaving it, on submit, and as it's corrected once it has an error. */
function check(field: Field) {
  const key = problem(field)
  errors[field] = key ? t(key, RULE_PARAMS) : ''
  if (field === 'email') suggestion.value = key ? '' : suggestEmail(draft.email)
}

// Errors only appear once a field is left (or on submit), never mid-typing;
// once one shows, it updates live so it goes away the moment it's fixed.
watch(
  () => [draft.name, draft.email, draft.password, draft.consent],
  () => {
    for (const field of FIELDS) {
      if (errors[field] || (field === 'email' && suggestion.value)) check(field)
    }
  },
)

function useSuggestion() {
  draft.email = suggestion.value
  suggestion.value = ''
}

async function focusFirstError() {
  await nextTick()
  formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

/** Puts a Supabase error on the field it's about, or above the button. */
function showServerError(e: unknown) {
  const code = (e as { code?: string })?.code ?? ''
  if (code === 'user_already_exists' || code === 'email_exists') {
    takenEmail.value = draft.email.trim()
    errors.email = t('auth.errors.emailTaken')
  } else if (code === 'email_address_invalid') {
    errors.email = t('auth.errors.emailInvalid')
  } else if (code === 'weak_password') {
    errors.password = t('auth.errors.weakPassword', RULE_PARAMS)
  } else if (code === 'invalid_credentials') {
    formError.value = t('auth.errors.invalidCredentials')
  } else if (code === 'email_not_confirmed') {
    formError.value = t('auth.errors.emailNotConfirmed')
  } else if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    formError.value = t('auth.errors.rateLimited')
  } else {
    formError.value = (e as { message?: string })?.message || t('auth.errors.generic')
  }
}

async function submit() {
  formError.value = ''
  FIELDS.forEach(check)
  if (FIELDS.some((field) => errors[field])) {
    await focusFirstError()
    return
  }

  phase.value = 'working'
  try {
    if (draft.mode === 'forgot') {
      await auth.requestPasswordReset(draft.email)
      phase.value = 'reset-sent'
      return
    }
    if (draft.mode === 'signup') {
      const result = await auth.signUp(draft.email, draft.password, draft.name)
      if (result === 'confirm-email') {
        phase.value = 'confirm-email'
        return
      }
    } else {
      await auth.signIn(draft.email, draft.password)
    }

    // First sync uploads what's on the device (and pulls what's in the account).
    phase.value = 'syncing'
    await sync.syncNow()

    Object.assign(draft, { mode: 'login', name: '', email: '', password: '', consent: false })
    clearErrors()
    phase.value = 'form'
    emit('done')
  } catch (e) {
    showServerError(e)
    phase.value = 'form'
    await focusFirstError()
  }
}
</script>

<template>
  <div v-if="phase === 'confirm-email'" class="notice">
    <p>{{ t('auth.confirmEmail') }}</p>
    <button type="button" class="primary" @click="setMode('login')">{{ t('auth.logIn') }}</button>
  </div>

  <div v-else-if="phase === 'reset-sent'" class="notice">
    <p>{{ t('auth.forgot.sent', { email: draft.email.trim() }) }}</p>
    <button type="button" class="primary" @click="setMode('login')">
      {{ t('auth.forgot.backToLogIn') }}
    </button>
  </div>

  <p v-else-if="phase === 'syncing'" class="notice">{{ t('auth.syncing') }}</p>

  <form v-else ref="formEl" class="form" novalidate @submit.prevent="submit">
    <h2 class="title">
      {{
        draft.mode === 'login'
          ? t('auth.logIn')
          : draft.mode === 'signup'
            ? t('auth.signUp')
            : t('auth.forgot.title')
      }}
    </h2>

    <p v-if="draft.mode === 'forgot'" class="hint">{{ t('auth.forgot.hint') }}</p>

    <div v-if="draft.mode === 'signup'" class="field">
      <div class="field__top">
        <label class="field__label" for="auth-name">{{ t('auth.displayName') }}</label>
        <span v-if="showNameCount" class="field__count"
          >{{ draft.name.length }}/{{ NAME_MAX }}</span
        >
      </div>
      <input
        id="auth-name"
        v-model="draft.name"
        :maxlength="NAME_MAX"
        autocomplete="nickname"
        required
        :placeholder="t('auth.displayNamePlaceholder')"
        :aria-invalid="!!errors.name"
        :aria-describedby="errors.name ? 'auth-name-error' : undefined"
        @blur="check('name')"
      />
      <p v-if="errors.name" id="auth-name-error" class="error">{{ errors.name }}</p>
    </div>

    <div class="field">
      <label class="field__label" for="auth-email">{{ t('auth.email') }}</label>
      <input
        id="auth-email"
        v-model="draft.email"
        type="email"
        :autocomplete="draft.mode === 'login' ? 'username' : 'email'"
        inputmode="email"
        autocapitalize="off"
        spellcheck="false"
        required
        :placeholder="t('auth.emailPlaceholder')"
        :aria-invalid="!!errors.email"
        :aria-describedby="
          errors.email ? 'auth-email-error' : suggestion ? 'auth-email-hint' : undefined
        "
        @blur="check('email')"
      />
      <p v-if="errors.email" id="auth-email-error" class="error">
        {{ errors.email }}
        <button v-if="emailTaken" type="button" class="switch__link" @click="setMode('login')">
          {{ t('auth.logInInstead') }}
        </button>
      </p>
      <i18n-t
        v-else-if="suggestion"
        id="auth-email-hint"
        keypath="auth.emailSuggestion"
        tag="p"
        class="hint"
      >
        <template #email>
          <button type="button" class="switch__link" @click="useSuggestion">
            {{ suggestion }}
          </button>
        </template>
      </i18n-t>
    </div>

    <div v-if="draft.mode !== 'forgot'" class="field">
      <label class="field__label" for="auth-password">{{ t('auth.password') }}</label>
      <PasswordInput
        id="auth-password"
        v-model="draft.password"
        :autocomplete="draft.mode === 'signup' ? 'new-password' : 'current-password'"
        required
        :aria-invalid="!!errors.password"
        :aria-describedby="
          errors.password
            ? 'auth-password-error'
            : draft.mode === 'signup'
              ? 'auth-password-rule'
              : undefined
        "
        @blur="check('password')"
      />
      <p v-if="errors.password" id="auth-password-error" class="error">{{ errors.password }}</p>
      <p
        v-else-if="draft.mode === 'signup'"
        id="auth-password-rule"
        class="rule"
        :class="{ 'rule--met': passwordLongEnough }"
      >
        <Check :size="14" :stroke-width="3" aria-hidden="true" />
        {{ t('auth.passwordHint', RULE_PARAMS) }}
      </p>
    </div>

    <button
      v-if="draft.mode === 'login'"
      type="button"
      class="switch__link forgot"
      @click="setMode('forgot')"
    >
      {{ t('auth.forgotLink') }}
    </button>

    <ConsentNotice v-if="draft.mode === 'signup'" v-model="draft.consent" :error="errors.consent" />

    <p v-if="formError" class="error" role="alert">{{ formError }}</p>

    <button type="submit" class="primary" :disabled="phase === 'working'">
      {{
        phase === 'working'
          ? t('auth.working')
          : draft.mode === 'login'
            ? t('auth.logIn')
            : draft.mode === 'signup'
              ? t('auth.signUp')
              : t('auth.forgot.send')
      }}
    </button>

    <p class="switch">
      <template v-if="draft.mode === 'login'">
        {{ t('auth.noAccount') }}
        <button type="button" class="switch__link" @click="setMode('signup')">
          {{ t('auth.signUp') }}
        </button>
      </template>
      <template v-else-if="draft.mode === 'signup'">
        {{ t('auth.haveAccount') }}
        <button type="button" class="switch__link" @click="setMode('login')">
          {{ t('auth.logIn') }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="switch__link" @click="setMode('login')">
          {{ t('auth.forgot.backToLogIn') }}
        </button>
      </template>
    </p>
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.title {
  font-size: var(--text-display);
  font-weight: var(--weight-heavy);
  color: var(--color-heading);
  letter-spacing: -0.02em;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field__top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.field__label {
  font-size: var(--text-small);
  font-weight: var(--weight-medium);
}

.field__count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}

input,
.password-input :deep(input) {
  width: 100%;
  font-family: inherit;
  font-size: var(--text-body);
  padding: 0 14px;
  border-radius: 14px;
  border: 1px solid transparent;
  background: var(--color-background-soft);
  color: var(--color-heading);
  min-height: var(--size-control);
}

.error {
  font-size: 13px;
  color: var(--color-danger);
}

.rule {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  opacity: 0.75;
}

/* Grey until the password is long enough, then a green tick. */
.rule svg {
  opacity: 0.35;
}

.rule--met {
  color: var(--color-success);
  opacity: 1;
}

.rule--met svg {
  opacity: 1;
}

.primary {
  border: none;
  border-radius: var(--radius-lg);
  padding: 0 var(--space-5);
  font-size: var(--text-body);
  font-weight: 700;
  color: var(--color-on-accent);
  background: var(--color-accent);
  cursor: pointer;
  min-height: var(--size-action);
}

.primary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.switch {
  text-align: center;
  font-size: 13px;
  opacity: 0.85;
}

.switch__link {
  border: none;
  background: transparent;
  padding: 0 2px;
  font: inherit;
  font-weight: 700;
  color: var(--color-heading);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.forgot {
  align-self: flex-end;
  margin-top: -6px;
  font-size: 13px;
}

.hint {
  font-size: 13px;
  opacity: 0.75;
}

.notice {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 48px 8px;
  text-align: center;
  font-size: 14px;
  color: var(--color-heading);
}
input:focus,
.password-input :deep(input:focus) {
  border-color: var(--color-border-hover);
  outline: none;
}

input[aria-invalid='true'],
.password-input :deep(input[aria-invalid='true']) {
  border-color: var(--color-danger);
}
</style>
