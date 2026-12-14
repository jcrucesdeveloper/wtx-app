import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { App as CapacitorApp } from '@capacitor/app'

import App from './App.vue'
import router from './router'
import { i18n } from './i18n'
import { AdService } from './services/ads'
import { initPremium } from './services/premium'
import { initCrashReporting } from './services/crashReporting'
import { setAnalyticsProvider, track } from './services/analytics'
import { supabaseAnalytics } from './services/supabaseAnalytics'
import { NotificationService } from './services/notifications'
import { initDeepLinks } from './services/deepLinks'
import { initSessionNotification } from './services/sessionNotification'
import { initForgotFinishReminder } from './services/forgotFinishReminder'
import { RestSoundService } from './services/restSound'
import { useAuthStore } from './stores/auth'
import { useRoomStore } from './stores/room'
import { useSyncStore } from './stores/sync'
import { useSessionsStore } from './stores/sessions'
import { useNotificationsStore } from './stores/notifications'
import { sessionDateStrs } from './lib/sessionDates'
import { closeTopOverlay } from './lib/backStack'
import { captureSource } from './services/acquisition'

// Before the router can redirect: the landing URL is where the visitor came from.
captureSource(
  window.location.pathname.slice(import.meta.env.BASE_URL.replace(/\/+$/, '').length) || '/',
  window.location.search,
)

const app = createApp(App)

initCrashReporting(app)
app.use(createPinia())
app.use(router)
app.use(i18n)

// Before mount, so a link that launched the app is routed as early as possible.
initDeepLinks(router)

app.mount('#app')

// Accounts are optional: this restores a stored session (and starts sync) if there is one.
const auth = useAuthStore()
const authReady = auth.init()
// Created up front so it can follow the active session's sets during a group workout.
useRoomStore()
// The ongoing "workout in progress" notification (Android), kept in step with the active session.
initSessionNotification(router)
// Asks, hours into a workout, whether it was left running by mistake.
initForgotFinishReminder(router)
// Keeps web audio unlocked so the rest-end chime can play (Android plays it natively instead).
RestSoundService.init()

setAnalyticsProvider(supabaseAnalytics)
track('app_opened')

// Re-plan the reminder each time the app opens, so it reflects "trained today" accurately.
if (useNotificationsStore().remindersEnabled) {
  void NotificationService.schedule(sessionDateStrs(useSessionsStore()))
}

// Coming back to the app is a good moment to pick up changes from other devices.
CapacitorApp.addListener('appStateChange', ({ isActive }) => {
  if (isActive && auth.isLoggedIn) void useSyncStore().syncNow()
})

AdService.initAds()
void initPremium(authReady)

// On Android, back first closes the topmost open sheet/dialog, then routes back
// through in-app history before exiting (no-op outside native).
CapacitorApp.addListener('backButton', () => {
  if (closeTopOverlay()) return
  if (window.history.state?.back) {
    router.back()
  } else {
    CapacitorApp.exitApp()
  }
})
