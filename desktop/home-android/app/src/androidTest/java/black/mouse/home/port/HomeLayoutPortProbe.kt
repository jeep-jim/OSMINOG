package black.mouse.home.port

/** Test-only access to the existing package-private browser grant boundary. */
internal object HomeLayoutPortProbe {
    fun presentationAvailable(): Boolean = PortBrowserAccess.snapshot() != null
}
