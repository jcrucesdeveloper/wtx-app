<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/ui/AppButton.vue'
import QuietState from '@/components/ui/QuietState.vue'
import HeaderLink from '@/components/ui/HeaderLink.vue'
import ExerciseThumb from '@/components/exercise/ExerciseThumb.vue'
import { useExerciseName } from '@/composables/useExerciseName'
import { useAuthStore } from '@/stores/auth'
import { useExploreStore } from '@/stores/explore'
import { useRoutinesStore } from '@/stores/routines'
import { parseTemplateText } from '@/lib/parseRoutine'
import { containsBlockedTerms } from '@/lib/contentFilter'

/**
 * "Share Push Day": how it will look on Explore (the first exercises, how
 * many more, your name), what is and isn't shared, and one button. Also
 * where "Update shared copy" lands.
 */
const SHOWN = 3

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const explore = useExploreStore()
const routines = useRoutinesStore()
const { exerciseName } = useExerciseName()

const id = computed(() => String(route.params.id))
const routine = computed(() => routines.getById(id.value))
const template = computed(() => {
  const r = routine.value ? parseTemplateText(routine.value.rawText) : null
  return r?.ok ? r.template : null
})
const shared = computed(() => explore.sharedRow(id.value))
const author = computed(() => auth.profile?.display_name ?? '')

onMounted(() => void explore.loadMine())

const busy = ref(false)
const error = ref('')

async function onShare() {
  if (!routine.value || busy.value) return
  if (containsBlockedTerms(routine.value.rawText)) {
    error.value = t('explore.share.blocked')
    return
  }
  busy.value = true
  error.value = ''
  try {
    await explore.share(routine.value)
    router.replace({ name: 'routine-detail', params: { id: id.value } })
  } catch (e) {
    const message = (e as { message?: string }).message ?? ''
    error.value = t(
      message.includes('objectionable')
        ? 'explore.share.blocked'
        : message.includes('share_limit')
          ? 'explore.share.limit'
          : message.includes('rate_limited')
            ? 'explore.share.rateLimited'
            : 'explore.share.failed',
    )
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppPage
    sub
    fill
    :title="template ? t('explore.share.title', { name: template.name }) : t('explore.share.entry')"
  >
    <template #leading>
      <HeaderLink kind="back" />
    </template>

    <QuietState v-if="!routine || !template" :title="t('routineDetail.notFoundTitle')" />

    <div v-else class="stack">
      <section class="preview">
        <p class="preview__name">{{ template.name }}</p>
        <ul class="preview__list">
          <li v-for="(e, i) in template.exercises.slice(0, SHOWN)" :key="i" class="preview__item">
            <ExerciseThumb :name="e.name" />
            <span>{{ exerciseName(e.name) }}</span>
          </li>
        </ul>
        <p class="preview__more">
          {{
            template.exercises.length > SHOWN
              ? t('explore.share.andMore', { count: template.exercises.length - SHOWN, author })
              : t('explore.share.by', { author })
          }}
        </p>
      </section>

      <p class="privacy">{{ t('explore.share.privacy') }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <div class="dock">
        <AppButton variant="primary" size="lg" block :disabled="busy" @click="onShare">
          {{
            busy
              ? t('explore.share.sharing')
              : shared
                ? t('explore.share.update')
                : t('explore.share.action')
          }}
        </AppButton>
      </div>
    </div>
  </AppPage>
</template>

<style scoped>
.stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
}

.preview__name {
  font-size: var(--text-title);
  font-weight: var(--weight-heavy);
  color: var(--color-heading);
}

.preview__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.preview__item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-weight: 700;
  color: var(--color-heading);
}

.preview__more {
  font-size: var(--text-small);
  opacity: 0.75;
}

.privacy {
  font-size: var(--text-small);
  line-height: 1.45;
}

.error {
  font-size: var(--text-small);
  color: var(--color-danger);
}

.dock {
  margin-top: auto;
  padding: var(--space-3) 0;
}
</style>
