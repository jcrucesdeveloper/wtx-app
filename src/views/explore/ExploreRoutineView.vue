<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { EllipsisVertical, Play } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/ui/AppButton.vue'
import QuietState from '@/components/ui/QuietState.vue'
import HeaderLink from '@/components/ui/HeaderLink.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import ExerciseThumb from '@/components/exercise/ExerciseThumb.vue'
import ReportSheet from '@/components/social/ReportSheet.vue'
import { useExerciseName } from '@/composables/useExerciseName'
import { useStartRoutine } from '@/composables/useStartRoutine'
import { useExploreStore } from '@/stores/explore'
import { RoutineLimitError } from '@/stores/routines'
import { estimatedMinutes, hasDone, lastWeights, routineFacts } from '@/lib/explore'
import { formatNumber } from '@/lib/format'

/**
 * A routine on Explore: who made it, how many trained it, about how long it
 * takes, and each exercise with your last weight or "New to you". Train now
 * adds a copy and starts it (asked about at the end); Save just adds it.
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const explore = useExploreStore()
const { startRoutine } = useStartRoutine()
const { exerciseName } = useExerciseName()

const id = computed(() => String(route.params.id))
const routine = computed(() => explore.getById(id.value))
const facts = computed(() => (routine.value ? routineFacts(routine.value.rawText) : null))
const copy = computed(() => explore.copyOf(id.value))

onMounted(() => {
  if (!explore.loaded) void explore.load()
})

const weights = computed(() => lastWeights(explore.log))

function yours(name: string): string | null {
  const w = weights.value.get(name.trim().toLowerCase())
  if (w) return t('explore.routine.you', { weight: `${formatNumber(w.weight)} ${w.unit}`.trim() })
  return hasDone(explore.profile.known, name) ? null : t('explore.routine.newToYou')
}

function amount(e: { kind: string; sets: number; targetReps?: number; durationSeconds?: number }) {
  if (e.kind === 'time') return `${e.sets} × ${e.durationSeconds ?? 0}s`
  return `${e.sets} × ${e.targetReps ?? 0}`
}

const meta = computed(() => {
  if (!routine.value || !facts.value) return ''
  return t('explore.routine.meta', {
    author: routine.value.authorName,
    trained: routine.value.trainedCount
      ? t('explore.trained', routine.value.trainedCount)
      : t('explore.new'),
    minutes: estimatedMinutes(facts.value.template),
  })
})

const message = ref('')

function addCopy(pending: boolean) {
  if (!routine.value) return undefined
  try {
    return explore.addCopy(
      routine.value,
      t('social.copyRoutine.suffix', { friend: routine.value.authorName }),
      pending,
    )
  } catch (e) {
    message.value = t(
      e instanceof RoutineLimitError ? 'explore.routine.limit' : 'explore.routine.failed',
    )
    return undefined
  }
}

function onTrain() {
  const target = copy.value ?? addCopy(true)
  if (target) startRoutine(target.id)
}

function onSave() {
  if (copy.value) {
    explore.keep(copy.value.id)
    void router.push({ name: 'routine-detail', params: { id: copy.value.id } })
    return
  }
  if (addCopy(false)) message.value = t('explore.routine.saved')
}

const menuOpen = ref(false)
const reportOpen = ref(false)
function closeMenu() {
  menuOpen.value = false
}
onMounted(() => document.addEventListener('click', closeMenu))
onBeforeUnmount(() => document.removeEventListener('click', closeMenu))

function onNotForMe() {
  menuOpen.value = false
  explore.markNotForMe(id.value)
  message.value = t('explore.routine.notForMeDone')
}

function onReport() {
  menuOpen.value = false
  reportOpen.value = true
}
</script>

<template>
  <AppPage sub fill :title="routine?.name ?? t('explore.tab')">
    <template #leading>
      <HeaderLink kind="back" />
    </template>
    <template v-if="routine" #actions>
      <div class="menu">
        <button
          type="button"
          class="icon-btn"
          :aria-label="t('explore.routine.menu')"
          @click.stop="menuOpen = !menuOpen"
        >
          <EllipsisVertical :size="20" :stroke-width="2.25" />
        </button>
        <div v-if="menuOpen" class="menu__panel" @click.stop>
          <button type="button" class="menu__item" @click="onNotForMe">
            {{ t('explore.routine.notForMe') }}
          </button>
          <template v-if="routine.authorId">
            <hr class="menu__rule" />
            <button type="button" class="menu__item menu__item--danger" @click="onReport">
              {{ t('explore.routine.report') }}
            </button>
          </template>
        </div>
      </div>
    </template>

    <div v-if="!routine && explore.loading" class="stack" aria-busy="true">
      <SkeletonBlock width="60%" height="32px" />
      <SkeletonBlock height="64px" radius="lg" />
      <SkeletonBlock height="64px" radius="lg" />
    </div>

    <QuietState v-else-if="!routine || !facts" :title="t('explore.routine.gone')">
      <AppButton @click="router.replace({ path: '/social', query: { tab: 'explore' } })">
        {{ t('explore.routine.back') }}
      </AppButton>
    </QuietState>

    <div v-else class="stack">
      <header class="head">
        <h2 class="head__name">{{ routine.name }}</h2>
        <p class="head__meta">{{ meta }}</p>
        <p v-if="facts.template.notes" class="head__notes">{{ facts.template.notes }}</p>
      </header>

      <ul class="list">
        <li v-for="(e, i) in facts.template.exercises" :key="i" class="item">
          <ExerciseThumb :name="e.name" />
          <span class="item__text">
            <span class="item__name">{{ exerciseName(e.name) }}</span>
            <span class="item__amount">{{ amount(e) }}</span>
          </span>
          <span
            v-if="yours(e.name)"
            class="item__you"
            :class="{ 'item__you--new': !weights.has(e.name.trim().toLowerCase()) }"
          >
            {{ yours(e.name) }}
          </span>
        </li>
      </ul>

      <p v-if="message" class="message" role="status">
        {{ message }}
        <RouterLink
          v-if="copy && message === t('explore.routine.saved')"
          :to="{ name: 'routine-detail', params: { id: copy.id } }"
        >
          {{ t('explore.routine.open') }}
        </RouterLink>
      </p>

      <div class="dock">
        <AppButton size="lg" @click="onSave">{{
          copy ? t('explore.routine.open') : t('explore.routine.save')
        }}</AppButton>
        <AppButton variant="primary" size="lg" block @click="onTrain">
          <Play :size="16" :stroke-width="2.5" fill="currentColor" />
          {{ t('explore.routine.trainNow') }}
        </AppButton>
      </div>
    </div>

    <ReportSheet
      v-if="routine?.authorId"
      :open="reportOpen"
      :user-id="routine.authorId"
      :name="routine.authorName"
      :shared-routine-id="routine.id"
      @close="reportOpen = false"
    />
  </AppPage>
</template>

<style scoped>
.icon-btn {
  display: grid;
  place-items: center;
  width: var(--size-touch);
  height: var(--size-touch);
  border: none;
  border-radius: 50%;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.menu {
  position: relative;
  margin-right: -10px;
}

.menu__panel {
  position: absolute;
  top: calc(100% + 4px);
  right: 10px;
  z-index: 5;
  display: flex;
  flex-direction: column;
  min-width: 200px;
  padding: var(--space-1);
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border-hover);
  background: var(--color-background-soft);
  box-shadow: var(--elevation-overlay);
}

.menu__item {
  min-height: var(--size-touch);
  padding: 0 var(--space-3);
  border: none;
  border-radius: var(--radius-md);
  font-size: 15px;
  font-weight: var(--weight-medium);
  text-align: left;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

.menu__item--danger {
  color: var(--color-danger);
}

.menu__rule {
  margin: var(--space-1) var(--space-2);
  border: none;
  border-top: 1px solid var(--color-border);
}

.stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.head__name {
  font-size: var(--text-display);
  font-weight: var(--weight-heavy);
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--color-heading);
}

.head__meta {
  font-size: var(--text-small);
  opacity: 0.75;
}

.head__notes {
  font-size: var(--text-body);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 64px;
  border-bottom: 1px solid var(--color-border);
}

.item__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item__name {
  font-size: var(--text-body);
  font-weight: 700;
  color: var(--color-heading);
}

.item__amount {
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}

.item__you {
  flex: none;
  font-size: var(--text-small);
  font-weight: 700;
  color: var(--color-heading);
  font-variant-numeric: tabular-nums;
}

.item__you--new {
  color: var(--color-accent);
}

.message {
  font-size: var(--text-small);
  color: var(--color-heading);
}

.message a {
  margin-left: 6px;
  font-weight: 700;
  color: var(--color-accent);
}

.dock {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: var(--space-3);
  margin-top: auto;
  padding: var(--space-3) 0;
  background: var(--color-background);
}
</style>
