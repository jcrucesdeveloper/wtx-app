<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ChevronRight, RefreshCw, Share2, Star } from '@lucide/vue'
import AuthForm, { openAuthMode } from '@/components/social/AuthForm.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import FeedPostCard from '@/components/social/FeedPostCard.vue'
import UserAvatar from '@/components/social/UserAvatar.vue'
import PartnerRooms from '@/components/social/PartnerRooms.vue'
import WeekSquares from '@/components/social/WeekSquares.vue'
import { useActiveSessionStore } from '@/stores/activeSession'
import { useAuthStore } from '@/stores/auth'
import { useFeedStore } from '@/stores/feed'
import { useModerationStore } from '@/stores/moderation'
import { usePartnersStore } from '@/stores/partners'
import { useRoomStore } from '@/stores/room'
import { useSessionsStore } from '@/stores/sessions'
import { useSyncStore } from '@/stores/sync'
import { useUiStore } from '@/stores/ui'
import { PARTNERS_SHOWN, orderRooms, partnerRows, weekStartStr } from '@/lib/partners'
import { sessionDateStrs } from '@/lib/sessionDates'
import { toDateStr } from '@/lib/sessionStats'
import { formatPostedAt } from '@/lib/format'

/**
 * The Friends tab.
 *
 * Logged out, it shows what an account is for before asking for one — a
 * picture of two people training the same routine live, not a list of
 * features — and the form only appears once you've chosen to continue.
 *
 * Logged in, it's about your training partners, top to bottom: a partner
 * training right now (their room, with a Join; a "Live now" card when they're
 * in more than one), or a way to start one; then everyone's week as seven
 * squares, yours first; then what they shared. With nobody followed yet, the
 * screen's job is getting the first person in, so your code is right there.
 */
const emit = defineEmits<{
  /** Logged in (or signed up) and the first sync has run. */
  authDone: []
}>()

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const feed = useFeedStore()
const moderation = useModerationStore()
const partners = usePartnersStore()
const activeSession = useActiveSessionStore()
const sessions = useSessionsStore()
const room = useRoomStore()
const sync = useSyncStore()
const ui = useUiStore()

// ----- logged out -----
// Arriving from a link that needs an account (a room or follow invite) goes straight to the form.
const formOpen = ref(typeof route.query.redirect === 'string')

function openForm(mode: 'login' | 'signup') {
  openAuthMode(mode)
  formOpen.value = true
}

/** The picture's two people: a friend a set ahead, and you. */
const previewMembers = computed(() => [
  { id: 'preview-friend', name: t('friends.previewFriend'), done: 3 },
  { id: 'preview-you', name: t('friends.previewYou'), done: 2 },
])
const PREVIEW_SETS = 4

// ----- logged in -----
function load() {
  if (!auth.isLoggedIn) return
  void feed.loadFollowing().then(() => partners.loadWeek())
  void feed.loadFeed()
  void partners.loadRooms()
  // Once per account: fills the feed's hidden set in case a blocked account slips through.
  void moderation.loadBlocked()
}
onMounted(load)

// Rooms come and go within minutes: check again while the tab is open.
const ROOMS_REFRESH_MS = 60_000
const roomsTimer = setInterval(() => {
  if (auth.isLoggedIn && document.visibilityState === 'visible') void partners.loadRooms()
}, ROOMS_REFRESH_MS)
onUnmounted(() => clearInterval(roomsTimer))

function onAuthDone() {
  formOpen.value = false
  load()
  emit('authDone')
}

const currentRoom = computed(() =>
  room.room && room.room.status !== 'finished' ? room.room : null,
)

const noFriendsYet = computed(() => !feed.followingLoading && feed.following.length === 0)

/** Your partners' rooms, in the card's order. */
const liveRooms = computed(() => orderRooms(partners.rooms, partners.favoriteSet))

