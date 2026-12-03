package black.mouse.home.port;

/** Independent, observable screen and input gates. This class never grants either permission. */
final class PortSetupState {
    enum Screen { DISCONNECTED, LOCKED, REQUESTING, PREPARING, PERMISSION_REQUIRED, SHARING }
    enum Control { DISCONNECTED, SERVICE_REQUIRED, CONSENT_REQUIRED, WAITING_SCREEN, LOCKED, READY }

    final boolean paired, serviceAvailable, consent, screenStarted, screenReady, locked, permissionPending, ready;
    final Screen screen;
    final Control control;

    PortSetupState(boolean paired, boolean serviceAvailable, boolean consent, boolean screenStarted,
                   boolean screenReady, boolean locked, boolean permissionPending) {
        this.paired=paired;this.serviceAvailable=serviceAvailable;this.consent=paired&&consent;
        this.screenStarted=paired&&screenStarted;this.screenReady=paired&&screenReady;
        this.locked=locked;this.permissionPending=paired&&permissionPending;
        ready=paired&&serviceAvailable&&consent&&screenReady&&!locked;
        screen=!paired?Screen.DISCONNECTED:locked?Screen.LOCKED:permissionPending?Screen.REQUESTING:
                screenReady?Screen.SHARING:screenStarted?Screen.PREPARING:Screen.PERMISSION_REQUIRED;
        control=!paired?Control.DISCONNECTED:!serviceAvailable?Control.SERVICE_REQUIRED:!consent?Control.CONSENT_REQUIRED:
                locked?Control.LOCKED:!screenReady?Control.WAITING_SCREEN:Control.READY;
    }

    boolean canRequestScreen(){return paired&&!locked&&!screenStarted&&!permissionPending;}
    boolean canOpenApps(){return paired&&screenReady&&!locked;}
}
