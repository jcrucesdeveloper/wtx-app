<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ChevronRight } from '@lucide/vue'
import PickCard from '@/components/explore/PickCard.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { openAuthMode } from '@/components/social/AuthForm.vue'
import { useAuthStore } from '@/stores/auth'
import { useExploreStore } from '@/stores/explore'
import {
  LIST_FILTERS,
  LOGGED_OUT_EXAMPLE,
  START_EQUIPMENT,
  START_FOCUS,
  matchesFilter,
  routineFacts,
  startingRoutine,
  type ListFilter,
} from '@/lib/explore'

/**
 * Explore, next to Friends: "Fits you today" (up to three picks, each with
 * its reason), then every routine with muscle-group chips. Before an
 * account: one example and the reason to make one. With too little logged
 * to go on: two questions and one WTX routine to start with.
 */
const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const explore = useExploreStore()

const signedIn = computed(() => auth.isLoggedIn && !!auth.user)

onMounted(() => {
  if (signedIn.value) void explore.load()
})
watch(signedIn, (now) => {
  if (now) void explore.load()
})

const cards = computed(() =>
  explore.picks.flatMap((pick) => {
    const routine = explore.getById(pick.routineId)
    return routine ? [{ routine, reason: pick.reason }] : []
  }),
)

const goodStart = computed(() => {
  const { focus, equipment } = explore.start
  return focus && equipment ? startingRoutine(explore.list, focus, equipment) : undefined
})

const filter = ref<ListFilter>('all')
const rows = computed(() => explore.list.filter((r) => matchesFilter(r, filter.value)))

function exerciseCount(rawText: string) {
  return routineFacts(rawText)?.template.exercises.length ?? 0
}

function createAccount() {
  openAuthMode('signup')
  void router.push({ path: '/social', query: { redirect: '/social?tab=explore' } })
}
</script>

