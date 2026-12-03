<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, BookmarkPlus, EllipsisVertical } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import QuietState from '@/components/ui/QuietState.vue'
import LoggedExerciseList from '@/components/session/LoggedExerciseList.vue'
import FeedPostSummary from '@/components/social/FeedPostSummary.vue'
import FeedKudosButton from '@/components/social/FeedKudosButton.vue'
import FeedPostMenu from '@/components/social/FeedPostMenu.vue'
import SavedRoutineNote from '@/components/social/SavedRoutineNote.vue'
import { useAuthStore } from '@/stores/auth'
import { useFeedStore } from '@/stores/feed'
import { useSaveRoutineCopy, type SaveRoutineCopyResult } from '@/composables/useSaveRoutineCopy'
import { formatPostedAt } from '@/lib/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const feed = useFeedStore()

const id = computed(() => String(route.params.id))
const post = computed(() => feed.getPost(id.value))
const loading = ref(false)

// ⋯ on someone else's post → save its routine, report it, or block its author (the same menu
// as on its feed card).
const isMine = computed(() => post.value?.posterId === auth.user?.id)
const menuOpen = ref(false)

// "Save to my library" on someone else's post: a copy of the routine they followed.
const { saveCopy } = useSaveRoutineCopy()
const saved = ref<SaveRoutineCopyResult | null>(null)

/** The result line under the post, brought into view when the save came from the ⋯ menu. */
const copyEl = ref<HTMLElement | null>(null)

function saveToLibrary() {
  if (post.value) saved.value = saveCopy(post.value)
}

async function saveFromMenu() {
  menuOpen.value = false
  saveToLibrary()
  await nextTick()
  copyEl.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

watch(id, () => (saved.value = null))

// Opened from the feed the post is already loaded; on a deep link or reload, fetch it.
watch(
  id,
  async (sessionId) => {
    if (feed.getPost(sessionId)) return
    loading.value = true
    try {
      await feed.loadPost(sessionId)
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

function goBack() {
  if (window.history.state?.back) router.back()
  else router.replace({ name: 'social' })
}
</script>

<template>
  <AppPage sub :title="post?.session.name ?? t('social.feed.postTitle')">
    <template #leading>
      <button
        type="button"
        class="icon-btn"
        :aria-label="t('social.feed.backAria')"
        @click="goBack"
      >
        <ArrowLeft :size="20" :stroke-width="2.25" />
      </button>
    </template>
    <template v-if="post && !isMine" #actions>
      <button
        type="button"
        class="icon-btn icon-btn--action"
        :aria-label="t('social.moderation.postMoreAria')"
        @click="menuOpen = true"
      >
        <EllipsisVertical :size="18" :stroke-width="2.25" />
      </button>
    </template>

    <p v-if="loading" class="msg">{{ t('social.feed.loading') }}</p>
    <QuietState
      v-else-if="!post"
      :title="t('social.feed.notFoundTitle')"
      :hint="t('social.feed.notFound')"
    />

    <div v-else class="stack">
      <div class="byline">
        <span class="byline__name">{{ post.posterName }}</span>
        <span class="byline__date">{{ formatPostedAt(post.createdAt, locale) }}</span>
      </div>

      <FeedPostSummary :post="post" />

      <p v-if="post.session.notes" class="notes">{{ post.session.notes }}</p>

      <LoggedExerciseList :exercises="post.session.exercises" :unit="post.session.unit" />

      <FeedKudosButton :post="post" />

      <div v-if="!isMine" ref="copyEl" class="copy">
        <button
          v-if="saved?.status !== 'saved'"
          type="button"
          class="copy__btn"
          @click="saveToLibrary"
        >
          <BookmarkPlus :size="18" :stroke-width="2.25" />
          {{ t('social.copyRoutine.action') }}
        </button>
        <SavedRoutineNote v-if="saved" :result="saved" />
      </div>
    </div>

    <FeedPostMenu
      v-if="post && !isMine"
      :post="post"
      :open="menuOpen"
      :can-save="saved?.status !== 'saved'"
      @close="menuOpen = false"
      @save="saveFromMenu"
      @blocked="goBack"
    />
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
  background: transparent;
  color: var(--color-heading);
  cursor: pointer;
  margin-left: -10px;
}

.icon-btn:active {
  background: var(--color-background-mute);
}

/* Matches ProfileView's header actions: a full 44px target, flush right. */
.icon-btn--action {
  width: 44px;
  height: 44px;
  margin-left: 0;
}

.msg {
  font-size: 13px;
  opacity: 0.6;
  padding: 8px 0;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}

.byline {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.byline__name {
  font-size: 15px;
  font-weight: 700;
  color: var(--color-heading);
}

.byline__date {
  font-size: 12px;
  opacity: 0.6;
}

.copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.copy__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--color-border-hover);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
  color: var(--color-heading);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.copy__btn:active {
  background: var(--color-background-mute);
}

.notes {
  font-size: 13px;
  white-space: pre-wrap;
  opacity: 0.8;
}
</style>
