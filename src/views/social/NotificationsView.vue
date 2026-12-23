<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Dumbbell, Heart, UserPlus, Users } from '@lucide/vue'
import AppPage from '@/components/AppPage.vue'
import HeaderLink from '@/components/ui/HeaderLink.vue'
import UserAvatar from '@/components/social/UserAvatar.vue'
import { useActivityStore } from '@/stores/activity'
import { formatPostedAt } from '@/lib/format'
import type { ActivityItem } from '@/lib/activity'

/**
 * Who followed you and who liked your workouts, newest first. What arrived
 * since you last looked stays marked while you're here; opening the list is
 * what clears the count on the bell.
 */
const { t, locale } = useI18n()
const router = useRouter()
const activity = useActivityStore()

/** Before this visit: what's newer than this is marked as new. */
const seenBefore = ref(activity.seenAt)

onMounted(async () => {
  await activity.load()
  seenBefore.value = activity.seenAt
  activity.markSeen()
})

const isNew = (item: ActivityItem) => Date.parse(item.at) > seenBefore.value

function open(item: ActivityItem) {
  // A partner's room: its card on Friends is where you join it.
  if (item.kind === 'trained' && item.routineId) {
    router.push({ name: 'routine-detail', params: { id: item.routineId } })
  } else if (item.kind === 'room') {
    router.push({ name: 'social' })
  } else if (item.kind === 'kudos' && item.sessionId) {
    router.push({ name: 'feed-post', params: { id: item.sessionId } })
  } else {
    router.push({ name: 'profile', params: { id: item.userId } })
  }
}
</script>

<template>
  <AppPage sub :title="t('social.notifications.title')">
    <template #leading>
      <HeaderLink kind="back" fallback="/social" />
    </template>

    <p v-if="activity.loading && activity.items.length === 0" class="muted">
      {{ t('social.feed.loading') }}
    </p>

    <div v-else-if="activity.items.length === 0" class="empty">
      <p class="empty__title">{{ t('social.notifications.emptyTitle') }}</p>
      <p class="empty__hint">{{ t('social.notifications.emptyHint') }}</p>
    </div>

    <ul v-else class="list">
      <li v-for="item in activity.items" :key="`${item.kind}:${item.userId}:${item.at}`">
        <button type="button" class="row" :class="{ 'row--new': isNew(item) }" @click="open(item)">
          <span
            v-if="item.kind === 'trained'"
            class="row__avatar row__avatar--icon"
            aria-hidden="true"
          >
            <Dumbbell :size="20" :stroke-width="2" />
          </span>
          <span v-else class="row__avatar">
            <UserAvatar :id="item.userId" :name="item.name" :size="40" />
            <span class="row__kind" :class="`row__kind--${item.kind}`" aria-hidden="true">
              <Heart
                v-if="item.kind === 'kudos'"
                :size="11"
                :stroke-width="3"
                fill="currentColor"
              />
              <Users v-else-if="item.kind === 'room'" :size="11" :stroke-width="3" />
              <UserPlus v-else :size="11" :stroke-width="3" />
            </span>
          </span>
          <span class="row__text">
            <span v-if="item.kind === 'trained'" class="row__line">
              {{
                t(
                  'explore.bell',
                  { count: item.count ?? 0, name: item.workout ?? '' },
                  item.count ?? 0,
                )
              }}
            </span>
            <span v-else class="row__line">
              <b>{{ item.name }}</b>
              {{
                item.kind === 'room'
                  ? t('social.notifications.room', { workout: item.workout ?? '' })
                  : item.kind === 'kudos'
                    ? item.workout
                      ? t('social.notifications.kudos', { workout: item.workout })
                      : t('social.notifications.kudosNoName')
                    : t('social.notifications.follow')
              }}
            </span>
            <span class="row__time">
              {{
                item.kind === 'trained' ? t('explore.bellWhen') : formatPostedAt(item.at, locale)
              }}
            </span>
          </span>
          <i v-if="isNew(item)" class="row__dot" :aria-label="t('social.notifications.new')" />
        </button>
      </li>
    </ul>
  </AppPage>
</template>

<style scoped>
.list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0;
  margin: 0 -12px;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  padding: 8px 12px;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text);
  text-align: left;
  font: inherit;
  cursor: pointer;
}

.row--new {
  background: color-mix(in srgb, var(--color-accent) 7%, transparent);
}

.row:active {
  background: var(--color-background-mute);
}

.row__avatar {
  position: relative;
  flex-shrink: 0;
}

.row__avatar--icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  color: var(--color-heading);
  background: var(--color-background-mute);
}

/* What happened, as a small mark on the avatar: a heart for kudos, a person for a follow. */
.row__kind {
  position: absolute;
  right: -3px;
  bottom: -3px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--color-background);
  color: #fff;
}

.row__kind--kudos,
.row__kind--room {
  background: var(--color-accent);
}

.row__kind--follow {
  background: var(--color-heading);
  color: var(--color-background);
}

.row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row__line {
  font-size: 15px;
  line-height: 1.35;
}

.row__line b {
  font-weight: 700;
  color: var(--color-heading);
}

.row__time {
  font-size: 13px;
  opacity: 0.7;
}

.row__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
}

.muted {
  opacity: 0.7;
}

.empty {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-8);
}

.empty__title {
  font-size: var(--text-title);
  font-weight: var(--weight-heavy);
  color: var(--color-heading);
}

.empty__hint {
  font-size: var(--text-body);
}
</style>
