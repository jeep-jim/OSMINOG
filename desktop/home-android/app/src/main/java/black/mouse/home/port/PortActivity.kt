package black.mouse.home.port

import black.mouse.home.flash.FlashActivity
import black.mouse.home.flash.FlashService

/** The packaged Port viewer exposes only its own authenticated screen-sharing facade. */
class PortActivity : FlashActivity() {
    internal override val surface: String get() = "port"
    override val surfaceService: Class<out FlashService> get() = PortService::class.java
}
