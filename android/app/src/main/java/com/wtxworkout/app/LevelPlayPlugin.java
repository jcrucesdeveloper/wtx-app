package com.wtxworkout.app;

import androidx.annotation.NonNull;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.unity3d.mediation.LevelPlay;
import com.unity3d.mediation.LevelPlayAdError;
import com.unity3d.mediation.LevelPlayAdInfo;
import com.unity3d.mediation.LevelPlayConfiguration;
import com.unity3d.mediation.LevelPlayInitError;
import com.unity3d.mediation.LevelPlayInitListener;
import com.unity3d.mediation.LevelPlayInitRequest;
import com.unity3d.mediation.interstitial.LevelPlayInterstitialAd;
import com.unity3d.mediation.interstitial.LevelPlayInterstitialAdListener;

/**
 * Unity LevelPlay interstitials (VITE_AD_PROVIDER=levelplay): one mediated
 * interstitial ad unit, the same shape as StartioPlugin — initialize once,
 * preload, show at the end of a workout. src/services/ads.ts decides when.
 *
 * Consent: LevelPlay reads the answer of Google's consent form (UMP), which
 * the AdMob plugin shows before this initializes, so nothing is passed here.
 */
@CapacitorPlugin(name = "WtxLevelPlay")
public class LevelPlayPlugin extends Plugin {

    private LevelPlayInterstitialAd interstitial;
    /** The prepareInterstitial call waiting for onAdLoaded / onAdLoadFailed. */
    private PluginCall pendingLoad;
    /** The showInterstitial call waiting for the ad to close or fail to open. */
    private PluginCall pendingShow;

    /** Options: {@code appKey} and {@code adUnitId} (interstitial), both from the LevelPlay dashboard. */
    @PluginMethod
    public void initialize(PluginCall call) {
        String appKey = call.getString("appKey");
        String adUnitId = call.getString("adUnitId");
        if (appKey == null || appKey.isEmpty() || adUnitId == null || adUnitId.isEmpty()) {
            call.reject("Missing LevelPlay appKey or adUnitId");
            return;
        }
        if (interstitial != null) {
            call.resolve();
            return;
        }
        LevelPlayInitRequest request = new LevelPlayInitRequest.Builder(appKey).build();
        LevelPlay.init(getContext(), request, new LevelPlayInitListener() {
            @Override
            public void onInitSuccess(@NonNull LevelPlayConfiguration configuration) {
                getActivity().runOnUiThread(() -> {
                    interstitial = new LevelPlayInterstitialAd(adUnitId);
                    interstitial.setListener(listener);
                    call.resolve();
                });
            }

            @Override
            public void onInitFailed(@NonNull LevelPlayInitError error) {
                call.reject("LevelPlay init failed (" + error.getErrorCode() + "): " + error.getErrorMessage());
            }
        });
    }

    /** Resolves once an interstitial is loaded; rejects on no fill. */
    @PluginMethod
    public void prepareInterstitial(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (interstitial == null) {
                call.reject("LevelPlay is not initialized");
                return;
            }
            if (interstitial.isAdReady()) {
                call.resolve();
                return;
            }
            if (pendingLoad != null) pendingLoad.reject("Superseded by a newer load");
            pendingLoad = call;
            interstitial.loadAd();
        });
    }

    /** Shows the loaded interstitial; resolves {@code shown} once it is closed or failed to open. */
    @PluginMethod
    public void showInterstitial(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (interstitial == null || !interstitial.isAdReady()) {
                resolveShown(call, false);
                return;
            }
            pendingShow = call;
            interstitial.showAd(getActivity());
        });
    }

    private final LevelPlayInterstitialAdListener listener = new LevelPlayInterstitialAdListener() {
        @Override
        public void onAdLoaded(@NonNull LevelPlayAdInfo info) {
            PluginCall call = pendingLoad;
            pendingLoad = null;
            if (call != null) call.resolve();
        }

        @Override
        public void onAdLoadFailed(@NonNull LevelPlayAdError error) {
            PluginCall call = pendingLoad;
            pendingLoad = null;
            if (call != null) {
                call.reject("LevelPlay: no ad (" + error.getErrorCode() + "): " + error.getErrorMessage());
            }
        }

        @Override
        public void onAdDisplayed(@NonNull LevelPlayAdInfo info) {}

        @Override
        public void onAdDisplayFailed(@NonNull LevelPlayAdError error, @NonNull LevelPlayAdInfo info) {
            finishShow(false);
        }

        @Override
        public void onAdClosed(@NonNull LevelPlayAdInfo info) {
            finishShow(true);
        }
    };

    private void finishShow(boolean shown) {
        PluginCall call = pendingShow;
        pendingShow = null;
        if (call != null) resolveShown(call, shown);
    }

    private static void resolveShown(PluginCall call, boolean shown) {
        JSObject result = new JSObject();
        result.put("shown", shown);
        call.resolve(result);
    }
}
