package black.mouse.home

import android.annotation.TargetApi
import android.app.Instrumentation
import android.graphics.PixelFormat
import android.graphics.Rect
import android.hardware.HardwareBuffer
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.os.Build
import android.os.Debug
import android.os.Looper
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.Display
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * UNCOMPILED / UNRUN androidTest-only diagnostic draft. Never a production capture API.
 *
 * Observe ONLY the already owned synthetic PUBLIC fixture. The caller must keep its
 * exact session/document/profile/window/geometry guard sticky-false after loss and
 * must forbid owner, focus, IME, private or secure transitions until stop() returns
 * cleanupConfirmed=true. Patch roles are caller claims: bind them to the probe's
 * actual window rectangles and source fixture; this helper cannot verify that UI.
 *
 * Serialize ALL UiAutomation shell-identity adoption in the process, including the
 * separate codec recorder. This object's active flag does not serialize other APIs.
 * CAPTURE_VIDEO_OUTPUT is adopted only around public AUTO_MIRROR create and dropped
 * in that immediate finally. No manifest permission, MediaProjection or hidden API.
 *
 * stop/StartFailure cleanupConfirmed=false is FATAL to the enclosing instrumentation:
 * preserve diagnostics, terminate that owned process, and do not restore another
 * profile or show private/secure UI. close() throws on that fatal result. Synchronous
 * Binder, buffer mapping and file calls have no public cancellation/deadline API;
 * Java waits are bounded, but native-call completion is not guaranteed.
 *
 * Image.timestamp is stored verbatim. Neither it nor local acquisition/read brackets
 * is declared to be source presentation, physical scanout, FPS, or glass content age.
 * The worker sidecar is ALWAYS provisional: it cannot authorize UI continuation.
 * Only the in-memory stop()/StartFailure result, after a confirmed worker join, may
 * report cleanupConfirmed=true. The enclosing probe must persist that outcome;
 * a missing stop outcome, a provisional sidecar alone, or any fatal outcome refuses
 * integration/continuation. stop() performs no file I/O and never races unlink or
 * resource release against a blocked worker. Timeout may leave raw files on disk.
 * See api-notes.md for audited public contracts and AOSP implementation observations.
 */
@TargetApi(31)
object NativeBlurImageReaderObserver {
    const val WIDTH = 360
    const val HEIGHT = 800
    private const val CAPTURE_MS = 8_000L
    private const val START_WAIT_MS = 5_000L
    private const val STOP_WAIT_MS = 4_000L
    private const val EMPTY_POLL_MS = 4L
    private const val MAX_POLLS = 4096
    private const val MAX_IMAGES = 480
    private const val MAX_ACQUIRED_IMAGES = 2
    private const val MAX_PATCHES = 4
    private const val MAX_PATCH_PIXELS = 4096
    private const val MAX_PATCH_ROWS = 64
    private const val MAX_PAYLOAD_BYTES = MAX_IMAGES * MAX_PATCH_PIXELS * 4 // 7.5 MiB
    private const val MAX_PLANE_BYTES = 8 * 1024 * 1024
    private const val MAX_REPORT_BYTES = 2 * 1024 * 1024
    private const val CAPTURE_PERMISSION = "android.permission.CAPTURE_VIDEO_OUTPUT"
    private val active = AtomicBoolean(false)

    enum class Role { SOURCE_REFERENCE, NATIVE_CAPSULE }

    /** Immutable half-open coordinates in the 360x800 mirrored output, not screen px. */
    data class Patch(val name: String, val role: Role, val left: Int, val top: Int,
                     val right: Int, val bottom: Int) {
        internal val bytes: Int get() = (right - left) * (bottom - top) * 4
        internal fun json(): JSONObject = JSONObject().put("name", name).put("roleClaim", role.name)
            .put("rect", JSONArray(listOf(left, top, right, bottom))).put("bytesPerImage", bytes)
    }

    class StartFailure(val diagnostic: JSONObject) : IllegalStateException(
        "ImageReader observer did not start; cleanupConfirmed=" +
            diagnostic.optBoolean("cleanupConfirmed", false))

    class CleanupUnconfirmed(val diagnostic: JSONObject) : IllegalStateException(
        "ImageReader capture cleanup unconfirmed; enclosing instrumentation must abort")