/** One workout at a time: while you're in one, partners' rooms can't be joined. */
const busy = computed(() => !!currentRoom.value || !!activeSession.session)

/** Partners training in a room right now, for the ring on their row. */
const inRoom = computed(() => new Set(partners.rooms.flatMap((r) => r.partner_ids)))

const rows = computed(() =>
  partnerRows(feed.following, partners.recent, partners.favoriteSet, inRoom.value),
)
const shownRows = computed(() => rows.value.slice(0, PARTNERS_SHOWN))

/** Your own week, from this phone's log. */
const myDays = computed(() => {
  const monday = weekStartStr()
  const today = toDateStr(new Date())
  return [...new Set(sessionDateStrs(sessions).filter((d) => d >= monday && d <= today))]
})

function partnerLine(row: (typeof rows.value)[number]): string {
  if (row.inRoom) return t('friends.inRoomNow')
  if (!row.last) return t('friends.nothingLately')
  return `${row.last.session.name} · ${formatPostedAt(row.last.createdAt, locale.value)}`
}

function openProfile(id: string) {
  router.push({ name: 'profile', params: { id } })
}

function seeAll() {
  if (!auth.user) return
  router.push({ name: 'connections', params: { id: auth.user.id }, query: { tab: 'following' } })
}

const myCode = computed(() => auth.inviteCode ?? '')
</script>

