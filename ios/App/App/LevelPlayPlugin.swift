import Capacitor
import IronSource
import UIKit

/// Unity LevelPlay interstitials, the iOS side of `WtxLevelPlay`: the same
/// three calls as android/.../LevelPlayPlugin.java — initialize once, preload,
/// show at the end of a workout. src/services/ads.ts decides when.
///
/// Consent: LevelPlay reads Google's consent form (UMP) answer, which the AdMob
/// plugin shows before this initializes, and the iOS tracking (ATT) status
/// itself, so nothing is passed here.
@objc(LevelPlayPlugin)
public class LevelPlayPlugin: CAPPlugin, CAPBridgedPlugin, LPMInterstitialAdDelegate {
    public let identifier = "LevelPlayPlugin"
    public let jsName = "WtxLevelPlay"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "initialize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareInterstitial", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showInterstitial", returnType: CAPPluginReturnPromise),
    ]

    private var interstitial: LPMInterstitialAd?
    /// The prepareInterstitial call waiting for didLoadAd / didFailToLoadAd.
    private var pendingLoad: CAPPluginCall?
    /// The showInterstitial call waiting for the ad to close or fail to open.
    private var pendingShow: CAPPluginCall?

    /// Options: `appKey` and `adUnitId` (interstitial), both from the LevelPlay dashboard.
    @objc func initialize(_ call: CAPPluginCall) {
        guard let appKey = call.getString("appKey"), !appKey.isEmpty,
              let adUnitId = call.getString("adUnitId"), !adUnitId.isEmpty else {
            call.reject("Missing LevelPlay appKey or adUnitId")
            return
        }
        DispatchQueue.main.async {
            if self.interstitial != nil {
                call.resolve()
                return
            }
            let request = LPMInitRequestBuilder(appKey: appKey).build()
            LevelPlay.initWith(request) { _, error in
                DispatchQueue.main.async {
                    if let error = error {
                        call.reject("LevelPlay init failed: \(error.localizedDescription)")
                        return
                    }
                    let ad = LPMInterstitialAd(adUnitId: adUnitId)
                    ad.setDelegate(self)
                    self.interstitial = ad
                    call.resolve()
                }
            }
        }
    }

    /// Resolves once an interstitial is loaded; rejects on no fill.
    @objc func prepareInterstitial(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let ad = self.interstitial else {
                call.reject("LevelPlay is not initialized")
                return
            }
            if ad.isAdReady() {
                call.resolve()
                return
            }
            self.pendingLoad?.reject("Superseded by a newer load")
            self.pendingLoad = call
            ad.loadAd()
        }
    }

    /// Shows the loaded interstitial; resolves `shown` once it is closed or failed to open.
    @objc func showInterstitial(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let ad = self.interstitial, ad.isAdReady(),
                  let viewController = self.bridge?.viewController else {
                call.resolve(["shown": false])
                return
            }
            self.pendingShow = call
            ad.showAd(viewController: viewController, placementName: nil)
        }
    }

    // MARK: LPMInterstitialAdDelegate (called on the main thread)

    public func didLoadAd(with adInfo: LPMAdInfo) {
        let call = pendingLoad
        pendingLoad = nil
        call?.resolve()
    }

    public func didFailToLoadAd(withAdUnitId adUnitId: String, error: Error) {
        let call = pendingLoad
        pendingLoad = nil
        call?.reject("LevelPlay: no ad: \(error.localizedDescription)")
    }

    public func didDisplayAd(with adInfo: LPMAdInfo) {}

    public func didFailToDisplayAd(with adInfo: LPMAdInfo, error: Error) {
        finishShow(false)
    }

    public func didCloseAd(with adInfo: LPMAdInfo) {
        finishShow(true)
    }

    private func finishShow(_ shown: Bool) {
        let call = pendingShow
        pendingShow = nil
        call?.resolve(["shown": shown])
    }
}