    /** Call off main; inspect StartFailure.diagnostic exactly as a stop result. */
    fun start(instrumentation: Instrumentation, outputDir: File,
              patches: List<Patch>, guard: () -> Boolean): Observation {
        check(Build.VERSION.SDK_INT >= 31) { "API31_required" }
        check(Looper.myLooper() != Looper.getMainLooper()) { "Do_not_block_main" }
        val plan = patches.toList()
        require(plan.size in 2..MAX_PATCHES) { "patch_count" }
        require(plan.map { it.name }.toSet().size == plan.size) { "duplicate_patch_name" }
        require(plan.any { it.role == Role.SOURCE_REFERENCE } && plan.any { it.role == Role.NATIVE_CAPSULE })
        var pixels = 0L
        for (p in plan) {
            require(p.name.matches(Regex("[a-z][a-z0-9_-]{0,31}"))) { "patch_name" }
            require(p.left >= 0 && p.top >= 0 && p.right <= WIDTH && p.bottom <= HEIGHT &&
                p.left < p.right && p.top < p.bottom) { "patch_bounds" }
            pixels += (p.right - p.left).toLong() * (p.bottom - p.top)
        }
        require(pixels in 1..MAX_PATCH_PIXELS.toLong()) { "patch_pixel_budget" }
        require(plan.sumOf { it.bottom - it.top } <= MAX_PATCH_ROWS) { "patch_row_budget" }
        for (i in plan.indices) for (j in 0 until i) {
            val a = plan[i]; val b = plan[j]
            require(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) {
                "overlapping_patches"
            }
        }
        if (!active.compareAndSet(false, true)) throw StartFailure(fatalReport("another_observer_active"))
        val observation = try {
            check(outputDir.isDirectory || outputDir.mkdirs()) { "output_directory" }
            Observation(instrumentation,
                File.createTempFile("home63-native-rgba-", ".rgba", outputDir), plan, guard)
        } catch (failure: Throwable) {
            active.set(false)
            throw failure
        }
        try { observation.worker.start() } catch (failure: Throwable) {
            observation.pixelFile.delete()
            active.set(false)
            throw failure
        }
        var interrupted = false
        val signalled = try { observation.ready.await(START_WAIT_MS, TimeUnit.MILLISECONDS) }
            catch (_: InterruptedException) { interrupted = true; false }
        if (!signalled || !observation.started.get()) {
            observation.reason.compareAndSet(null, if (interrupted) "start_wait_interrupted" else "start_not_ready")
            val result = observation.stop()
            if (interrupted) Thread.currentThread().interrupt()
            throw StartFailure(result)
        }
        return observation
    }