<template>
  <!-- Logged out. -->
  <div v-if="!auth.isLoggedIn" class="friends">
    <div v-if="formOpen" class="friends-auth">
      <button type="button" class="back" @click="formOpen = false">
        <ArrowLeft :size="18" :stroke-width="2.25" /> {{ t('legal.back') }}
      </button>
      <AuthForm @done="onAuthDone" />
    </div>

    <template v-else>
      <section class="pitch">
        <h2 class="pitch__title">{{ t('friends.pitchTitle') }}</h2>

        <!-- A picture of the payoff: the same routine, live, each other's sets as they happen. -->
        <div class="preview" role="img" :aria-label="t('friends.previewAria')">
          <div class="preview__head">
            <span class="preview__live"
              ><i class="hero__dot preview__dot" />{{ t('friends.previewLive') }}</span
            >
            <span class="preview__routine">{{ t('friends.previewRoutine') }}</span>
            <span class="preview__clock">24:10</span>
          </div>
          <div v-for="member in previewMembers" :key="member.id" class="preview__row">
            <UserAvatar :id="member.id" :name="member.name" :size="32" />
            <span class="preview__who">
              <span class="preview__name">{{ member.name }}</span>
              <span class="preview__exercise">{{ t('friends.previewExercise') }}</span>
            </span>
            <span class="preview__bar">
              <i :style="{ width: `${(member.done / PREVIEW_SETS) * 100}%` }" />
            </span>
            <span class="preview__sets">{{ member.done }}/{{ PREVIEW_SETS }}</span>
          </div>
        </div>

        <p class="pitch__body">{{ t('friends.pitchBody') }}</p>
      </section>

      <div class="choose">
        <button type="button" class="button button--primary" @click="openForm('signup')">
          {{ t('friends.createAccount') }}
        </button>
        <p class="login">
          {{ t('auth.haveAccount') }}
          <button type="button" class="text-btn" @click="openForm('login')">
            {{ t('auth.logIn') }}
          </button>
        </p>
        <p class="note">{{ t('friends.localNote') }}</p>
      </div>
    </template>
  </div>

  <!-- Logged in. -->
  <div v-else class="friends">
    <!-- Nothing is lost while offline; say so before anything looks broken. -->
    <p v-if="sync.status === 'offline'" class="offline" role="status">{{ t('friends.offline') }}</p>

    <!-- Your own room first: "Continue", the way back to it. -->
    <button
      v-if="currentRoom"
      type="button"
      class="hero"
      @click="router.push({ name: 'room-lobby', params: { id: currentRoom.id } })"
    >
      <span class="hero__label"><i class="hero__dot" />{{ t('social.currentRoom') }}</span>
      <span class="hero__name">{{ currentRoom.routine_name }}</span>
      <span class="hero__meta">
        {{ t(`social.status.${currentRoom.status}`) }} · {{ currentRoom.code }}
      </span>
      <span class="button button--primary hero__action">{{ t('friends.continue') }}</span>
    </button>

    <!-- Partners training right now, with a way in. -->
    <PartnerRooms v-if="liveRooms.length" :rooms="liveRooms" :busy="busy" />

    <!-- Nobody live: start one, or join by code. Small, so the people stay in view. -->
    <div v-if="!currentRoom && !liveRooms.length && !noFriendsYet" class="start">
      <button type="button" class="button button--primary" @click="ui.open('group')">
        {{ t('friends.trainTogether') }}
      </button>
      <button type="button" class="button" @click="router.push({ name: 'room-join' })">
        {{ t('social.joinWithCode') }}
      </button>
    </div>

    <!-- Nobody followed yet: getting the first partner in is the screen's job. -->
    <section v-if="noFriendsYet" class="invite">
      <p class="invite__title">{{ t('friends.firstPartner') }}</p>
      <p class="invite__hint">{{ t('friends.firstPartnerHint') }}</p>
      <p v-if="myCode" class="invite__code">{{ myCode.slice(0, 4) }} {{ myCode.slice(4) }}</p>
      <div class="invite__actions">
        <button type="button" class="button" :disabled="!myCode" @click="ui.open('shareProfile')">
          <Share2 :size="18" :stroke-width="2.25" />
          {{ t('friends.shareCode') }}
        </button>
        <button type="button" class="button" @click="router.push({ name: 'follow' })">
          {{ t('friends.enterCode') }}
        </button>
      </div>
      <!-- What the list will look like, so the empty screen still shows the idea. -->
      <div class="ghost" aria-hidden="true">
        <span class="ghost__avatar" />
        <span class="ghost__lines"><i /><i /></span>
        <WeekSquares :days="[]" />
      </div>
      <button type="button" class="text-btn invite__group" @click="ui.open('group')">
        {{ t('friends.orStartGroup') }}
      </button>
    </section>

    <section v-else>
      <div class="heading-row">
        <h2 class="heading">{{ t('friends.thisWeek') }}</h2>
        <button type="button" class="text-btn" @click="ui.open('shareProfile')">
          {{ t('friends.add') }}
        </button>
      </div>

      <ul class="partners">
        <li class="partner">
          <span class="partner__open">
            <UserAvatar
              v-if="auth.user"
              :id="auth.user.id"
              :name="auth.profile?.display_name ?? '?'"
              :size="40"
            />
            <span class="partner__text">
              <span class="partner__name">{{ t('friends.you') }}</span>
              <span class="partner__line">{{
                t('friends.daysTrained', { count: myDays.length }, myDays.length)
              }}</span>
            </span>
          </span>
          <WeekSquares :days="myDays" />
          <span class="partner__cheer-gap" />
        </li>

        <li v-for="row in shownRows" :key="row.id" class="partner">
          <button type="button" class="partner__open" @click="openProfile(row.id)">
            <span class="partner__avatar" :class="{ 'partner__avatar--live': row.inRoom }">
              <UserAvatar :id="row.id" :name="row.name" :size="40" />
            </span>
            <span class="partner__text">
              <span class="partner__name">
                {{ row.name }}
                <Star
                  v-if="row.favorite"
                  :size="12"
                  :stroke-width="2.5"
                  fill="currentColor"
                  class="partner__star"
                  :aria-label="t('friends.favorite')"
                />
              </span>
              <span class="partner__line" :class="{ 'partner__line--live': row.inRoom }">
                {{ partnerLine(row) }}
              </span>
            </span>
          </button>
          <WeekSquares :days="row.days" />
          <button
            v-if="row.last"
            type="button"
            class="partner__cheer"
            :class="{ 'partner__cheer--on': row.last.kudosByMe }"
            :aria-pressed="row.last.kudosByMe"
            :aria-label="t('friends.cheer', { name: row.name, workout: row.last.session.name })"
            @click="feed.toggleKudos(row.last.sessionId)"
          >
            💪
          </button>
          <span v-else class="partner__cheer-gap" />
        </li>
      </ul>

      <button v-if="rows.length > shownRows.length" type="button" class="see-all" @click="seeAll">
        {{ t('friends.seeAll', { count: rows.length }) }}
        <ChevronRight :size="16" :stroke-width="2.25" />
      </button>
    </section>

    <section>
      <h2 class="heading heading--spaced">{{ t('friends.activity') }}</h2>
      <p v-if="feed.postsError" class="quiet quiet--action">
        {{ t('social.feed.error') }}
        <button type="button" class="text-btn" @click="feed.loadFeed({ force: true })">
          {{ t('social.profile.retry') }}
        </button>
      </p>
      <div
        v-else-if="feed.loadingPosts && feed.posts.length === 0"
        class="feed"
        role="status"
        :aria-label="t('social.feed.loading')"
      >
        <SkeletonBlock v-for="n in 2" :key="n" height="132px" radius="lg" />
      </div>
      <p v-else-if="feed.posts.length === 0" class="quiet">{{ t('friends.feedEmpty') }}</p>
      <div v-else class="feed">
        <FeedPostCard v-for="post in feed.posts" :key="post.sessionId" :post="post" />
        <button
          v-if="feed.hasMore"
          type="button"
          class="button"
          :disabled="feed.loadingPosts"
          @click="feed.loadMore()"
        >
          {{ feed.loadingPosts ? t('social.feed.loading') : t('social.feed.loadMore') }}
        </button>
      </div>
    </section>

    <p class="sync">
      <RefreshCw :size="12" :stroke-width="2.5" />
      {{ t(`account.syncStatus.${sync.status}`) }}
    </p>
  </div>
