/// <reference types="vite/client" />

/** Injected by vite.config.ts from package.json — the app version shown in Configuration. */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** Ads in the Android app. Only `'true'` turns them on; anything else ships it without ads. */
  readonly VITE_ADS_ANDROID?: string
  /** Ads in the iOS app. Only `'true'` turns them on; anything else ships it without ads. */
  readonly VITE_ADS_IOS?: string
  /** Real AdMob interstitial ad unit ID for Android. Falls back to Google's test unit when unset. */
  readonly VITE_ADMOB_INTERSTITIAL_ID_ANDROID?: string
  /** Real AdMob interstitial ad unit ID for iOS. Falls back to Google's test unit when unset. */
  readonly VITE_ADMOB_INTERSTITIAL_ID_IOS?: string
  /** Set to `'false'` for a store build to serve real ads. Anything else keeps AdMob test mode on. */
  readonly VITE_ADMOB_TESTING?: string
  /** Network for the Android interstitial: `'startio'` (Start.io), `'levelplay'` (Unity LevelPlay); anything else AdMob. */
  readonly VITE_AD_PROVIDER?: string
  /** Start.io App ID (portal.start.io), used when VITE_AD_PROVIDER is `'startio'`. */
  readonly VITE_STARTIO_APP_ID?: string
  /** LevelPlay App Key (LevelPlay dashboard -> Apps), used when VITE_AD_PROVIDER is `'levelplay'`. */
  readonly VITE_LEVELPLAY_APP_KEY?: string
  /** LevelPlay interstitial ad unit ID (LevelPlay dashboard -> Ad units), used with `'levelplay'`. */
  readonly VITE_LEVELPLAY_INTERSTITIAL_ID?: string
  /** Which network serves the iOS interstitial: `'levelplay'`, or AdMob otherwise. */
  readonly VITE_AD_PROVIDER_IOS?: string
  /** LevelPlay App Key of the iOS app, used when VITE_AD_PROVIDER_IOS is `'levelplay'`. */
  readonly VITE_LEVELPLAY_APP_KEY_IOS?: string
  /** LevelPlay interstitial ad unit ID of the iOS app. */
  readonly VITE_LEVELPLAY_INTERSTITIAL_ID_IOS?: string
  /** RevenueCat public SDK key for the Android app ("Remove ads"). The purchase is hidden when unset. */
  readonly VITE_REVENUECAT_ANDROID_KEY?: string
  /** RevenueCat public SDK key for the iOS app ("Remove ads"). The purchase is hidden when unset. */
  readonly VITE_REVENUECAT_IOS_KEY?: string
  /** Supabase project URL. Accounts, sync and group workouts are disabled when unset. */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase anon (publishable) key. */
  readonly VITE_SUPABASE_ANON_KEY?: string
  /**
   * Public web origin (e.g. `https://wtx.app`) for share links, QR codes and auth
   * email redirects. Falls back to the current origin — required for native builds.
   */
  readonly VITE_PUBLIC_URL?: string
  /** Sentry DSN for crash reporting. Crash reporting is disabled when unset. */
  readonly VITE_SENTRY_DSN?: string

  /** Public contact email shown in the Terms and Privacy Policy (in-app and public/*.html). */
  readonly VITE_SUPPORT_EMAIL?: string
  /** Legal name of the developer (data controller) shown in the Terms and Privacy Policy. */
  readonly VITE_LEGAL_NAME?: string

  /** Numeric App Store ID. The web build's "get the app" banner is hidden on iPhone until it's set. */
  readonly VITE_APP_STORE_ID?: string
  /** App Store Connect provider ID (`pt`), so banner taps show up as a campaign in App Analytics. */
  readonly VITE_APP_STORE_PROVIDER_ID?: string
  /** Google Play package name. The banner is hidden on Android until it's set. */
  readonly VITE_PLAY_STORE_ID?: string

  /**
   * Facebook App ID (public, not a secret). With it, the share sheet's Instagram
   * button opens Instagram's story editor directly; without it, Instagram gets a
   * plain image share and asks Story, Feed or Chat itself.
   */
  readonly VITE_FACEBOOK_APP_ID?: string
}
