<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Check, Copy, EllipsisVertical, Play, Share2, SquarePen, Star, Users } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import RoutineSummary from '@/components/routine/RoutineSummary.vue'
import ExerciseList from '@/components/routine/ExerciseList.vue'
import AppButton from '@/components/ui/AppButton.vue'
import QuietState from '@/components/ui/QuietState.vue'
import HeaderLink from '@/components/ui/HeaderLink.vue'
import ShareRoutineSheet from '@/components/share/ShareRoutineSheet.vue'
import EditRoutineSheet from '@/components/wtx/EditRoutineSheet.vue'
import GroupStartSheet from '@/components/routine/GroupStartSheet.vue'
import MoveToSectionSheet from '@/components/routine/MoveToSectionSheet.vue'
import SharedRoutineBox from '@/components/explore/SharedRoutineBox.vue'
import { useAuthStore } from '@/stores/auth'
import { useExploreStore } from '@/stores/explore'
import { isSupabaseConfigured } from '@/services/supabase'
import { useRoutinesStore } from '@/stores/routines'
import { useActiveSessionStore } from '@/stores/activeSession'
import { useStartRoutine } from '@/composables/useStartRoutine'
import { parseTemplateText } from '@/lib/parseRoutine'
import { HapticsService } from '@/services/haptics'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const routines = useRoutinesStore()
const activeSession = useActiveSessionStore()
const { startRoutine } = useStartRoutine()

const id = computed(() => String(route.params.id))
const routine = computed(() => routines.getById(id.value))
const result = computed(() => (routine.value ? parseTemplateText(routine.value.rawText) : null))

const shareName = computed(() => {
  if (!routine.value) return ''
  return result.value?.ok ? result.value.template.name : routine.value.filename
})

const auth = useAuthStore()
const explore = useExploreStore()
/** "Share to Explore" in the share sheet: signed in, your own (not a copy from Explore), not shared yet. */
const exploreTo = computed(() =>
  isSupabaseConfigured &&
  auth.isLoggedIn &&
  !explore.copyFor(id.value) &&
  !explore.sharedRow(id.value)
    ? { name: 'share-routine', params: { id: id.value } }
    : undefined,
)

const favorite = computed(() => routines.isFavorite(id.value))

function toggleFavorite() {
  routines.toggleFavorite(id.value)
  void HapticsService.selection()
}

const showSource = ref(false)
const sourceCopied = ref(false)

async function copySource() {
  if (!routine.value) return
  try {
    await navigator.clipboard.writeText(routine.value.rawText)
    sourceCopied.value = true
    setTimeout(() => (sourceCopied.value = false), 1500)
  } catch {
    /* clipboard blocked — "Show source" leaves the text selectable */
  }
}
const shareOpen = ref(false)
const editOpen = ref(false)
const groupOpen = ref(false)
const moveOpen = ref(false)
const section = computed(() => routines.sectionOf(id.value))

function onMove() {
  menuOpen.value = false
  moveOpen.value = true
}
const menuOpen = ref(false)

function closeMenu() {
  menuOpen.value = false
}
onMounted(() => document.addEventListener('click', closeMenu))
onBeforeUnmount(() => document.removeEventListener('click', closeMenu))

function onPlay() {
  if (!routine.value) return
  startRoutine(routine.value.id)
}

/** Group starts a room, not a workout — so it asks first; the sheet does the rest. */
function onPlayWithFriends() {
  if (!routine.value) return
  groupOpen.value = true
}

/**
 * The routine of the workout in progress can't be deleted: the workout's Back
 * lands here, with this menu where the workout's own (the one that deletes a
 * set) was, so it is the one a tired thumb would hit.
 */
const training = computed(() => activeSession.session?.routineId === id.value)

/** Deletes at once; the undo that follows is the safety net, not a question first. */
function onDelete() {
  menuOpen.value = false
  if (!routine.value || training.value) return
  routines.remove(routine.value.id)
  void HapticsService.medium()
  router.replace('/')
}
</script>