</template>

<style scoped>
/* Three text sizes, as on Train: 28 (the one thing), 16, 13. */
.friends {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Shared button shape: neutral and outlined by default, one accent per screen. */
.button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 52px;
  padding: 8px 14px;
  border: 1px solid var(--color-border-hover);
  border-radius: 14px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

.button:active {
  transform: scale(0.98);
}

.button:disabled {
  opacity: 0.5;
}

.button--primary {
  min-height: 56px;
  border: none;
  border-radius: 16px;
  font-size: 16px;
  color: var(--color-on-accent);
  background: var(--color-accent);
}

/* Logged out: the reasons first, the form second. */
.pitch {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 8px;
}

.pitch__title {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--color-heading);
}

.pitch__body {
  font-size: 16px;
  line-height: 1.4;
}

.preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 4px 0;
  padding: 16px;
  border-radius: 20px;
  background: var(--color-background-soft);
}

.preview__head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  font-weight: 700;
}

.preview__live {
  display: flex;
  align-items: center;
  gap: 6px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-heading);
}

.preview__dot {
  animation: preview-pulse 1.6s ease-in-out infinite;
}

@keyframes preview-pulse {
  50% {
    opacity: 0.3;
  }
}

@media (prefers-reduced-motion: reduce) {
  .preview__dot {
    animation: none;
  }
}

.preview__routine {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview__clock {
  font-variant-numeric: tabular-nums;
}

.preview__row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.preview__who {
  display: flex;
  flex-direction: column;
  width: 96px;
  min-width: 0;
}

.preview__name {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.preview__exercise {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview__bar {
  flex: 1;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--color-background-mute);
}

.preview__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-accent);
}

.preview__sets {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  font-variant-numeric: tabular-nums;
}

.login {
  margin-top: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 15px;
}

