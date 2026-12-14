<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Check } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import PasswordInput from '@/components/PasswordInput.vue'
import { openForgotPassword } from '@/components/social/AuthForm.vue'
import { useAuthStore } from '@/stores/auth'
import { isSupabaseConfigured } from '@/services/supabase'
import { PASSWORD_MIN, RULE_PARAMS, passwordError } from '@/lib/authFields'

/**
 * Where the password recovery email lands (`resetPasswordForEmail`'s
 * `redirectTo`). The link logs the account in with a recovery session; this
 * page then sets the new password.
 */
const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()

const state = ref<'checking' | 'form' | 'saving' | 'done' | 'expired' | 'invalid'>('checking')
const password = ref('')
const error = ref('')
const longEnough = computed(() => password.value.length >= PASSWORD_MIN)

/** Same rules as sign-up. No "repeat password": the eye button shows what was typed. */
function check() {
  const key = passwordError(password.value, true)
  error.value = key ? t(key, RULE_PARAMS) : ''
}

// Once an error shows, it updates as the password is fixed.
watch(password, () => {
  if (error.value) check()
})

onMounted(async () => {
  if (!isSupabaseConfigured) {
    state.value = 'invalid'
    return
  }
  const result = await auth.completeAuthRedirect(window.location.href)
  if (result.status === 'error') {
    state.value = result.reason
    return
  }
  if (result.status === 'signed-in') {
    // Drop the one-time tokens from the address bar / history.
    await router.replace({ name: 'auth-reset' })
    state.value = 'form'
    return
  }
  state.value = auth.isLoggedIn ? 'form' : 'invalid'
})

function messageFor(e: unknown): string {
  const err = e as { code?: string; name?: string; message?: string }
  if (err?.code === 'weak_password') return t('auth.errors.weakPassword', RULE_PARAMS)
  if (err?.code === 'same_password') return t('auth.reset.samePassword')
  if (err?.name === 'AuthSessionMissingError' || err?.code === 'session_not_found') {
    return t('auth.reset.expired')
  }
  return err?.message || t('auth.errors.generic')
}

async function save() {
  check()
  if (error.value) return
  state.value = 'saving'
  try {
    await auth.updatePassword(password.value)
    password.value = ''
    state.value = 'done'
  } catch (e) {
    error.value = messageFor(e)
    state.value = 'form'
  }
}

function requestNewLink() {
  openForgotPassword()
  router.replace({ name: 'social' })
}
</script>

<template>
  <AppPage :title="t('auth.reset.title')">
    <p v-if="state === 'checking'" class="notice">{{ t('auth.reset.checking') }}</p>

    <div v-else-if="state === 'expired' || state === 'invalid'" class="notice">
      <p>{{ state === 'expired' ? t('auth.reset.expired') : t('auth.reset.invalid') }}</p>
      <button type="button" class="primary" @click="requestNewLink">
        {{ t('auth.reset.requestNew') }}
      </button>
    </div>

    <div v-else-if="state === 'done'" class="notice">
      <p>{{ t('auth.reset.done') }}</p>
      <button type="button" class="primary" @click="router.replace({ name: 'social' })">
        {{ t('auth.reset.continue') }}
      </button>
    </div>

    <form v-else class="form" novalidate @submit.prevent="save">
      <p class="hint">{{ t('auth.reset.hint') }}</p>

      <div class="field">
        <label class="field__label" for="reset-password">{{ t('auth.reset.newPassword') }}</label>
        <PasswordInput
          id="reset-password"
          v-model="password"
          autocomplete="new-password"
          required
          :aria-invalid="!!error"
          :aria-describedby="error ? 'reset-password-error' : 'reset-password-rule'"
          @blur="password && check()"
        />
        <p v-if="error" id="reset-password-error" class="error">{{ error }}</p>
        <p v-else id="reset-password-rule" class="rule" :class="{ 'rule--met': longEnough }">
          <Check :size="14" :stroke-width="3" aria-hidden="true" />
          {{ t('auth.passwordHint', RULE_PARAMS) }}
        </p>
      </div>

      <button type="submit" class="primary" :disabled="state === 'saving'">
        {{ state === 'saving' ? t('auth.working') : t('auth.reset.save') }}
      </button>
    </form>
  </AppPage>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hint {
  font-size: 13px;
  opacity: 0.75;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field__label {
  font-size: var(--text-small);
  font-weight: 700;
  opacity: 0.7;
}

.password-input :deep(input) {
  width: 100%;
  font-family: inherit;
  font-size: 14px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
  color: var(--color-text);
}

.password-input :deep(input[aria-invalid='true']) {
  border-color: var(--color-danger);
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
  border-radius: 14px;
  padding: 14px;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-on-accent);
  background: var(--color-accent);
  cursor: pointer;
  min-height: var(--size-control);
}

.primary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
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
</style>
