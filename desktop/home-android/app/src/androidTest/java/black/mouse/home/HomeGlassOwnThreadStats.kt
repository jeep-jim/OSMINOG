package black.mouse.home

import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.system.Os
import android.system.OsConstants
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.nio.file.Files
import java.nio.file.Paths
import java.util.concurrent.TimeoutException

/** Optional own-process counters. Errors are data, never profiler/acceptance gates. */
internal object HomeGlassOwnThreadStats {
    private const val MAX_TIDS = 256
    private const val MAX_TARGETS = 8
    private const val MAX_FILE_BYTES = 4096
    private const val MAX_SNAPSHOT_BYTES = 16 * 1024
    private const val SNAPSHOT_BUDGET_NANOS = 250_000_000L
    private val names = setOf("MouseGlassCopy", "RenderThread")
    private data class Read(val text: String, val startedAtNanos: Long, val endedAtNanos: Long)

    private fun read(path: String, deadline: Long): Read {
        val started = SystemClock.elapsedRealtimeNanos()
        if (started >= deadline) throw TimeoutException("snapshot-deadline")
        val buffer = ByteArray(MAX_FILE_BYTES)
        var size = 0
        FileInputStream(File(path)).use { input ->
            while (size < buffer.size) {
                if (SystemClock.elapsedRealtimeNanos() >= deadline) throw TimeoutException("snapshot-deadline")
                val count = input.read(buffer, size, buffer.size - size)
                if (count < 0) return Read(String(buffer, 0, size, Charsets.UTF_8), started,
                    SystemClock.elapsedRealtimeNanos())
                if (count == 0) throw IllegalStateException("zero-byte-read")
                size += count
            }
        }
        // Reaching the cap is rejected without reading a 4097th byte.
        throw IllegalStateException("proc-file-byte-cap")
    }

    private fun parseStat(value: Read): JSONObject {
        val left = value.text.indexOf('(')
        val right = value.text.lastIndexOf(')')
        check(left > 0 && right > left && value.text.getOrNull(right + 1) == ' ')
        val id = value.text.substring(0, left).trim().toInt()
        val comm = value.text.substring(left + 1, right)
        val fields = value.text.substring(right + 2).trim().split(Regex("\\s+"))
        check(id > 0 && fields.size >= 20)
        // Remaining index0 is Linux stat field3 (state). Source b66429556fb8 array.c.
        val user = fields[11].toLong(); val system = fields[12].toLong()
        val start = fields[19].toLong()
        check(user >= 0 && system >= 0 && start >= 0)
        return JSONObject().put("id", id).put("comm", comm).put("state", fields[0])
            .put("userTicks", user).put("systemTicks", system).put("startTicks", start)
            .put("priority", fields[15].toLong()).put("nice", fields[16].toLong())
            .put("readStartedAtNanos", value.startedAtNanos).put("readEndedAtNanos", value.endedAtNanos)
    }

    private fun sameIdentity(a: JSONObject?, b: JSONObject?, id: Int): Boolean =
        a != null && b != null && a.getInt("id") == id && b.getInt("id") == id &&
            a.getLong("startTicks") == b.getLong("startTicks")

