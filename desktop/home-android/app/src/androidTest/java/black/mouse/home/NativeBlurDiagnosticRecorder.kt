package black.mouse.home

import android.annotation.TargetApi
import android.app.Instrumentation
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Build
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Base64
import android.util.DisplayMetrics
import android.view.Display
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * androidTest-only, failure-only observation of the already owned PUBLIC fixture.
 * No manifest permission, MediaProjection, production capture path or acceptance gate.
 *
 * The caller must serialize use of UiAutomation's process-wide shell identity. The
 * nonblocking, thread-safe guard is polled on the recorder thread. Stop and inspect
 * cleanupConfirmed BEFORE any owner/profile/private/secure transition. A false
 * cleanupConfirmed requires terminating this instrumentation process; a finally
 * block that restores a profile is not safe in that case. close() alone is not an
 * adequate way to inspect this fatal condition.
 *
 * Public synchronous native/Binder calls have no cancel/deadline API. The Java
 * waits and recording loops are bounded, but a stuck native call can prevent
 * cleanup from completing. We report that explicitly and never claim success.
 *
 * Precedent: AOSP Flicker ScreenRecordingRunnable.kt, revision
 * f7cf3acd93b09be443af5bac59540c8566e5794a (public AUTO_MIRROR/codec/muxer).
 */
@TargetApi(31)
object NativeBlurDiagnosticRecorder {
    private const val WIDTH = 720
    private const val HEIGHT = 1600
    private const val FPS = 30
    private const val BIT_RATE = 6_000_000
    private const val CAPTURE_MS = 8_000L
    private const val START_WAIT_MS = 5_000L
    private const val STOP_WAIT_MS = 4_000L
    private const val DRAIN_MS = 1_000L
    private const val DEQUEUE_US = 20_000L
    private const val MAX_OUTPUTS = 512
    private const val MAX_FRAMES = 480
    private const val MAX_SAMPLE_BYTES = 2 * 1024 * 1024
    private const val MAX_PAYLOAD_BYTES = 12L * 1024 * 1024
    private const val MAX_FILE_BYTES = 16L * 1024 * 1024
    private const val MAX_REPORT_BYTES = 2 * 1024 * 1024
    private const val CAPTURE_PERMISSION = "android.permission.CAPTURE_VIDEO_OUTPUT"
    private val active = AtomicBoolean(false)

    class StartFailure(val diagnostic: JSONObject) : IllegalStateException(
        "Native blur diagnostic recorder did not start; cleanupConfirmed=" +
            diagnostic.optBoolean("cleanupConfirmed", false)
    )

