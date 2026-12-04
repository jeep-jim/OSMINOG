package black.mouse.home.port

import black.mouse.home.flash.FlashActivity
import black.mouse.home.flash.FlashService

/** A separate lifecycle keeps a Port session independent of file transfers. */
class PortService : FlashService() {
    internal override val surface: String get() = "port"
    internal override val surfaceActivity: Class<out FlashActivity> get() = PortActivity::class.java
}
