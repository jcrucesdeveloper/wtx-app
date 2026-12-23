<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bell, Settings } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import AppPage from '@/components/AppPage.vue'
import FriendsHome from '@/components/social/FriendsHome.vue'
import ExploreHome from '@/components/explore/ExploreHome.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import HeaderLink from '@/components/ui/HeaderLink.vue'
import UserAvatar from '@/components/social/UserAvatar.vue'
import { useAuthStore } from '@/stores/auth'
import { useActivityStore } from '@/stores/activity'
import { isSupabaseConfigured } from '@/services/supabase'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const activity = useActivityStore()

const signedIn = computed(() => isSupabaseConfigured && auth.isLoggedIn && !!auth.user)

// The bell's count: refreshed each time Friends opens, and once a login lands.
onMounted(() => {
  if (signedIn.value) void activity.load()
})
watch(signedIn, (now) => {
  if (now) void activity.load()
})

/** Past nine it's "9+": the badge says "there's a lot", not an exact tally. */
const badge = computed(() => (activity.unread > 9 ? '9+' : String(activity.unread)))

/** Friends or Explore, kept in the address (`?tab=explore`) so Back returns to the same one. */
const tab = computed(() => (route.query.tab === 'explore' ? 'explore' : 'friends'))
function setTab(next: 'friends' | 'explore') {
  if (next === tab.value) return
  void router.replace({
    query: { ...route.query, tab: next === 'explore' ? 'explore' : undefined },
  })
}

/** After logging in, return to wherever sent us here (e.g. a join link), else stay on Friends. */
function onAuthDone() {
  const redirect = route.query.redirect
  if (typeof redirect === 'string' && redirect.startsWith('/')) router.replace(redirect)
}
</script>

<template>
  <AppPage :title="t('nav.friends')">
    <!-- Top right, least used to most personal: settings, notifications (the
         bell carries the count, the one thing here that changes), and you at
         the edge, where apps put the account. Logged out, only settings. -->
    <template #actions>
      <div v-if="signedIn && auth.user" class="actions">
        <RouterLink to="/settings" class="icon" :aria-label="t('settings.title')">
          <Settings :size="22" :stroke-width="2" />
        </RouterLink>
        <RouterLink
          :to="{ name: 'notifications' }"
          class="icon"
          :aria-label="
            activity.unread
              ? t('social.notifications.openUnread', { count: activity.unread })
              : t('social.notifications.open')
          "
        >
          <Bell :size="22" :stroke-width="2" />
          <span v-if="activity.unread" class="badge" aria-hidden="true">{{ badge }}</span>
        </RouterLink>
        <button
          type="button"
          class="me"
          :aria-label="t('social.profile.openMine')"
          @click="router.push({ name: 'profile', params: { id: auth.user.id } })"
        >
          <UserAvatar :id="auth.user.id" :name="auth.profile?.display_name ?? '?'" :size="36" />
        </button>
      </div>
      <HeaderLink v-else kind="settings" />
    </template>

    <!-- No backend configured: the app is local-only. -->
    <div v-if="!isSupabaseConfigured" class="empty">
      <p class="empty__title">{{ t('social.notConfiguredTitle') }}</p>
      <p class="empty__hint">{{ t('social.notConfiguredHint') }}</p>
    </div>

    <div v-else-if="!auth.ready" class="loading" aria-busy="true">
      <SkeletonBlock height="196px" radius="xl" />
      <SkeletonBlock width="40%" height="20px" />
      <SkeletonBlock height="64px" radius="lg" />
    </div>

    <template v-else>
      <div class="tabs" role="tablist" :aria-label="t('explore.tabsAria')">
        <button
          type="button"
          role="tab"
          class="tabs__tab"
          :class="{ 'tabs__tab--on': tab === 'friends' }"
          :aria-selected="tab === 'friends'"
          @click="setTab('friends')"
        >
          {{ t('nav.friends') }}
        </button>
        <button
          type="button"
          role="tab"
          class="tabs__tab"
          :class="{ 'tabs__tab--on': tab === 'explore' }"
          :aria-selected="tab === 'explore'"
          @click="setTab('explore')"
        >
          {{ t('explore.tab') }}
        </button>
      </div>
      <ExploreHome v-if="tab === 'explore'" />
      <FriendsHome v-else @auth-done="onAuthDone" />
    </template>
  </AppPage>
</template>

<style scoped>
.actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.icon {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--size-touch);
  height: var(--size-touch);
  border-radius: 50%;
  color: var(--color-text);
}

.icon:active {
  background: var(--color-background-mute);
}

/* The usual unread badge: overlapping the bell's top-right, ringed in the page colour. */
.badge {
  position: absolute;
  top: 3px;
  right: 1px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 10px;
  border: 2px solid var(--color-background);
  box-sizing: border-box;
  background: var(--color-accent);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.me {
  display: grid;
  place-items: center;
  width: var(--size-touch);
  height: var(--size-touch);
  margin-right: -4px;
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  margin-bottom: var(--space-6);
  border-bottom: 1px solid var(--color-border);
}

.tabs__tab {
  min-height: var(--size-touch);
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  background: none;
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-small);
  font-weight: 700;
  opacity: 0.6;
  cursor: pointer;
}

.tabs__tab--on {
  border-bottom-color: var(--color-heading);
  color: var(--color-heading);
  opacity: 1;
}

.loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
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