    /** Call off the main thread. A StartFailure also needs the fatal-cleanup check. */
    fun start(
        instrumentation: Instrumentation,
        outputDir: File,
        guard: () -> Boolean
    ): Recording {
        check(Build.VERSION.SDK_INT >= 31) { "Native blur recording requires API 31+" }
        check(Looper.myLooper() != Looper.getMainLooper()) { "Do not block the UI thread" }
        if (!active.compareAndSet(false, true)) {
            throw StartFailure(JSONObject().put("status", "another_recorder_is_active")
                .put("diagnosticOnly", true).put("fullAcceptance", false)
                .put("cleanupConfirmed", false).put("safeToContinueUi", false)
                .put("mustAbortInstrumentation", true))
        }
        val recording = try {
            check(outputDir.isDirectory || outputDir.mkdirs()) { "Cannot create recorder output directory" }
            Recording(instrumentation, File.createTempFile("home63-native-blur-", ".mp4", outputDir), guard)
        } catch (failure: Throwable) {
            active.set(false)
            throw failure
        }
        try {
            recording.worker.start()
        } catch (failure: Throwable) {
            recording.videoFile.delete()
            active.set(false)
            throw failure
        }
        var interrupted = false
        val signalled = try {
            recording.ready.await(START_WAIT_MS, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
            interrupted = true
            false
        }
        if (!signalled || !recording.started.get()) {
            recording.reason.compareAndSet(null, if (interrupted) "startup_wait_interrupted" else "startup_not_ready")
            val diagnostic = recording.stop()
            if (interrupted) Thread.currentThread().interrupt()
            throw StartFailure(diagnostic)
        }
        return recording
    }

    class Recording internal constructor(
        private val instrumentation: Instrumentation,
        internal val videoFile: File,
        private val guard: () -> Boolean
    ) : AutoCloseable {
        val reportFile = File(videoFile.parentFile, videoFile.nameWithoutExtension + ".json")
        internal val ready = CountDownLatch(1)
        internal val started = AtomicBoolean(false)
        internal val reason = AtomicReference<String?>(null)
        private val stopping = AtomicBoolean(false)
        private val phase = AtomicReference("created")
        private val finalJson = AtomicReference<String?>(null)
        private val stopLock = Any()
        private var stopJson: String? = null
        internal val worker = Thread({ runWorker() }, "mouse-native-blur-diagnostic").apply {
            isDaemon = true
            uncaughtExceptionHandler = Thread.UncaughtExceptionHandler { _, failure ->
                // A last-resort report is deliberately fatal: cleanup was not verified.
                val report = baseReport().put("status", "uncaught_worker_failure")
                    .put("failure", errorJson(failure)).put("phase", phase.get())
                finalJson.compareAndSet(null, report.toString())
                runCatching { persist(report, reportFile) }
                ready.countDown()
            }
        }

        /** Idempotent. Always inspect cleanupConfirmed, including after StartFailure. */
        fun stop(): JSONObject = synchronized(stopLock) {
            stopJson?.let { return@synchronized JSONObject(it) }
            check(Thread.currentThread() !== worker) { "The recorder worker cannot join itself" }
            stopping.set(true)
            reason.compareAndSet(null, "caller_requested_stop")
            val deadline = SystemClock.elapsedRealtime() + STOP_WAIT_MS
            var interrupted = false
            while (worker.isAlive && SystemClock.elapsedRealtime() < deadline) {
                try {
                    worker.join((deadline - SystemClock.elapsedRealtime()).coerceAtLeast(1L))
                } catch (_: InterruptedException) {
                    interrupted = true
                }
            }
            val report = if (worker.isAlive) {
                // Do not race codec/release calls from a second thread. No UI work
                // may follow this result; the owning test must kill its own process.
                val timeoutFile = File(videoFile.parentFile, videoFile.nameWithoutExtension + "-abort.json")
                baseReport().put("status", "worker_join_timeout")
                    .put("phase", phase.get()).put("stopWaitMs", STOP_WAIT_MS)
                    .put("workerTerminated", false).put("videoUnlinked", videoFile.delete())
                    .put("reportFile", timeoutFile.name).also {
                        runCatching { persist(it, timeoutFile) }.exceptionOrNull()?.let { failure ->
                            it.put("reportWriteFailure", errorJson(failure))
                        }
                    }
            } else {
                finalJson.get()?.let(::JSONObject)
                    ?: baseReport().put("status", "worker_ended_without_report")
            }
            if (!worker.isAlive) report.put("workerTerminated", true)
            if (interrupted) {
                report.put("stopWaitInterrupted", true)
                Thread.currentThread().interrupt()
            }
            stopJson = report.toString()
            JSONObject(requireNotNull(stopJson))
        }

        override fun close() { stop() }

        private fun baseReport(): JSONObject = JSONObject()
            .put("schema", "mouse-home63-native-blur-recorder-diagnostic/v1")
            .put("fixture", true).put("diagnosticOnly", true).put("fullAcceptance", false)
            .put("physicalPhoneVerified", false).put("captureKind", "auto-mirror-virtual-display")
            .put("cleanupConfirmed", false).put("safeToContinueUi", false)
            .put("mustAbortInstrumentation", true).put("reportFile", reportFile.name)
            .put("requested", JSONObject().put("mime", MediaFormat.MIMETYPE_VIDEO_AVC)
                .put("width", WIDTH).put("height", HEIGHT).put("frameRate", FPS)
                .put("bitRate", BIT_RATE).put("maxBFrames", 0)
                .put("avcProfile", MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline)
                .put("maximumCaptureMs", CAPTURE_MS).put("maximumOutputBuffers", MAX_OUTPUTS)
                .put("maximumVideoFrames", MAX_FRAMES).put("maximumSampleBytes", MAX_SAMPLE_BYTES)
                .put("maximumPayloadBytes", MAX_PAYLOAD_BYTES).put("maximumRetainedFileBytes", MAX_FILE_BYTES))
            .put("clockLimitations", JSONArray(listOf(
                "Raw codec PTS are preserved without zero replacement or retiming; their absolute clock domain is not established here.",
                "Elapsed-realtime dequeue brackets describe buffer delivery, not source paint or physical presentation.",
                "The virtual display/encoder adds workload and does not observe physical screen scanout.",
                "The existing periodic fixture cannot establish unambiguous absolute content age.",
                "Requested frame rate is configuration, not a measured glass update count.",
                "Byte budgets and post-write checks bound retained artifacts; MediaMuxer has no per-file OS quota, so a native write can transiently exceed the retention limit."
            )))

        private fun runWorker() {
            val report = baseReport().put("workerStartedClock", clockSample())
            val outputs = JSONArray()
            val cleanup = JSONObject().put("metadataExtractorReleased", true).put("archiveInputClosed", true)
            val cleanupErrors = JSONArray()
            report.put("outputs", outputs).put("cleanup", cleanup).put("cleanupErrors", cleanupErrors)
            var codec: MediaCodec? = null
            var codecStarted = false
            var surface: Surface? = null
            var display: VirtualDisplay? = null
            var descriptor: ParcelFileDescriptor? = null
            var muxer: MediaMuxer? = null
            var muxerStarted = false
            var permissionAttempted = false
            var permissionDropped = true
            var failure: Throwable? = null
            var frames = 0
            var payloadBytes = 0L
            var firstPtsUs: Long? = null
            var lastPtsUs: Long? = null
            var eosSeen = false
            var normalEnd = false
            fun checkOwner() {
                check(guard()) { "public_fixture_guard_lost" }
            }
            fun setupCheckpoint() {
                checkOwner()
                check(!stopping.get()) { "stopped_during_setup" }
            }
            fun releaseStep(name: String, action: () -> Unit) {
                try {
                    action()
                    cleanup.put(name, true)
                } catch (error: Throwable) {
                    cleanup.put(name, false)
                    cleanupErrors.put(JSONObject().put("step", name).put("error", errorJson(error)))
                }
            }
            try {
                setupCheckpoint()
                val manager = requireNotNull(instrumentation.targetContext.getSystemService(DisplayManager::class.java))
                val source = requireNotNull(manager.getDisplay(Display.DEFAULT_DISPLAY))
                val metrics = DisplayMetrics()
                @Suppress("DEPRECATION")
                source.getRealMetrics(metrics)
                val initialRotation = source.rotation
                val sourceWidth = metrics.widthPixels
                val sourceHeight = metrics.heightPixels
                check(sourceWidth > 0 && sourceHeight > 0 &&
                    sourceWidth.toLong() * HEIGHT == sourceHeight.toLong() * WIDTH) {
                    "source_aspect_ratio_does_not_match_720x1600"
                }
                val density = (metrics.densityDpi.toLong() * WIDTH / sourceWidth).toInt().coerceAtLeast(1)
                report.put("sourceDisplay", JSONObject().put("displayId", source.displayId)
                    .put("width", sourceWidth).put("height", sourceHeight)
                    .put("densityDpi", metrics.densityDpi).put("rotation", initialRotation))
                    .put("virtualDisplayDensityDpi", density)

                phase.set("codec_setup")
                val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, WIDTH, HEIGHT).apply {
                    setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                    setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE)
                    setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
                    setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, FPS.toFloat())
                    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                    setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
                    setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline)
                }
                report.put("requestedFormat", formatJson(format))
                codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
                val encoder = requireNotNull(codec)
                report.put("codec", JSONObject().put("name", encoder.name)
                    .put("canonicalName", encoder.canonicalName)
                    .put("hardwareAccelerated", encoder.codecInfo.isHardwareAccelerated)
                    .put("softwareOnly", encoder.codecInfo.isSoftwareOnly))
                encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                surface = encoder.createInputSurface()
                setupCheckpoint()
                descriptor = ParcelFileDescriptor.open(videoFile, ParcelFileDescriptor.MODE_READ_WRITE or
                    ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE)
                muxer = MediaMuxer(requireNotNull(descriptor).fileDescriptor, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
                // MediaMuxer duplicates the FD. Its public contract permits closing
                // our descriptor immediately after construction.
                requireNotNull(descriptor).close()
                descriptor = null
                val writer = requireNotNull(muxer)
                writer.setOrientationHint(0)
                encoder.start()
                codecStarted = true
                report.put("configuredInputFormat", formatJson(encoder.inputFormat))
                setupCheckpoint()
                phase.set("creating_virtual_display")
                val automation = instrumentation.uiAutomation
                permissionAttempted = true
                permissionDropped = false
                report.put("permission", JSONObject().put("name", CAPTURE_PERMISSION)
                    .put("mode", "temporary-test-shell-delegation").put("manifestPermissionAdded", false))
                val mirrorBefore = SystemClock.elapsedRealtimeNanos()
                try {
                    automation.adoptShellPermissionIdentity(CAPTURE_PERMISSION)
                    setupCheckpoint()
                    display = requireNotNull(manager.createVirtualDisplay(
                        "mouse-public-native-blur-diagnostic", WIDTH, HEIGHT, density,
                        requireNotNull(surface), DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR
                    )) { "auto_mirror_virtual_display_refused" }
                } finally {
                    // Identity is not held for the eight-second recording.
                    automation.dropShellPermissionIdentity()
                    permissionDropped = true
                }
                val mirrorAfter = SystemClock.elapsedRealtimeNanos()
                report.put("mirrorCreateElapsedNanos", JSONArray(listOf(mirrorBefore, mirrorAfter)))
                    .put("captureStartedClock", clockSample())
                    .put("permissionDroppedImmediatelyAfterCreate", permissionDropped)
                setupCheckpoint()
                phase.set("recording")
                val captureDeadline = mirrorAfter / 1_000_000L + CAPTURE_MS
                var nextGeometryCheck = 0L
                var drainDeadline: Long? = null
                var track = -1
                val info = MediaCodec.BufferInfo()
                started.set(true)
                ready.countDown()
                while (!eosSeen) {
                    checkOwner()
                    val now = SystemClock.elapsedRealtime()
                    if (now >= nextGeometryCheck) {
                        @Suppress("DEPRECATION")
                        source.getRealMetrics(metrics)
                        check(source.rotation == initialRotation && metrics.widthPixels == sourceWidth &&
                            metrics.heightPixels == sourceHeight) { "source_display_geometry_changed" }
                        nextGeometryCheck = now + 250L
                    }
                    if (drainDeadline == null && (stopping.get() || now >= captureDeadline)) {
                        reason.compareAndSet(null, "maximum_capture_duration")
                        phase.set("stopping_mirror")
                        requireNotNull(display).release()
                        display = null
                        report.put("mirrorReleasedClock", clockSample())
                        encoder.signalEndOfInputStream()
                        drainDeadline = SystemClock.elapsedRealtime() + DRAIN_MS
                        phase.set("draining")
                    }
                    if (drainDeadline != null && SystemClock.elapsedRealtime() >= drainDeadline) {
                        error("encoder_eos_drain_timeout")
                    }
                    val before = SystemClock.elapsedRealtimeNanos()
                    val index = encoder.dequeueOutputBuffer(info, DEQUEUE_US)
                    val after = SystemClock.elapsedRealtimeNanos()
                    when {
                        index == MediaCodec.INFO_TRY_AGAIN_LATER -> Unit
                        index == MediaCodec.INFO_OUTPUT_BUFFERS_CHANGED -> Unit
                        index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            check(track == -1) { "encoder_output_format_changed_twice" }
                            val actual = encoder.outputFormat
                            report.put("outputFormat", formatJson(actual))
                            check(actual.getInteger(MediaFormat.KEY_WIDTH) == WIDTH &&
                                actual.getInteger(MediaFormat.KEY_HEIGHT) == HEIGHT &&
                                actual.getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_VIDEO_AVC) {
                                "encoder_output_dimensions_or_mime_changed"
                            }
                            track = writer.addTrack(actual)
                            writer.start()
                            muxerStarted = true
                        }
                        index >= 0 -> {
                            try {
                                check(outputs.length() < MAX_OUTPUTS) { "output_buffer_limit" }
                                val config = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
                                val eos = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                                val hasFrame = info.size > 0 && !config
                                val row = JSONObject().put("outputIndex", outputs.length())
                                    .put("rawPresentationTimeUs", info.presentationTimeUs)
                                    .put("size", info.size).put("offset", info.offset).put("flags", info.flags)
                                    .put("codecConfig", config).put("endOfStream", eos).put("videoSample", hasFrame)
                                    .put("dequeueBeforeElapsedNanos", before).put("dequeueAfterElapsedNanos", after)
                                    .put("deliveryClock", clockSample()).put("writtenToMuxer", false)
                                outputs.put(row)
                                check(info.size >= 0 && info.size <= MAX_SAMPLE_BYTES) { "encoded_sample_size_limit" }
                                check(info.flags and MediaCodec.BUFFER_FLAG_PARTIAL_FRAME == 0) { "partial_frame_not_supported" }
                                payloadBytes += info.size.toLong()
                                check(payloadBytes <= MAX_PAYLOAD_BYTES) { "encoded_payload_byte_limit" }
                                if (hasFrame) {
                                    check(frames < MAX_FRAMES) { "video_frame_limit" }
                                    // Empty EOS/config buffers may have a zero PTS;
                                    // frame payloads never receive a substitute PTS.
                                    check(info.presentationTimeUs > 0L) { "zero_or_negative_video_pts" }
                                    check(lastPtsUs == null || info.presentationTimeUs > requireNotNull(lastPtsUs)) {
                                        "nonmonotonic_video_pts"
                                    }
                                    check(muxerStarted && track >= 0) { "video_before_output_format" }
                                    val buffer = requireNotNull(encoder.getOutputBuffer(index))
                                    check(info.offset >= 0 && info.offset.toLong() + info.size <= buffer.capacity()) {
                                        "invalid_codec_buffer_range"
                                    }
                                    buffer.position(info.offset)
                                    buffer.limit(info.offset + info.size)
                                    check(videoFile.length() <= MAX_FILE_BYTES) { "mp4_byte_limit" }
                                    writer.writeSampleData(track, buffer, info)
                                    check(videoFile.length() <= MAX_FILE_BYTES) { "mp4_byte_limit" }
                                    row.put("writtenToMuxer", true).put("videoSampleIndex", frames)
                                    if (firstPtsUs == null) firstPtsUs = info.presentationTimeUs
                                    lastPtsUs = info.presentationTimeUs
                                    frames++
                                }
                                eosSeen = eos
                            } finally {
                                encoder.releaseOutputBuffer(index, false)
                            }
                        }
                        else -> error("unknown_codec_dequeue_result_$index")
                    }
                }
                check(drainDeadline != null) { "unexpected_encoder_eos" }
                check(frames > 0) { "no_encoded_video_frames" }
                checkOwner()
                normalEnd = true
            } catch (error: Throwable) {
                failure = error
                report.put("failure", errorJson(error))
            } finally {
                phase.set("cleanup")
                // Each independent operation is attempted after earlier exceptions.
                // A native call that never returns is handled by stop's fatal timeout.
                releaseStep("virtualDisplayReleased") { display?.release(); display = null }
                releaseStep("shellIdentityDropped") {
                    if (permissionAttempted && !permissionDropped) instrumentation.uiAutomation.dropShellPermissionIdentity()
                    permissionDropped = true
                }
                releaseStep("inputSurfaceReleased") { surface?.release(); surface = null }
                releaseStep("codecStopped") { if (codecStarted) codec?.stop(); codecStarted = false }
                releaseStep("codecReleased") { codec?.release(); codec = null }
                releaseStep("muxerStopped") { if (muxerStarted) muxer?.stop(); muxerStarted = false }
                releaseStep("muxerReleased") { muxer?.release(); muxer = null }
                releaseStep("descriptorClosed") { descriptor?.close(); descriptor = null }
                val captureCleanupConfirmed = listOf("virtualDisplayReleased", "shellIdentityDropped",
                    "inputSurfaceReleased", "codecReleased", "muxerReleased", "descriptorClosed")
                    .all { cleanup.optBoolean(it, false) }
                report.put("stopReason", reason.get() ?: "recorder_failure")
                    .put("videoSamples", frames).put("encodedPayloadBytes", payloadBytes)
                    .put("rawFirstVideoPtsUs", firstPtsUs ?: JSONObject.NULL)
                    .put("rawLastVideoPtsUs", lastPtsUs ?: JSONObject.NULL)
                    .put("rawPtsSpanUs", if (firstPtsUs != null && lastPtsUs != null)
                        requireNotNull(lastPtsUs) - requireNotNull(firstPtsUs) else JSONObject.NULL)
                    .put("ptsPassedToMuxerUnmodified", true).put("encoderEosSeen", eosSeen)
                    .put("captureFinishedClock", clockSample())
                var retained = normalEnd && failure == null && captureCleanupConfirmed && cleanupErrors.length() == 0
                if (retained) {
                    try {
                        check(guard()) { "public_fixture_guard_lost_before_archive" }
                        check(videoFile.isFile && videoFile.length() in 1L..MAX_FILE_BYTES) { "final_mp4_byte_limit" }
                        phase.set("reading_final_container")
                        report.put("video", videoMetadata(videoFile, cleanup))
                        check(guard()) { "public_fixture_guard_lost_during_archive" }
                    } catch (error: Throwable) {
                        retained = false
                        report.put("archiveFailure", errorJson(error))
                    }
                }
                if (!retained) {
                    report.remove("video")
                    report.put("invalidVideoDeleted", !videoFile.exists() || videoFile.delete())
                }
                val cleanupConfirmed = captureCleanupConfirmed && cleanup.optBoolean("metadataExtractorReleased", false) &&
                    cleanup.optBoolean("archiveInputClosed", false)
                report.put("cleanupConfirmed", cleanupConfirmed).put("safeToContinueUi", cleanupConfirmed)
                    .put("mustAbortInstrumentation", !cleanupConfirmed).put("workerReachedFinalReport", true)
                report.put("videoRetained", retained).put("status", if (retained) "diagnostic_recorded" else "diagnostic_refused")
                    .put("finishedClock", clockSample())
                phase.set("writing_report")
                try {
                    persist(report, reportFile)
                } catch (error: Throwable) {
                    report.put("reportWriteFailure", errorJson(error))
                }
                finalJson.set(report.toString())
                phase.set("finished")
                if (cleanupConfirmed) active.set(false)
                ready.countDown()
            }
        }
    }

    private fun clockSample(): JSONObject {
        val before = SystemClock.elapsedRealtimeNanos()
        val monotonic = System.nanoTime()
        val uptimeMs = SystemClock.uptimeMillis()
        val after = SystemClock.elapsedRealtimeNanos()
        return JSONObject().put("elapsedBeforeNanos", before).put("systemNanoTime", monotonic)
            .put("uptimeMillis", uptimeMs).put("elapsedAfterNanos", after)
            .put("uptimeQuantizationMs", 1)
    }

    private fun errorJson(error: Throwable): JSONObject = JSONObject()
        .put("class", error.javaClass.name).put("message", error.message?.take(2048) ?: JSONObject.NULL)
        .put("stack", JSONArray(error.stackTrace.take(8).map { it.toString().take(512) }))

    private fun formatJson(format: MediaFormat): JSONObject {
        val result = JSONObject().put("description", format.toString().take(16_384))
        val keys = format.keys.sorted()
        check(keys.size <= 128) { "media_format_key_limit" }
        var binaryBytes = 0
        for (key in keys) {
            val value: Any = when (format.getValueTypeForKey(key)) {
                MediaFormat.TYPE_INTEGER -> format.getInteger(key)
                MediaFormat.TYPE_LONG -> format.getLong(key)
                MediaFormat.TYPE_FLOAT -> format.getFloat(key)
                MediaFormat.TYPE_STRING -> format.getString(key)?.take(4096) ?: JSONObject.NULL
                MediaFormat.TYPE_BYTE_BUFFER -> {
                    val bytes = requireNotNull(format.getByteBuffer(key)).duplicate()
                    check(bytes.remaining() <= 65_536 - binaryBytes) { "media_format_byte_buffer_limit" }
                    val copy = ByteArray(bytes.remaining())
                    bytes.get(copy)
                    binaryBytes += copy.size
                    JSONObject().put("bytes", copy.size).put("base64", Base64.encodeToString(copy, Base64.NO_WRAP))
                }
                else -> JSONObject.NULL
            }
            result.put(key, value)
        }
        return result
    }

    private fun videoMetadata(file: File, cleanup: JSONObject): JSONObject {
        val extractor = MediaExtractor()
        cleanup.put("metadataExtractorReleased", false)
        val metadata = JSONObject().put("file", file.name).put("size", file.length())
        try {
            extractor.setDataSource(file.absolutePath)
            check(extractor.trackCount == 1) { "unexpected_mp4_track_count" }
            val format = extractor.getTrackFormat(0)
            metadata.put("containerFormat", formatJson(format))
                .put("containerDurationUs", if (format.containsKey(MediaFormat.KEY_DURATION))
                    format.getLong(MediaFormat.KEY_DURATION) else JSONObject.NULL)
                .put("durationSource", "MediaExtractor track KEY_DURATION; not a physical presentation duration")
        } finally {
            extractor.release()
            cleanup.put("metadataExtractorReleased", true)
        }
        val digest = MessageDigest.getInstance("SHA-256")
        var size = 0L
        val input = file.inputStream()
        cleanup.put("archiveInputClosed", false)
        try {
            val buffer = ByteArray(65_536)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                size += count
                check(size <= MAX_FILE_BYTES) { "mp4_hash_byte_limit" }
                digest.update(buffer, 0, count)
            }
        } finally {
            input.close()
            cleanup.put("archiveInputClosed", true)
        }
        check(size == metadata.getLong("size") && size == file.length()) { "mp4_changed_during_hash" }
        return metadata.put("sha256", digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) })
    }

    private fun persist(report: JSONObject, file: File) {
        val bytes = report.toString().toByteArray(Charsets.UTF_8)
        check(bytes.size <= MAX_REPORT_BYTES) { "recorder_report_byte_limit" }
        file.writeBytes(bytes)
    }
}
