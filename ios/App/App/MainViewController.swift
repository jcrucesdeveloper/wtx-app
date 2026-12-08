import Capacitor
import UIKit

/// The app's bridge view controller (set in Main.storyboard). Registers the
/// app's own native plugins, which aren't npm packages Capacitor finds itself.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LevelPlayPlugin())
    }
}
