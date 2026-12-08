package black.mouse.home

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.ProfilerController
import java.io.ByteArrayInputStream
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream

/** Later, perturbed diagnostics only. Never called by a passing motion test.
 * Gecko161 queues native start/stop; these caller budgets are not native deadlines.
 * Its public API offers neither a small native buffer limit nor discard-only stop.
 */
internal object HomeGlassFailureProfiler {
    private const val RESUME_WAIT_NANOS = 3_000_000_000L
    private const val MAIN_WAIT_NANOS = 2_000_000_000L
    private const val REQUESTED_SAMPLE_NANOS = 8_000_000_000L
    private const val GATHER_WAIT_NANOS = 15_000_000_000L
    private const val COMPRESSED_LIMIT = 16 * 1024 * 1024
    private const val DECOMPRESSED_LIMIT = 64L * 1024 * 1024
    private const val RECEIPT_LIMIT = 128 * 1024
    private val filters = arrayOf("GeckoMain", "Compositor", "Renderer", "RenderBackend")
    private val features = arrayOf("stackwalk", "nomarkerstacks")

    private class CaptureState {
        private val lock = Any()
        private val events = JSONObject()
        private var bytes: ByteArray? = null
        private var closed = false
        private var completed = false
        val startAttempted = AtomicBoolean(false)
        val stopAttempted = AtomicBoolean(false)
        val abandonStart = AtomicBoolean(false)
        val resultReady = CountDownLatch(1)
        fun record(key: String, value: Any) = synchronized(lock) { events.put(key, value); Unit }
        fun complete(value: ByteArray?, failure: Throwable?) {
            synchronized(lock) {
                if (completed) return
                completed = true
                events.put("resultObservedAtNanos", SystemClock.elapsedRealtimeNanos())
                    .put("resultResolved", failure == null && value != null)
                    .put("resultErrorClass", failure?.javaClass?.name?.take(160) ?: JSONObject.NULL)
                    .put("receivedCompressedBytes", value?.size ?: JSONObject.NULL)
                    .put("compressedArtifactRejected", value != null && value.size > COMPRESSED_LIMIT)
                    .put("lateResultDiscarded", closed)
                if (!closed && failure == null && value != null && value.size <= COMPRESSED_LIMIT) bytes = value
            }
            resultReady.countDown()
        }
        fun closeAndTake(): ByteArray? = synchronized(lock) {
            closed = true
            events.put("callerClosedAtNanos", SystemClock.elapsedRealtimeNanos())
            val result = bytes
            bytes = null
            result
        }
        fun snapshot(): JSONObject = synchronized(lock) {
            JSONObject(events.toString()).put("snapshotAtNanos", SystemClock.elapsedRealtimeNanos())
        }
    }

    private fun <T> onMain(main: Handler, deadline: Long, block: () -> T): T {
        val task = FutureTask<T> {
            if (SystemClock.elapsedRealtimeNanos() >= deadline) throw TimeoutException()
            block()
        }
        check(main.post(task)) { "main-post-rejected" }
        try {
            val remaining = deadline - SystemClock.elapsedRealtimeNanos()
            if (remaining <= 0) throw TimeoutException()
            return task.get(remaining, TimeUnit.NANOSECONDS)
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw failure
        } finally {
            if (!task.isDone) { task.cancel(false); main.removeCallbacks(task) }
        }
    }

    private fun sameOwner(expected: JSONObject, observed: JSONObject): Boolean =
        expected.getBoolean("allowed") && observed.getBoolean("allowed") &&
            expected.getLong("documentEpoch") == observed.getLong("documentEpoch") &&
            expected.getInt("sessionId") == observed.getInt("sessionId") &&
            expected.getJSONArray("browserBounds").toString() == observed.getJSONArray("browserBounds").toString()

    private fun unpaused(moment: JSONObject): Boolean = moment.getLong("pauseRequested") == 0L &&
        moment.getLong("pauseObserved") == 0L