<template>
  <AppPage sub fill :title="t('routineDetail.fallbackTitle')">
    <template #leading>
      <HeaderLink kind="back" />
    </template>
    <template v-if="routine && result" #actions>
      <button
        type="button"
        class="icon-btn"
        :class="{ 'icon-btn--on': favorite }"
        :aria-label="t(favorite ? 'routineDetail.unfavoriteAria' : 'routineDetail.favoriteAria')"
        :aria-pressed="favorite"
        @click="toggleFavorite"
      >
        <Star :size="20" :stroke-width="2.25" :fill="favorite ? 'currentColor' : 'none'" />
      </button>
      <button
        type="button"
        class="icon-btn"
        :aria-label="t('routineDetail.editAria')"
        @click="editOpen = true"
      >
        <SquarePen :size="20" :stroke-width="2.25" />
      </button>
      <button
        type="button"
        class="icon-btn"
        :aria-label="t('routineDetail.shareAria')"
        @click="shareOpen = true"
      >
        <Share2 :size="20" :stroke-width="2.25" />
      </button>
      <div class="menu">
        <button
          type="button"
          class="icon-btn"
          :aria-label="t('routineDetail.optionsAria')"
          @click.stop="menuOpen = !menuOpen"
        >
          <EllipsisVertical :size="20" :stroke-width="2.25" />
        </button>
        <div v-if="menuOpen" class="menu__panel" @click.stop>
          <button type="button" class="menu__item" @click="onMove">
            {{ t('sections.moveTo') }}
          </button>
          <hr class="menu__rule" />
          <button
            type="button"
            class="menu__item menu__item--danger"
            :class="{ 'menu__item--hinted': training }"
            :disabled="training"
            @click="onDelete"
          >
            {{ t('routineDetail.deleteRoutine') }}
            <span v-if="training" class="menu__hint">{{ t('routineDetail.deleteTraining') }}</span>
          </button>
        </div>
      </div>
    </template>

    <QuietState
      v-if="!routine"
      :title="t('routineDetail.notFoundTitle')"
      :hint="t('routineDetail.notFound')"
    >
      <AppButton @click="router.replace('/')">{{ t('routineDetail.backToTrain') }}</AppButton>
    </QuietState>

    <template v-else-if="result">
      <div v-if="result.ok" class="stack">
        <header class="head">
          <h2 class="head__name">{{ result.template.name }}</h2>
          <button
            v-if="section"
            type="button"
            class="head__section"
            :aria-label="`${t('sections.moveTo')}: ${section.name}`"
            @click="moveOpen = true"
          >
            <i class="head__dot" :style="{ background: section.color }" />
            {{ section.name }}
          </button>
          <p v-if="result.template.notes" class="head__notes">{{ result.template.notes }}</p>
          <RoutineSummary :template="result.template" />
        </header>

        <SharedRoutineBox v-if="auth.isLoggedIn" :routine="routine" />

        <ExerciseList :exercises="result.template.exercises" :unit="result.template.unit" />

        <!-- The routine is a text file; this is it. -->
        <section class="text">
          <div class="text__row">
            <button type="button" class="text__toggle" @click="showSource = !showSource">
              {{ showSource ? t('routineDetail.hideSource') : t('routineDetail.showSource') }}
            </button>
            <button
              type="button"
              class="icon-btn"
              :aria-label="t('routineDetail.copySourceAria')"
              @click="copySource"
            >
              <component :is="sourceCopied ? Check : Copy" :size="18" :stroke-width="2.25" />
            </button>
            <span class="text__copied" role="status">
              {{ sourceCopied ? t('routineDetail.sourceCopied') : '' }}
            </span>
          </div>
          <pre v-if="showSource" class="source">{{ routine.rawText }}</pre>
        </section>

        <!-- Where the thumb is: start alone, or with someone. -->
        <div class="dock">
          <AppButton
            size="lg"
            :aria-label="t('routineDetail.playFriendsAria')"
            @click="onPlayWithFriends"
          >
            <Users :size="20" :stroke-width="2.25" />
          </AppButton>
          <!-- `start-btn` only so the existing capture scripts still find it. -->
          <AppButton variant="primary" size="lg" block class="start-btn" @click="onPlay">
            <Play :size="16" :stroke-width="2.5" fill="currentColor" />
            {{ t('routine.startButton') }}
          </AppButton>
        </div>
      </div>

      <div v-else class="stack">
        <p class="error">{{ result.error }}</p>
        <pre class="source">{{ routine.rawText }}</pre>
      </div>
    </template>

    <template v-if="routine">
      <ShareRoutineSheet
        v-model:open="shareOpen"
        :raw-text="routine.rawText"
        :name="shareName"
        :explore-to="exploreTo"
      />
      <EditRoutineSheet v-model:open="editOpen" :routine-id="routine.id" />
      <GroupStartSheet v-model:open="groupOpen" :routine-id="routine.id" :name="shareName" />
      <MoveToSectionSheet v-model:open="moveOpen" :routine-id="routine.id" />
    </template>
  </AppPage>
</template>

<style scoped>
.icon-btn {
  display: grid;
  place-items: center;
  width: var(--size-touch);
  height: var(--size-touch);
  flex-shrink: 0;
  border: none;
  border-radius: 50%;
  color: var(--color-text);
  background: transparent;
  cursor: pointer;
}

.icon-btn:active {
  background: var(--color-background-mute);
}

/* A favourite: the star is filled, in the ink that leads. */
.icon-btn--on {
  color: var(--color-heading);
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

/* The one destructive item sits apart from the rest. */
.menu__rule {
  margin: var(--space-1) var(--space-2);
  border: none;
  border-top: 1px solid var(--color-border);
}

.menu__item--hinted {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-block: var(--space-2);
}

.menu__item--hinted:disabled {
  opacity: 0.6;
  cursor: default;
}

.menu__hint {
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  color: var(--color-text);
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
  gap: var(--space-3);
}

.head__name {
  font-size: var(--text-display);
  font-weight: var(--weight-heavy);
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--color-heading);
}

/* The section it's filed under, in its colour; tap to move it. */
.head__section {
  align-self: flex-start;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  margin-top: -6px;
  padding: 0 12px 0 10px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: var(--text-small);
  font-weight: var(--weight-medium);
  color: var(--color-heading);
  background: var(--color-background-mute);
  cursor: pointer;
}

.head__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.head__notes {
  margin-top: -6px;
  font-size: var(--text-body);
}

.text__row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.text__copied {
  font-size: var(--text-small);
  font-weight: var(--weight-medium);
  color: var(--color-heading);
}

.text__toggle {
  min-height: var(--size-touch);
  border: none;
  padding: 0;
  font: inherit;
  font-size: var(--text-small);
  font-weight: var(--weight-medium);
  color: var(--color-text);
  background: transparent;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.source {
  margin-top: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  font-size: var(--text-small);
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--color-heading);
  background: var(--color-background-soft);
  user-select: text;
  -webkit-user-select: text;
}

.dock {
  position: sticky;
  bottom: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  margin: auto calc(var(--space-5) * -1) calc(var(--space-6) * -1);
  padding: var(--space-3) var(--space-5) var(--space-4);
  border-top: 1px solid var(--color-border);
  background: var(--color-background);
}

.msg {
  font-size: var(--text-body);
}

.error {
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