<template>
  <!-- Logged out: one real example, then the account. -->
  <div v-if="!signedIn" class="explore">
    <section class="section">
      <h2 class="heading">{{ t('explore.loggedOut.example') }}</h2>
      <PickCard :routine="LOGGED_OUT_EXAMPLE" still />
    </section>
    <section class="pitch">
      <h2 class="pitch__title">{{ t('explore.loggedOut.title') }}</h2>
      <p class="pitch__body">{{ t('explore.loggedOut.body') }}</p>
      <button type="button" class="button button--primary" @click="createAccount">
        {{ t('explore.loggedOut.create') }}
      </button>
    </section>
  </div>

  <div v-else class="explore">
    <p v-if="explore.offline && explore.list.length" class="offline" role="status">
      {{ t('explore.offline') }}
    </p>

    <div v-if="!explore.list.length && explore.loading" class="section" aria-busy="true">
      <SkeletonBlock width="40%" height="20px" />
      <SkeletonBlock height="132px" radius="xl" />
      <SkeletonBlock height="132px" radius="xl" />
    </div>

    <div v-else-if="!explore.list.length && explore.offline" class="section">
      <p class="quiet">{{ t('explore.loadFailed') }}</p>
      <button type="button" class="button" @click="explore.load()">{{ t('explore.retry') }}</button>
    </div>

    <template v-else-if="explore.list.length">
      <!-- Too little logged to go on: ask, then suggest one. -->
      <section v-if="explore.profile.isNew" class="section">
        <h2 class="heading">{{ t('explore.newUser.focus') }}</h2>
        <div class="chips" role="group" :aria-label="t('explore.newUser.focus')">
          <button
            v-for="focus in START_FOCUS"
            :key="focus"
            type="button"
            class="chip"
            :class="{ 'chip--on': explore.start.focus === focus }"
            :aria-pressed="explore.start.focus === focus"
            @click="explore.setStart({ focus })"
          >
            {{ t(`explore.newUser.focusOptions.${focus}`) }}
          </button>
        </div>
        <h2 class="heading">{{ t('explore.newUser.equipment') }}</h2>
        <div class="chips" role="group" :aria-label="t('explore.newUser.equipment')">
          <button
            v-for="equipment in START_EQUIPMENT"
            :key="equipment"
            type="button"
            class="chip"
            :class="{ 'chip--on': explore.start.equipment === equipment }"
            :aria-pressed="explore.start.equipment === equipment"
            @click="explore.setStart({ equipment })"
          >
            {{ t(`explore.newUser.equipmentOptions.${equipment}`) }}
          </button>
        </div>
        <template v-if="goodStart">
          <h2 class="heading">{{ t('explore.newUser.goodStart') }}</h2>
          <PickCard :routine="goodStart" />
        </template>
      </section>

      <section v-else class="section">
        <h2 class="heading">{{ t('explore.fitsToday') }}</h2>
        <PickCard
          v-for="card in cards"
          :key="card.routine.id"
          :routine="card.routine"
          :reason="card.reason"
        />
        <p v-if="!cards.length" class="quiet">{{ t('explore.noneFit') }}</p>
      </section>

      <section class="section">
        <h2 class="heading">{{ t('explore.allRoutines') }}</h2>
        <div class="chips" role="group" :aria-label="t('explore.filtersAria')">
          <button
            v-for="f in LIST_FILTERS"
            :key="f"
            type="button"
            class="chip"
            :class="{ 'chip--on': filter === f }"
            :aria-pressed="filter === f"
            @click="filter = f"
          >
            {{ t(`explore.filters.${f}`) }}
          </button>
        </div>
        <ul class="rows">
          <li v-for="r in rows" :key="r.id">
            <RouterLink :to="{ name: 'explore-routine', params: { id: r.id } }" class="row">
              <span class="row__text">
                <span class="row__name">{{ r.name }}</span>
                <span class="row__meta">
                  {{ r.authorName }} ·
                  {{
                    r.trainedCount
                      ? t('explore.exercises', exerciseCount(r.rawText))
                      : t('explore.new').toLowerCase()
                  }}
                </span>
              </span>
              <ChevronRight :size="18" :stroke-width="2" class="row__chevron" />
            </RouterLink>
          </li>
        </ul>
        <p v-if="!rows.length" class="quiet">{{ t('explore.empty') }}</p>
      </section>
    </template>

    <p v-else class="quiet">{{ t('explore.empty') }}</p>
  </div>
</template>

<style scoped>
.explore {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
}

.section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.heading {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.quiet {
  font-size: var(--text-small);
  opacity: 0.7;
}

.offline {
  padding: var(--space-3) 14px;
  border-radius: 14px;
  font-size: var(--text-small);
  line-height: 1.4;
  color: var(--color-heading);
  background: var(--color-background-soft);
}

.chips {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  margin: 0 calc(-1 * var(--page-gutter, 0px));
  padding: 0 var(--page-gutter, 0px);
}

.chip {
  flex: none;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--color-border-hover);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-heading);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 700;
  cursor: pointer;
}

.chip--on {
  border-color: var(--color-heading);
  background: var(--color-heading);
  color: var(--color-background);
}

.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 60px;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text);
  text-decoration: none;
}

.row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row__name {
  font-size: var(--text-body);
  font-weight: 700;
  color: var(--color-heading);
}

.row__meta {
  font-size: var(--text-small);
  opacity: 0.7;
}

.row__chevron {
  flex: none;
  opacity: 0.4;
}

.pitch {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pitch__title {
  font-size: var(--text-title);
  font-weight: var(--weight-heavy);
  color: var(--color-heading);
}

.pitch__body {
  font-size: var(--text-body);
  margin-bottom: 8px;
}

.button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 52px;
  padding: 8px 14px;
  border: 1px solid var(--color-border-hover);
  border-radius: 14px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

.button--primary {
  min-height: 56px;
  border: none;
  border-radius: 16px;
  font-size: 16px;
  color: var(--color-on-accent);
  background: var(--color-accent);
}
</style>
