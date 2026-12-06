package black.mouse.home.ui

/** Display projection from a real Gecko position report; this never changes playback state. */
internal fun mediaDisplayPosition(
    positionMs: Long,
    durationMs: Long,
    positionUpdatedAtMs: Long,
    displayTimeMs: Long,
    playbackRate: Float,
    playing: Boolean
): Long {
    val duration = durationMs.coerceAtLeast(0L)
    val position = positionMs.coerceIn(0L, duration)
    if (!playing || !playbackRate.isFinite() || playbackRate <= 0f ||
        positionUpdatedAtMs <= 0L || displayTimeMs <= positionUpdatedAtMs) return position
    val elapsed = displayTimeMs - positionUpdatedAtMs
    return (position.toDouble() + elapsed.toDouble() * playbackRate.toDouble())
        .coerceIn(0.0, duration.toDouble()).toLong().coerceAtMost(duration)
}