    fun snapshot(label: String): JSONObject {
        val started = SystemClock.elapsedRealtimeNanos()
        val deadline = started + SNAPSHOT_BUDGET_NANOS
        val pid = Process.myPid()
        val targets = JSONArray()
        val errors = JSONArray()
        var additionalErrors = 0
        var scanned = 0
        var scanComplete = false
        val observedNames = mutableSetOf<String>()
        val result = JSONObject().put("schema", "mouse-home63-own-thread-stat/v1")
            .put("diagnosticOnly", true).put("passed", false).put("fullAcceptance", false)
            .put("label", label).put("ownPid", pid).put("collectorTid", Process.myTid())
            .put("startedAtNanos", started).put("bestEffortDeadlineNanos", deadline)
            .put("deadlineCanCancelBlockingRead", false).put("maxTids", MAX_TIDS)
            .put("maxTargets", MAX_TARGETS).put("maxFileBytes", MAX_FILE_BYTES)
            .put("maxSnapshotBytes", MAX_SNAPSHOT_BYTES)
            .put("targets", targets).put("errors", errors)
            .put("scope", "Only this process; two later diagnostic boundaries, not the original motion interval")
            .put("schedstatSource", "b66429556fb8: CONFIG_SCHED_INFO exports sum_exec_runtime/run_delay/pcount")
            .put("sysctlScope", "Supplementary read only; sched_schedstats does not gate task schedstat in this source")
            .put("zeroRunDelayProvesNoWait", false)
            .put("limits", "Pending runqueue wait may be unaccounted; no stacks or blocking-cause attribution")
        fun <T> attempt(stage: String, tid: Int? = null, block: () -> T): T? = try { block() }
        catch (failure: Throwable) {
            if (errors.length() < 16) errors.put(JSONObject().put("stage", stage)
                .put("tid", tid ?: JSONObject.NULL).put("errorClass", failure.javaClass.name.take(160))
                .put("errorMessage", failure.message?.take(160) ?: JSONObject.NULL)
                .put("observedAtNanos", SystemClock.elapsedRealtimeNanos()))
            else additionalErrors++
            null
        }
        if (Looper.myLooper() === Looper.getMainLooper()) return result
            .put("skipped", "main-thread-io-refused").put("ownProcessIdentityStable", false)
            .put("finishedAtNanos", SystemClock.elapsedRealtimeNanos())
        val before = attempt("self-stat-before") { parseStat(read("/proc/self/stat", deadline)) }
        result.put("ownProcessBefore", before ?: JSONObject.NULL)
        val ticks = attempt("clock-ticks") { Os.sysconf(OsConstants._SC_CLK_TCK).also { check(it > 0) } }
        result.put("clockTicksPerSecond", ticks ?: JSONObject.NULL)
        val setting = attempt("sched-schedstats-read") {
            val value = read("/proc/sys/kernel/sched_schedstats", deadline)
            val number = value.text.trim().toInt()
            check(number == 0 || number == 1)
            JSONObject().put("value", number).put("readStartedAtNanos", value.startedAtNanos)
                .put("readEndedAtNanos", value.endedAtNanos)
        }
        result.put("schedSchedstatsSysctl", setting ?: JSONObject.NULL)
        if (before != null && before.getInt("id") == pid) attempt("own-task-scan") {
            Files.newDirectoryStream(Paths.get("/proc/self/task")).use { entries ->
                val iterator = entries.iterator()
                while (iterator.hasNext()) {
                    if (SystemClock.elapsedRealtimeNanos() >= deadline) {
                        result.put("scanDeadlineReached", true); break
                    }
                    if (scanned >= MAX_TIDS) { result.put("tidLimitReached", true); break }
                    if (targets.length() >= MAX_TARGETS) { result.put("targetLimitReached", true); break }
                    val item = iterator.next()
                    val tid = item.fileName.toString().toIntOrNull() ?: continue
                    if (tid <= 0) continue
                    scanned++
                    val path = "/proc/self/task/$tid"
                    val comm = attempt("task-comm", tid) { read("$path/comm", deadline).text.trimEnd('\n') }
                    if (comm !in names) continue
                    observedNames.add(requireNotNull(comm))
                    val row = JSONObject().put("tid", tid).put("comm", comm)
                        .put("startedAtNanos", SystemClock.elapsedRealtimeNanos())
                    targets.put(row)
                    val first = attempt("task-stat-before", tid) { parseStat(read("$path/stat", deadline)) }
                    row.put("statBefore", first ?: JSONObject.NULL)
                    if (first != null && first.getInt("id") == tid && first.getString("comm") == comm) {
                        val nice = attempt("thread-priority", tid) {
                            if (SystemClock.elapsedRealtimeNanos() >= deadline) throw TimeoutException("snapshot-deadline")
                            JSONObject().put("startedAtNanos", SystemClock.elapsedRealtimeNanos())
                                .put("value", Process.getThreadPriority(tid))
                                .put("endedAtNanos", SystemClock.elapsedRealtimeNanos())
                        }
                        row.put("androidThreadPriority", nice ?: JSONObject.NULL)
                        val sched = attempt("task-schedstat", tid) {
                            val raw = read("$path/schedstat", deadline)
                            val fields = raw.text.trim().split(Regex("\\s+"))
                            check(fields.size == 3)
                            val values = fields.map { it.toLong().also { n -> check(n >= 0) } }
                            JSONObject().put("runtimeNanos", values[0]).put("runDelayNanos", values[1])
                                .put("runCount", values[2]).put("raw", raw.text)
                                .put("readStartedAtNanos", raw.startedAtNanos).put("readEndedAtNanos", raw.endedAtNanos)
                        }
                        row.put("schedstat", sched ?: JSONObject.NULL)
                    }
                    val last = attempt("task-stat-after", tid) { parseStat(read("$path/stat", deadline)) }
                    row.put("statAfter", last ?: JSONObject.NULL)
                        .put("identityStable", sameIdentity(first, last, tid) &&
                            first?.optString("comm") == comm && last?.optString("comm") == comm)
                        .put("finishedAtNanos", SystemClock.elapsedRealtimeNanos())
                }
                scanComplete = !iterator.hasNext()
            }
        }
        val after = attempt("self-stat-after") { parseStat(read("/proc/self/stat", deadline)) }
        val finished = SystemClock.elapsedRealtimeNanos()
        result.put("ownProcessAfter", after ?: JSONObject.NULL)
            .put("ownProcessIdentityStable", sameIdentity(before, after, pid))
            .put("scannedTids", scanned).put("scanComplete", scanComplete)
            .put("namesNotObserved", JSONArray((names - observedNames).toList()))
            .put("additionalErrors", additionalErrors).put("finishedAtNanos", finished)
            .put("bestEffortDeadlineExceeded", finished > deadline)
        val encodedBytes = result.toString().toByteArray(Charsets.UTF_8).size
        if (encodedBytes > MAX_SNAPSHOT_BYTES) return JSONObject()
            .put("schema", "mouse-home63-own-thread-stat/v1").put("diagnosticOnly", true)
            .put("passed", false).put("fullAcceptance", false).put("label", label).put("ownPid", pid)
            .put("unavailable", "snapshot-byte-cap").put("encodedBytes", encodedBytes)
            .put("maxSnapshotBytes", MAX_SNAPSHOT_BYTES).put("ownProcessIdentityStable", false)
            .put("startedAtNanos", started).put("finishedAtNanos", SystemClock.elapsedRealtimeNanos())
        return result
    }
}