.login .text-btn {
  margin: 0;
  font-size: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.choose {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.note {
  margin-top: 4px;
  text-align: center;
  font-size: 13px;
}

.back {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  margin-bottom: 4px;
  border: none;
  padding: 0;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

/* Logged in: the one container on the screen. */
.hero {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 20px;
  border: none;
  border-radius: 20px;
  text-align: left;
  font: inherit;
  color: inherit;
  background: var(--color-background-soft);
}

button.hero {
  cursor: pointer;
}

.hero__label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
}

.hero__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
}

.hero__name {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--color-heading);
}

.hero__meta {
  margin-top: 6px;
  font-size: 16px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.hero__action {
  margin-top: 18px;
}

.heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.heading {
  font-size: 16px;
  font-weight: 700;
  color: var(--color-heading);
}

.heading--spaced {
  margin-bottom: 12px;
}

.text-btn {
  height: 44px;
  margin-right: -4px;
  padding: 0 4px;
  border: none;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

/* Nobody live: two buttons side by side, the start one accented. */
.start {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.start .button--primary {
  min-height: 52px;
  font-size: 15px;
}

/* Nobody followed yet: the way to get the first person in, on the screen itself. */
.invite {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 20px;
  border-radius: 20px;
  background: var(--color-background-soft);
}

.invite__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-heading);
}

.invite__hint {
  font-size: 13px;
  line-height: 1.45;
}

.invite__code {
  margin: 10px 0 6px;
  font-size: 28px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--color-heading);
  font-variant-numeric: tabular-nums;
  user-select: text;
  -webkit-user-select: text;
}

.invite__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.invite__group {
  align-self: center;
  margin: 4px 0 -8px;
}

.ghost {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
  padding: 10px 0;
  opacity: 0.45;
}

.ghost__avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--color-background-mute);
}

.ghost__lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ghost__lines i {
  height: 9px;
  width: 60%;
  border-radius: 999px;
  background: var(--color-background-mute);
}

.ghost__lines i + i {
  width: 40%;
}

/* The week: one row a person, squares lined up down the right. */
.partners {
  list-style: none;
  padding: 0;
  margin: 4px 0 0;
  display: flex;
  flex-direction: column;
}

.partner {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
}

.partner + .partner {
  border-top: 1px solid var(--color-border);
}

.partner__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border: none;
  font: inherit;
  color: inherit;
  text-align: left;
  background: transparent;
}

button.partner__open {
  cursor: pointer;
}

/* In a room right now: the accent ring, the same signal as the live card above. */
.partner__avatar {
  display: flex;
  flex-shrink: 0;
  border-radius: 50%;
}

.partner__avatar--live {
  box-shadow:
    0 0 0 2px var(--color-background),
    0 0 0 4px var(--color-accent);
}

.partner__text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.partner__name {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.partner__star {
  flex-shrink: 0;
  color: var(--color-accent);
}

.partner__line {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.partner__line--live {
  font-weight: 700;
  color: var(--color-accent);
}

.partner__cheer,
.partner__cheer-gap {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
}

.partner__cheer {
  display: grid;
  place-items: center;
  border: none;
  border-radius: 50%;
  font-size: 16px;
  background: transparent;
  filter: grayscale(1);
  opacity: 0.55;
  cursor: pointer;
}

.partner__cheer--on {
  filter: none;
  opacity: 1;
  background: var(--color-background-soft);
}

.see-all {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
  border: none;
  border-top: 1px solid var(--color-border);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
  background: transparent;
  cursor: pointer;
}

.feed {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.quiet {
  font-size: 13px;
  line-height: 1.45;
}

.quiet--action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.offline {
  padding: var(--space-3) 14px;
  border-radius: 14px;
  font-size: var(--text-small);
  line-height: 1.4;
  color: var(--color-heading);
  background: var(--color-background-soft);
}

.sync {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  opacity: 0.7;
}
</style>