    class Observation internal constructor(private val instrumentation: Instrumentation,
        internal val pixelFile: File, private val patches: List<Patch>, private val guard: () -> Boolean
    ) : AutoCloseable {
        /** Provisional worker sidecar only; never an authoritative stop/abort result. */
        val reportFile = File(pixelFile.parentFile, pixelFile.nameWithoutExtension + ".json")
        internal val ready = CountDownLatch(1)
        internal val started = AtomicBoolean(false)
        internal val reason = AtomicReference<String?>(null)
        private val stopping = AtomicBoolean(false)
        private val fatalLatched = AtomicBoolean(false)
        private val phase = AtomicReference("created")
        private val finalJson = AtomicReference<String?>(null)
        private val stopLock = Any()
        private var stoppedJson: String? = null
        internal val worker = Thread({ runWorker() }, "mouse-native-rgba-observer").apply {
            isDaemon = true
            uncaughtExceptionHandler = Thread.UncaughtExceptionHandler { _, error ->
                fatalLatched.set(true)
                try {
                    val report = baseReport().put("status", "uncaught_worker_failure")
                        .put("phase", phase.get()).put("failure", errorJson(error))
                        .put("pixelFileDisposition", "unconfirmed_after_uncaught_failure")
                        .put("pixelFileDispositionConfirmed", false)
                        .put("workerReportMayBeMissingOrPartial", true)
                    finalJson.set(report.toString())
                } finally { ready.countDown() }
                // No additional I/O here: releases or descriptors may be unresolved.
                // The owning probe must persist the returned fatal outcome and abort.
            }
        }

        /**
         * Idempotent bounded join, then in-memory facts only. No file I/O or unlink.
         * A timeout is sticky-fatal even if the worker later exits. The caller must
         * persist this exact result in its enclosing probe report before continuing.
         */
        fun stop(): JSONObject = synchronized(stopLock) {
            stoppedJson?.let { return@synchronized JSONObject(it) }
            check(Thread.currentThread() !== worker) { "worker_self_join" }
            check(Looper.myLooper() != Looper.getMainLooper()) { "Do_not_block_main" }
            stopping.set(true)
            reason.compareAndSet(null, "caller_requested_stop")
            val deadline = SystemClock.elapsedRealtime() + STOP_WAIT_MS
            var interrupted = false
            while (worker.isAlive && SystemClock.elapsedRealtime() < deadline) {
                try { worker.join((deadline - SystemClock.elapsedRealtime()).coerceAtLeast(1L)) }
                catch (_: InterruptedException) { interrupted = true }
            }
            val terminated = !worker.isAlive
            val result = if (!terminated) {
                // Do not race releases, unlink, or report writes against a stuck call.
                fatalLatched.set(true)
                baseReport().put("status", "worker_join_timeout").put("phase", phase.get())
                    .put("stopWaitMs", STOP_WAIT_MS)
                    .put("pixelFileDisposition", "unconfirmed_worker_may_still_write")
                    .put("pixelFileDispositionConfirmed", false)
                    .put("workerReportMayBeMissingOrPartial", true)
            } else finalJson.get()?.let(::JSONObject) ?: run {
                fatalLatched.set(true)
                baseReport().put("status", "worker_ended_without_report")
                    .put("pixelFileDisposition", "unconfirmed_without_worker_report")
                    .put("pixelFileDispositionConfirmed", false)
            }
            val cleanup = result.optJSONObject("cleanup")
            val captureReleased = listOf("shellIdentityDropped", "virtualDisplayReleased", "activeImageClosed",
                "imageReaderClosed", "surfaceReleased").all { cleanup?.optBoolean(it, false) == true }
            val archiveHandlesClosed = cleanup?.optBoolean("archiveOutputClosed", false) == true &&
                cleanup?.optBoolean("archiveInputClosed", false) == true
            val confirmed = terminated && !fatalLatched.get() && captureReleased && archiveHandlesClosed &&
                result.optBoolean("pixelFileDispositionConfirmed", false) &&
                result.optBoolean("workerReportWriteSucceeded", false)
            if (!confirmed) fatalLatched.set(true)
            val usable = confirmed && result.optBoolean("pixelArchiveVerified", false)
            result.put("reportAuthority", "stop_result").put("requiresAuthoritativeStopResult", false)
                .put("stopResultRequiresCallerPersistence", true).put("workerTerminated", terminated)
                .put("cleanupConfirmed", confirmed).put("safeToContinueUi", confirmed)
                .put("mustAbortInstrumentation", !confirmed).put("pixelEvidenceUsable", usable)
                .put("pixelDataRetained", when {
                    usable -> true
                    result.optBoolean("pixelFileDeleted", false) -> false
                    else -> JSONObject.NULL
                }).put("stopOutcomeClock", clockSample())
            if (usable) result.put("status", "diagnostic_observed")
            if (!usable) {
                result.remove("pixelData")
                val images = result.optJSONArray("images")
                if (images != null) for (i in 0 until images.length()) images.getJSONObject(i).remove("patchPayloads")
            }
            if (interrupted) { result.put("stopWaitInterrupted", true); Thread.currentThread().interrupt() }
            stoppedJson = result.toString()
            // A worker can never clear this process lease. Only joined, verified stop can.
            if (confirmed) active.set(false)
            JSONObject(requireNotNull(stoppedJson))
        }

        override fun close() {
            val report = stop()
            if (!report.optBoolean("cleanupConfirmed", false)) throw CleanupUnconfirmed(report)
        }

        private fun baseReport(): JSONObject = fatalReport("not_finished")
            .put("workerProvisionalReportFile", reportFile.name).put("fixture", true)
            .put("reportAuthority", "worker_provisional").put("requiresAuthoritativeStopResult", true)
            .put("pixelDataRetained", JSONObject.NULL).put("pixelEvidenceUsable", false)
            .put("pixelFileDisposition", "not_yet_observed")
            .put("captureKind", "auto-mirror-imagereader-rgba-patches")
            .put("patchRolesVerifiedByObserver", false)
            .put("requested", JSONObject().put("width", WIDTH).put("height", HEIGHT)
                .put("format", PixelFormat.RGBA_8888).put("usage", HardwareBuffer.USAGE_CPU_READ_OFTEN)
                .put("maximumAcquiredImages", MAX_ACQUIRED_IMAGES).put("maximumHeldByCode", 1)
                .put("maximumImages", MAX_IMAGES).put("maximumCaptureMs", CAPTURE_MS)
                .put("emptyPollSleepMs", EMPTY_POLL_MS).put("maximumPolls", MAX_POLLS)
                .put("maximumPatchPixelsPerImage", MAX_PATCH_PIXELS)
                .put("maximumPatchRowsPerImage", MAX_PATCH_ROWS)
                .put("maximumPayloadBytes", MAX_PAYLOAD_BYTES).put("maximumReportBytes", MAX_REPORT_BYTES))
            .put("patches", JSONArray(patches.map { it.json() }))
            .put("clockLimitations", JSONArray(listOf(
                "Raw Image.timestamp nanoseconds are source-defined; no clock or physical-present equivalence established.",
                "Acquire/read/close elapsed brackets describe this consumer, including backlog, scheduling and CPU mapping.",
                "4ms empty polling is a requested sleep, not a 4ms arrival-error bound.",
                "No callbacks are counted. Returned Image objects may repeat pixels and upstream may drop buffers.",
                "acquireNextImage avoids an application acquireLatest discard, but does not prove every producer buffer is observed.",
                "Virtual composition and CPU-readable buffer mapping add workload even without a software encoder.",
                "Periodic fixture alignment cannot establish absolute glass content age or physical display cadence.",
                "Fixed resolution/maxImages bound requests and held images, not all native allocator bytes or call duration."
            )))

        private fun runWorker() {
            val report = baseReport().put("workerStartedClock", clockSample())
            val images = JSONArray()
            val cleanup = JSONObject()
            val cleanupErrors = JSONArray()
            report.put("images", images).put("cleanup", cleanup).put("cleanupErrors", cleanupErrors)
            var reader: ImageReader? = null
            var surface: Surface? = null
            var display: VirtualDisplay? = null
            var held: Image? = null
            var output: FileOutputStream? = null
            var input: FileInputStream? = null
            var payload: ByteArray? = null
            var permissionAttempted = false
            var permissionDropped = true
            var ownerLost = false
            var failure: Throwable? = null
            var normalEnd = false
            var copiedImages = 0
            var payloadBytes = 0
            var polls = 0
            var emptyPolls = 0
            var lastTimestamp: Long? = null
            var lastEmptyBefore: Long? = null
            var lastEmptyAfter: Long? = null
            var captureCpuStart: Long? = null
            val frameBytes = patches.sumOf { it.bytes }
            fun checkOwner() {
                val allowed = try { guard() } catch (error: Throwable) { ownerLost = true; throw error }
                if (!allowed) { ownerLost = true; error("public_fixture_guard_lost") }
            }
            fun setupCheckpoint() {
                checkOwner()
                check(!stopping.get() && !fatalLatched.get()) { "stopped_during_setup" }
            }
            fun release(name: String, action: () -> Unit) {
                try { action(); cleanup.put(name, true) }
                catch (error: Throwable) {
                    cleanup.put(name, false)
                    cleanupErrors.put(JSONObject().put("step", name).put("error", errorJson(error)))
                }
            }
            try {
                setupCheckpoint()
                val bytes = ByteArray(frameBytes * MAX_IMAGES)
                payload = bytes
                report.put("allocatedPatchStorageBytes", bytes.size).put("bytesPerCopiedImage", frameBytes)
                val manager = requireNotNull(instrumentation.targetContext.getSystemService(DisplayManager::class.java))
                val source = requireNotNull(manager.getDisplay(Display.DEFAULT_DISPLAY))
                val metrics = DisplayMetrics()
                @Suppress("DEPRECATION")
                source.getRealMetrics(metrics)
                val sourceWidth = metrics.widthPixels
                val sourceHeight = metrics.heightPixels
                val rotation = source.rotation
                check(sourceWidth > 0 && sourceHeight > 0 && rotation == Surface.ROTATION_0 &&
                    sourceWidth.toLong() * HEIGHT == sourceHeight.toLong() * WIDTH) { "unsupported_display_geometry" }
                val density = (metrics.densityDpi.toLong() * WIDTH / sourceWidth).toInt().coerceAtLeast(1)
                report.put("sourceDisplay", JSONObject().put("id", source.displayId).put("width", sourceWidth)
                    .put("height", sourceHeight).put("densityDpi", metrics.densityDpi).put("rotation", rotation))
                    .put("virtualDisplayDensityDpi", density)
                phase.set("imagereader_setup")
                reader = ImageReader.newInstance(WIDTH, HEIGHT, PixelFormat.RGBA_8888,
                    MAX_ACQUIRED_IMAGES, HardwareBuffer.USAGE_CPU_READ_OFTEN)
                val imageReader = requireNotNull(reader)
                surface = imageReader.surface
                setupCheckpoint()
                phase.set("creating_virtual_display")
                permissionAttempted = true
                permissionDropped = false
                val createBefore = SystemClock.elapsedRealtimeNanos()
                try {
                    instrumentation.uiAutomation.adoptShellPermissionIdentity(CAPTURE_PERMISSION)
                    setupCheckpoint()
                    display = requireNotNull(manager.createVirtualDisplay("mouse-public-rgba-observer",
                        WIDTH, HEIGHT, density, requireNotNull(surface), DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR)) {
                        "auto_mirror_refused"
                    }
                } finally {
                    instrumentation.uiAutomation.dropShellPermissionIdentity()
                    permissionDropped = true
                }
                val createAfter = SystemClock.elapsedRealtimeNanos()
                report.put("mirrorCreateElapsedNanos", JSONArray(listOf(createBefore, createAfter)))
                    .put("permissionDroppedImmediatelyAfterCreate", true)
                    .put("permission", JSONObject().put("name", CAPTURE_PERMISSION)
                        .put("mode", "temporary-test-only").put("manifestPermissionAdded", false))
                setupCheckpoint()
                val deadline = createAfter + CAPTURE_MS * 1_000_000L
                report.put("captureDeadlineElapsedNanos", deadline)
                var nextGeometryCheck = 0L
                phase.set("observing")
                captureCpuStart = Debug.threadCpuTimeNanos()
                started.set(true)
                ready.countDown()
                while (true) {
                    checkOwner()
                    val now = SystemClock.elapsedRealtimeNanos()
                    if (stopping.get() || now >= deadline || copiedImages >= MAX_IMAGES || polls >= MAX_POLLS) {
                        reason.compareAndSet(null, when {
                            stopping.get() -> "caller_requested_stop"
                            now >= deadline -> "maximum_capture_duration"
                            copiedImages >= MAX_IMAGES -> "maximum_image_count"
                            else -> "maximum_acquisition_attempts"
                        })
                        break
                    }
                    if (now >= nextGeometryCheck) {
                        @Suppress("DEPRECATION")
                        source.getRealMetrics(metrics)
                        check(source.isValid && source.rotation == rotation && metrics.widthPixels == sourceWidth &&
                            metrics.heightPixels == sourceHeight) { "source_geometry_changed" }
                        nextGeometryCheck = now + 250_000_000L
                    }
                    val acquireBefore = SystemClock.elapsedRealtimeNanos()
                    val next = imageReader.acquireNextImage()
                    val acquireAfter = SystemClock.elapsedRealtimeNanos()
                    polls++
                    if (next == null) {
                        emptyPolls++; lastEmptyBefore = acquireBefore; lastEmptyAfter = acquireAfter
                        SystemClock.sleep(EMPTY_POLL_MS)
                        continue
                    }
                    held = next
                    val row = JSONObject().put("acquiredImageIndex", images.length())
                        .put("acquireBeforeElapsedNanos", acquireBefore).put("acquireAfterElapsedNanos", acquireAfter)
                        .put("acquireReturnedAfterRequestedDeadline", acquireAfter > deadline)
                        .put("lastEmptyAcquireBeforeElapsedNanos", lastEmptyBefore ?: JSONObject.NULL)
                        .put("lastEmptyAcquireAfterElapsedNanos", lastEmptyAfter ?: JSONObject.NULL)
                        .put("pixelsCopied", false).put("imageClosed", false)
                    images.put(row)
                    try {
                        checkOwner()
                        val timestamp = next.timestamp
                        row.put("rawImageTimestampNanos", timestamp)
                        check(timestamp > 0) { "nonpositive_image_timestamp_no_fallback" }
                        check(lastTimestamp == null || timestamp > requireNotNull(lastTimestamp)) {
                            "nonmonotonic_image_timestamp_no_reorder"
                        }
                        row.put("width", next.width).put("height", next.height).put("format", next.format)
                            .put("crop", rectJson(next.cropRect))
                        check(next.width == WIDTH && next.height == HEIGHT && next.format == PixelFormat.RGBA_8888 &&
                            next.cropRect == Rect(0, 0, WIDTH, HEIGHT)) { "image_geometry_or_format_changed" }
                        row.put("pixelAccessBeforeElapsedNanos", SystemClock.elapsedRealtimeNanos())
                            .put("threadCpuBeforeNanos", Debug.threadCpuTimeNanos())
                        val planes = next.planes // May wait on CPU mapping/fence; not a physical-present fence.
                        check(planes.size == 1) { "unexpected_plane_count" }
                        val plane = planes[0]
                        val buffer = plane.buffer.duplicate()
                        row.put("planesAccessedElapsedNanos", SystemClock.elapsedRealtimeNanos())
                            .put("rowStride", plane.rowStride).put("pixelStride", plane.pixelStride)
                            .put("planePosition", buffer.position()).put("planeLimit", buffer.limit())
                            .put("planeCapacity", buffer.capacity()).put("planeDirect", buffer.isDirect)
                        check(plane.pixelStride == 4 && plane.rowStride >= WIDTH * 4 && plane.rowStride <= 8192 &&
                            buffer.position() == 0 && buffer.limit() <= MAX_PLANE_BYTES &&
                            buffer.capacity() <= MAX_PLANE_BYTES && buffer.isDirect) { "unsupported_plane_layout" }
                        check(payloadBytes.toLong() + frameBytes <= bytes.size) { "patch_storage_limit" }
                        var destination = payloadBytes
                        for (patch in patches) {
                            val rowBytes = (patch.right - patch.left) * 4
                            for (y in patch.top until patch.bottom) {
                                val offset = y.toLong() * plane.rowStride + patch.left.toLong() * plane.pixelStride
                                check(offset >= 0 && offset + rowBytes <= buffer.limit().toLong()) { "plane_range" }
                                buffer.position(offset.toInt())
                                buffer.get(bytes, destination, rowBytes)
                                destination += rowBytes
                            }
                        }
                        check(destination == payloadBytes + frameBytes)
                        row.put("pixelReadFinishedElapsedNanos", SystemClock.elapsedRealtimeNanos())
                            .put("threadCpuAfterNanos", Debug.threadCpuTimeNanos())
                        checkOwner()
                        row.put("payloadOffset", payloadBytes).put("payloadBytes", frameBytes).put("pixelsCopied", true)
                        payloadBytes = destination
                        copiedImages++
                        lastTimestamp = timestamp
                    } finally {
                        row.put("closeBeforeElapsedNanos", SystemClock.elapsedRealtimeNanos())
                        try { next.close(); held = null; row.put("imageClosed", true) }
                        finally { row.put("closeAfterElapsedNanos", SystemClock.elapsedRealtimeNanos()) }
                    }
                }
                check(copiedImages > 0) { "no_images_observed" }
                checkOwner()
                normalEnd = true
            } catch (error: Throwable) {
                failure = error
                report.put("failure", errorJson(error))
            } finally {
                report.put("captureWorkerCpuStartNanos", captureCpuStart ?: JSONObject.NULL)
                    .put("captureWorkerCpuEndNanos", if (captureCpuStart != null) Debug.threadCpuTimeNanos() else JSONObject.NULL)
                phase.set("capture_cleanup")
                release("shellIdentityDropped") {
                    if (permissionAttempted && !permissionDropped) instrumentation.uiAutomation.dropShellPermissionIdentity()
                    permissionDropped = true
                }
                release("virtualDisplayReleased") { display?.release(); display = null }
                report.put("mirrorReleaseCompletedClock", clockSample())
                release("activeImageClosed") { held?.close(); held = null }
                release("imageReaderClosed") { reader?.close(); reader = null }
                release("surfaceReleased") { surface?.release(); surface = null }
                val captureReleased = listOf("shellIdentityDropped", "virtualDisplayReleased", "activeImageClosed",
                    "imageReaderClosed", "surfaceReleased").all { cleanup.optBoolean(it, false) }
                report.put("acquisitionAttempts", polls).put("emptyAcquisitions", emptyPolls)
                    .put("acquiredImages", images.length()).put("copiedImages", copiedImages)
                    .put("copiedPayloadBytes", payloadBytes).put("ownerGuardLost", ownerLost)
                    .put("rawTimestampsReplaced", false).put("applicationLatestDiscardUsed", false)
                    .put("upstreamDroppedImages", JSONObject.NULL).put("pendingImagesAtStop", JSONObject.NULL)
                    .put("stopReason", reason.get() ?: "observer_failure")
                var retained = normalEnd && failure == null && captureReleased && !fatalLatched.get()
                if (retained) {
                    try {
                        checkOwner()
                        check(!fatalLatched.get()) { "caller_timeout_latched" }
                        val bytes = requireNotNull(payload)
                        phase.set("archiving_after_capture_cleanup")
                        check(payloadBytes in 1..MAX_PAYLOAD_BYTES)
                        output = FileOutputStream(pixelFile, false)
                        requireNotNull(output).write(bytes, 0, payloadBytes)
                        requireNotNull(output).close(); output = null
                        checkOwner()
                        check(!fatalLatched.get() && pixelFile.length() == payloadBytes.toLong()) { "archive_size_or_abort" }
                        // Original file readback hash; no compression/conversion/retiming.
                        val digest = MessageDigest.getInstance("SHA-256")
                        input = FileInputStream(pixelFile)
                        val chunk = ByteArray(65_536)
                        var read = 0
                        while (true) {
                            val count = requireNotNull(input).read(chunk)
                            if (count < 0) break
                            read += count
                            check(read <= payloadBytes) { "archive_readback_limit" }
                            digest.update(chunk, 0, count)
                        }
                        requireNotNull(input).close(); input = null
                        check(read == payloadBytes && pixelFile.length() == read.toLong()) { "archive_readback_size" }
                        val fileSha = hex(digest.digest())
                        check(fileSha == sha256(bytes, 0, payloadBytes)) { "archive_readback_digest" }
                        // Hash/comparison work happens after VD release, not in observation loop.
                        for (i in 0 until images.length()) {
                            val row = images.getJSONObject(i)
                            val start = row.getInt("payloadOffset")
                            val patchRows = JSONArray()
                            var offset = start
                            for (p in patches) {
                                val patch = JSONObject().put("name", p.name).put("offset", offset).put("bytes", p.bytes)
                                    .put("sha256", sha256(bytes, offset, p.bytes))
                                    .put("exactBytesEqualPrevious", if (i == 0) JSONObject.NULL else
                                        sameBytes(bytes, offset, offset - frameBytes, p.bytes))
                                patchRows.put(patch)
                                offset += p.bytes
                            }
                            row.put("patchPayloads", patchRows)
                        }
                        report.put("pixelData", JSONObject().put("file", pixelFile.name).put("bytes", read)
                            .put("sha256", fileSha).put("encoding", "raw-declared-RGBA8888-bytes")
                            .put("layout", "image order, then patch order, tightly packed rows without padding")
                            .put("channelOrderIndependentlyVerified", false))
                        checkOwner()
                        check(!fatalLatched.get()) { "caller_timeout_latched" }
                    } catch (error: Throwable) {
                        retained = false
                        report.put("archiveFailure", errorJson(error))
                    }
                }
                release("archiveOutputClosed") { output?.close(); output = null }
                release("archiveInputClosed") { input?.close(); input = null }
                val fileHandlesClosed = cleanup.optBoolean("archiveOutputClosed", false) &&
                    cleanup.optBoolean("archiveInputClosed", false)
                retained = retained && fileHandlesClosed && !fatalLatched.get()
                fun discardPixels(why: String) {
                    retained = false
                    report.remove("pixelData")
                    for (i in 0 until images.length()) images.getJSONObject(i).remove("patchPayloads")
                    report.put("pixelArchiveVerified", false).put("pixelDiscardReason", why)
                    cleanup.put("invalidPixelFileDeletionRequired", true)
                    release("invalidPixelFileDeleted") {
                        check(!pixelFile.exists() || pixelFile.delete()) { "pixel_unlink_failed" }
                    }
                    val deleted = cleanup.optBoolean("invalidPixelFileDeleted", false)
                    report.put("pixelFileDeleted", deleted).put("pixelFileDispositionConfirmed", deleted)
                        .put("pixelFileDisposition", if (deleted) "deleted" else "deletion_unconfirmed")
                        .put("pixelDataRetained", if (deleted) false else JSONObject.NULL)
                }
                if (!retained) discardPixels("capture_or_archive_refused") else {
                    cleanup.put("invalidPixelFileDeletionRequired", false)
                    report.put("pixelArchiveVerified", true).put("pixelFileDeleted", false)
                        .put("pixelFileDispositionConfirmed", true)
                        .put("pixelFileDisposition", "provisional_verified_archive")
                        .put("pixelDataRetained", JSONObject.NULL)
                }
                payload?.fill(0)
                payload = null
                report.put("ownerGuardLost", ownerLost)
                    .put("workerCaptureCleanupConfirmed", captureReleased)
                    .put("workerArchiveHandlesClosed", fileHandlesClosed)
                    // These global fields stay conservative in EVERY worker-side file.
                    .put("cleanupConfirmed", false).put("safeToContinueUi", false)
                    .put("mustAbortInstrumentation", true).put("pixelEvidenceUsable", false)
                    .put("status", if (retained) "diagnostic_candidate" else "diagnostic_refused")
                    .put("workerReachedProvisionalReport", true)
                    .put("workerReportWriteOutcome", "not_observable_in_this_snapshot")
                    .put("provisionalSnapshotClock", clockSample())
                phase.set("writing_provisional_report")
                var reportWriteSucceeded = false
                try {
                    persist(report, reportFile)
                    reportWriteSucceeded = true
                } catch (error: Throwable) {
                    // A write/close error does not prove the descriptor closed. Invalidate
                    // and attempt raw unlink; failed/unreturned deletion stays unconfirmed.
                    fatalLatched.set(true)
                    report.put("reportWriteFailure", errorJson(error))
                        .put("status", "report_persistence_unconfirmed")
                }
                report.put("workerReportWriteSucceeded", reportWriteSucceeded)
                if (!reportWriteSucceeded || fatalLatched.get()) {
                    discardPixels(if (!reportWriteSucceeded) "report_write_or_close_failed" else "caller_abort_latched")
                    if (reportWriteSucceeded) report.put("status", "caller_abort_latched")
                }
                // No second sidecar write: the existing file is explicitly provisional,
                // may describe an earlier candidate, and can NEVER override stop/abort.
                // A timeout racing this final check can still leave raw bytes on disk.
                // Only the caller's joined stop outcome can resolve authority/retention.
                report.put("workerFinishedClock", clockSample())
                finalJson.set(report.toString())
                phase.set("finished")
                ready.countDown()
            }
        }
    }