    private fun clockPair(): JSONObject {
        val before = SystemClock.elapsedRealtimeNanos()
        val monotonic = System.nanoTime()
        val wall = System.currentTimeMillis()
        val after = SystemClock.elapsedRealtimeNanos()
        return JSONObject().put("elapsedBeforeNanos", before).put("monotonicNanos", monotonic)
            .put("wallTimeMillis", wall).put("elapsedAfterNanos", after)
    }

    /** Called only from the instrumentation thread, after the original failed reference. */
    fun collect(
        evidence: File, theme: String, fixtureUrl: String, originalFailure: AssertionError,
        expectedOwner: JSONObject, observeOnMain: () -> JSONObject
    ) {
        check(Looper.myLooper() !== Looper.getMainLooper())
        require(theme == "light" || theme == "dark")
        require(Regex("http://127\\.0\\.0\\.1:[0-9]+/motion").matches(fixtureUrl))
        val main = Handler(Looper.getMainLooper())
        val state = CaptureState()
        val observations = JSONArray()
        val tag = "home63-motion-$theme-gecko-profile"
        val output = File(evidence, "$tag.json.gz")
        val temporary = File(evidence, "$tag.json.gz.tmp")
        val receiptFile = File(evidence, "$tag-diagnostic.json")
        val receiptTemporary = File(evidence, "$tag-diagnostic.json.tmp")
        val receipt = JSONObject().put("schema", "mouse-home63-failure-gecko-profile/v1")
            .put("diagnosticOnly", true).put("passed", false).put("fullAcceptance", false)
            .put("physicalPhoneVerified", false).put("fixture", true).put("theme", theme)
            .put("fixtureUrl", fixtureUrl).put("originalFailureClass", originalFailure.javaClass.name)
            .put("originalFailureMessage", originalFailure.message?.take(240) ?: JSONObject.NULL)
            .put("filters", JSONArray(filters.toList())).put("features", JSONArray(features.toList()))
            .put("requestedSamplingNanos", REQUESTED_SAMPLE_NANOS).put("gatherCallerBudgetNanos", GATHER_WAIT_NANOS)
            .put("compressedArtifactLimit", COMPRESSED_LIMIT).put("decompressedArtifactLimit", DECOMPRESSED_LIMIT)
            .put("nativePeakMemoryBounded", false).put("nativeIntervalGuaranteed", false)
            .put("sourceDeclaredDefaults", JSONObject().put("geckoCommit", "9c70d5d48c866afc2e581d6b7ff6de98a1371d99")
                .put("entries", 134217728).put("intervalMs", 5.0).put("nominalBufferCapacityBytes", 1073741824L)
                .put("allocation", "Chunks on demand; not an eager allocation or a process RSS cap"))
            .put("nativeInactiveObserved", JSONObject.NULL).put("profileSaved", false)
            .put("startedAtNanos", SystemClock.elapsedRealtimeNanos()).put("ownerObservations", observations)
            .put("scope", "Fresh synthetic native fixture; later profiled interval cannot satisfy original acceptance")
            .put("coverage", "Selected registered Gecko threads/processes; no Android HWUI/MouseGlassCopy/host stacks")
            .put("lateResultPolicy", "Drop returned bytes after caller closure; do not claim native cancellation")
        var startSubmitted = false
        var windowObserved = false
        fun ownThreadSnapshot(label: String): JSONObject = runCatching {
            HomeGlassOwnThreadStats.snapshot(label)
        }.getOrElse { failure ->
            JSONObject().put("diagnosticOnly", true).put("label", label)
                .put("unavailableErrorClass", failure.javaClass.name.take(160))
                .put("observedAtNanos", SystemClock.elapsedRealtimeNanos())
        }
        fun observe(): JSONObject {
            check(Looper.myLooper() === Looper.getMainLooper())
            val moment = observeOnMain()
            val counters = moment.getJSONObject("counters")
            return JSONObject().put("observedAtNanos", SystemClock.elapsedRealtimeNanos())
                .put("owner", moment.getJSONObject("owner"))
                .put("pauseRequested", counters.getLong("fixturePauseRequested"))
                .put("pauseObserved", counters.getLong("fixturePauseObserved"))
                .put("requestsStarted", counters.getLong("requestsStarted"))
                .put("published", counters.getLong("published"))
        }
        fun stopOnMain(reason: String) {
            check(Looper.myLooper() === Looper.getMainLooper())
            if (!state.startAttempted.get()) {
                state.record("stopSkippedWithoutStart", true)
                state.resultReady.countDown()
                return
            }
            if (!state.stopAttempted.compareAndSet(false, true)) return
            state.record("stopReason", reason)
            state.record("stopApiClockPair", clockPair())
            state.record("stopApiCalledAtNanos", SystemClock.elapsedRealtimeNanos())
            try {
                val result = ProfilerController.stopProfiler()
                state.record("stopApiReturnedAtNanos", SystemClock.elapsedRealtimeNanos())
                result.accept(GeckoResult.Consumer<ByteArray> { state.complete(it, null) },
                    GeckoResult.Consumer<Throwable> { state.complete(null, it ?: IllegalStateException("null-error")) })
                state.record("resultListenerRegistered", true)
            } catch (failure: Throwable) { state.complete(null, failure) }
        }
        val timedStop = Runnable { stopOnMain("requested-window-ended") }
        try {
            for (file in listOf(output, temporary, receiptFile, receiptTemporary))
                check(!file.exists() || file.delete()) { "stale-own-output-delete-failed" }
            val resumeDeadline = SystemClock.elapsedRealtimeNanos() + RESUME_WAIT_NANOS
            var ready = false
            while (SystemClock.elapsedRealtimeNanos() < resumeDeadline && observations.length() < 12) {
                val moment = onMain(main, resumeDeadline, ::observe)
                observations.put(moment)
                check(sameOwner(expectedOwner, moment.getJSONObject("owner"))) { "fixture-owner-changed-before-start" }
                if (unpaused(moment)) { ready = true; break }
                val remainingMs = (resumeDeadline - SystemClock.elapsedRealtimeNanos()) / 1_000_000
                if (remainingMs > 0) SystemClock.sleep(minOf(250L, remainingMs))
            }
            check(ready) { "pause-reset-not-observed" }
            receipt.put("ownThreadStatsBeforeApiStart", ownThreadSnapshot("before-api-start"))
            startSubmitted = true
            state.record("startTaskSubmittedAtNanos", SystemClock.elapsedRealtimeNanos())
            val startReturnedAt = onMain(main, SystemClock.elapsedRealtimeNanos() + MAIN_WAIT_NANOS) {
                check(!state.abandonStart.get()) { "start-abandoned" }
                val moment = observe()
                check(sameOwner(expectedOwner, moment.getJSONObject("owner")) && unpaused(moment)) {
                    "fixture-owner-or-pause-changed-at-start"
                }
                state.record("beforeStart", moment)
                state.startAttempted.set(true)
                state.record("startApiClockPair", clockPair())
                state.record("startApiCalledAtNanos", SystemClock.elapsedRealtimeNanos())
                ProfilerController.startProfiler(filters.copyOf(), features.copyOf())
                val returnedAt = SystemClock.elapsedRealtimeNanos()
                state.record("startApiReturnedAtNanos", returnedAt)
                state.record("requestedStopAtNanos", returnedAt + REQUESTED_SAMPLE_NANOS)
                val posted = main.postDelayed(timedStop, REQUESTED_SAMPLE_NANOS / 1_000_000)
                state.record("timedStopPosted", posted)
                check(posted) { "timed-stop-post-rejected" }
                returnedAt
            }
            val endAt = startReturnedAt + REQUESTED_SAMPLE_NANOS
            while (SystemClock.elapsedRealtimeNanos() < endAt) {
                val remainingMs = (endAt - SystemClock.elapsedRealtimeNanos()) / 1_000_000
                if (remainingMs > 0) SystemClock.sleep(minOf(500L, remainingMs))
                val moment = onMain(main, SystemClock.elapsedRealtimeNanos() + MAIN_WAIT_NANOS, ::observe)
                check(observations.length() < 32) { "owner-observation-bound" }
                observations.put(moment)
                check(sameOwner(expectedOwner, moment.getJSONObject("owner")) && unpaused(moment)) {
                    "fixture-owner-or-pause-changed-during-profile"
                }
            }
            windowObserved = true
            receipt.put("ownThreadStatsAfterRequestedWindow", ownThreadSnapshot("after-requested-window"))
        } catch (failure: Throwable) {
            receipt.put("diagnosticErrorClass", failure.javaClass.name.take(160))
                .put("diagnosticErrorMessage", failure.message?.take(240) ?: JSONObject.NULL)
        } finally {
            state.abandonStart.set(true)
            main.removeCallbacks(timedStop)
            // Keep cleanup queued even when the caller times out. A running start
            // finishes on this same Main looper before this stop can execute.
            if (startSubmitted) {
                val posted = main.post {
                    // A start already running at caller timeout may have posted
                    // its timer after the caller's removal above.
                    main.removeCallbacks(timedStop)
                    stopOnMain("caller-cleanup")
                }
                receipt.put("cleanupStopEnqueued", posted)
                receipt.put("gatherWaitStartedAtNanos", SystemClock.elapsedRealtimeNanos())
                try { receipt.put("resultObservedWithinCallerWait", state.resultReady.await(GATHER_WAIT_NANOS, TimeUnit.NANOSECONDS)) }
                catch (failure: Throwable) {
                    if (failure is InterruptedException) Thread.currentThread().interrupt()
                    receipt.put("gatherWaitErrorClass", failure.javaClass.name.take(160))
                }
                receipt.put("gatherWaitEndedAtNanos", SystemClock.elapsedRealtimeNanos())
            }
        }
        val bytes = state.closeAndTake()
        receipt.put("startTaskSubmitted", startSubmitted)
            .put("ownerAndPauseResetObservationsValid", windowObserved).put("apiStateAtReceiptSnapshot", state.snapshot())
            .put("cleanupScope", "Stop result/queue observations only; no public native-inactive acknowledgement")
        try {
            if (windowObserved && bytes != null) {
                check(bytes.isNotEmpty() && bytes.size <= COMPRESSED_LIMIT) { "compressed-artifact-limit" }
                var decompressed = 0L
                GZIPInputStream(ByteArrayInputStream(bytes)).use { input ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        decompressed += count
                        check(decompressed <= DECOMPRESSED_LIMIT) { "decompressed-artifact-limit" }
                    }
                }
                check(decompressed > 0) { "empty-profile" }
                temporary.writeBytes(bytes)
                check(temporary.renameTo(output)) { "profile-rename-failed" }
                receipt.put("profileSaved", true).put("file", output.name).put("compressedBytes", bytes.size)
                    .put("decompressedBytes", decompressed).put("gzipFullyValidated", true)
                    .put("sha256", MessageDigest.getInstance("SHA-256").digest(bytes)
                        .joinToString("") { "%02x".format(it.toInt() and 255) })
                    .put("actualProfileConfigurationVerified", false)
                    .put("analysisRequired", "Offline verify actual filters/features/native frames/timestamps/threadCPUDelta/processes/libs; missing children remain unknown")
            }
        } catch (failure: Throwable) {
            output.delete(); temporary.delete()
            receipt.put("profileSaved", false).put("artifactErrorClass", failure.javaClass.name.take(160))
                .put("artifactErrorMessage", failure.message?.take(240) ?: JSONObject.NULL)
        }
        receipt.put("finishedAtNanos", SystemClock.elapsedRealtimeNanos())
        try {
            val receiptBytes = receipt.toString().toByteArray(Charsets.UTF_8)
            check(receiptBytes.size <= RECEIPT_LIMIT) { "profile-receipt-limit" }
            receiptTemporary.writeBytes(receiptBytes)
            check(receiptTemporary.renameTo(receiptFile)) { "receipt-rename-failed" }
        } catch (failure: Throwable) {
            output.delete(); temporary.delete(); receiptTemporary.delete()
            throw failure
        }
    }
}