    private fun fatalReport(status: String): JSONObject = JSONObject()
        .put("schema", "mouse-home63-native-rgba-observer-diagnostic/v2").put("status", status)
        .put("diagnosticOnly", true).put("fullAcceptance", false).put("acceptanceEvaluated", false)
        .put("physicalPhoneVerified", false).put("physicalPresentationVerified", false)
        .put("contentAgeVerified", false).put("motionPassInferred", false)
        .put("cleanupConfirmed", false).put("safeToContinueUi", false).put("mustAbortInstrumentation", true)

    private fun clockSample(): JSONObject {
        val before = SystemClock.elapsedRealtimeNanos()
        val mono = System.nanoTime()
        val uptime = SystemClock.uptimeMillis()
        return JSONObject().put("elapsedBeforeNanos", before).put("systemNanoTime", mono)
            .put("uptimeMillis", uptime).put("elapsedAfterNanos", SystemClock.elapsedRealtimeNanos())
    }

    private fun rectJson(rect: Rect): JSONArray = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun errorJson(error: Throwable): JSONObject = JSONObject().put("class", error.javaClass.name)
        .put("message", error.message?.take(1024) ?: JSONObject.NULL)
        .put("stack", JSONArray(error.stackTrace.take(6).map { it.toString().take(512) }))
    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun sha256(bytes: ByteArray, offset: Int, size: Int): String =
        MessageDigest.getInstance("SHA-256").run { update(bytes, offset, size); hex(digest()) }
    private fun sameBytes(bytes: ByteArray, a: Int, b: Int, size: Int): Boolean {
        for (i in 0 until size) if (bytes[a + i] != bytes[b + i]) return false
        return true
    }
    private fun persist(report: JSONObject, file: File) {
        val bytes = report.toString().toByteArray(Charsets.UTF_8)
        check(bytes.size <= MAX_REPORT_BYTES) { "report_byte_limit" }
        file.writeBytes(bytes)
    }
}
