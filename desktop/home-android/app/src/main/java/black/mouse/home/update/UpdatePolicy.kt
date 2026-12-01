package black.mouse.home.update

import black.mouse.home.flash.Wire
import java.net.URI
import java.time.Instant

data class UpdateCandidate(
    val versionName: String,
    val code: Long,
    val size: Long,
    val notes: String,
    internal val applicationId: String,
    internal val url: String,
    internal val sha256: String,
    internal val signerSha256: String,
    internal val minSdk: Int,
    internal val targetSdk: Int,
    internal val rawFeed: String
)

data class UpdateState(
    val phase: String = "idle",
    val candidate: UpdateCandidate? = null,
    val received: Long = 0,
    val total: Long = 0,
    val errorCode: String? = null,
    val installPermissionRequired: Boolean = false
)

internal class UpdateFailure(val code: String) : IllegalStateException(code)
internal fun updateRequire(value: Boolean, code: String) { if (!value) throw UpdateFailure(code) }
internal data class UpdateTrust(val applicationId: String, val signerSha256: String, val feedUrl: String, val testOrigin: String? = null)
internal data class InstalledUpdateIdentity(val applicationId: String, val code: Long, val versionName: String, val signers: Set<String>)

/** Strict security fields in the public v1 schema; bounded future metadata does not change download authority. */
internal object UpdatePolicy {
    const val FEED = "https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/channels/mouse/home-android.json"
    const val APPLICATION_ID = "black.mouse.home"
    const val SIGNER = "d0f552cda0525bb67de53c8dabd5452f3ad84afe5f0bc2746d506f310f4497bf"
    const val MAX_APK = 512L * 1024 * 1024
    const val MAX_FEED = 64 * 1024
    private const val RELEASE_ROOT = "https://github.com/jeep-jim/OSMINOG-Releases/releases/download/"
    private val REQUIRED = setOf("schema", "platform", "arch", "applicationId", "versionCode", "version", "url", "size", "digest", "minSdk", "targetSdk", "signerSha256")
    val production = UpdateTrust(APPLICATION_ID, SIGNER, FEED)

    fun parse(raw: String, trust: UpdateTrust): UpdateCandidate {
        try {
            val value = Wire.parse(raw, MAX_FEED)
            updateRequire(value.keys.containsAll(REQUIRED), "feed_invalid")
            updateRequire(Wire.integer(value["schema"]) == 1L && value["platform"] == "android" && value["arch"] == "universal", "feed_invalid")
            val packageName = Wire.string(value["applicationId"], 120)
            updateRequire(packageName == trust.applicationId, "wrong_package")
            val code = Wire.integer(value["versionCode"])
            updateRequire(code in 1..Int.MAX_VALUE.toLong(), "feed_invalid")
            val version = Wire.string(value["version"], 32)
            updateRequire(version.matches(Regex("[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,5}")), "feed_invalid")
            val size = Wire.integer(value["size"])
            updateRequire(size in 1..MAX_APK, "too_large")
            val digest = Wire.string(value["digest"], 71)
            updateRequire(digest.matches(Regex("sha256:[a-f0-9]{64}")), "feed_invalid")
            val signer = Wire.hash(value["signerSha256"])
            updateRequire(signer == trust.signerSha256, "wrong_signer")
            val minSdk = Wire.integer(value["minSdk"])
            val targetSdk = Wire.integer(value["targetSdk"])
            updateRequire(minSdk in 26..1000 && targetSdk in minSdk..1000, "feed_invalid")
            val url = Wire.string(value["url"], 2048)
            initialAsset(url, version, trust)
            val notes = if (value.containsKey("notes")) Wire.string(value["notes"], 12000) else ""
            updateRequire(notes.none { it.code < 32 && it != '\n' && it != '\r' && it != '\t' }, "feed_invalid")
            value["source"]?.let { updateRequire(Wire.string(it, 40).matches(Regex("[a-f0-9]{40}")), "feed_invalid") }
            for (key in listOf("sourceRun", "sourceAttempt")) value[key]?.let { updateRequire(Wire.integer(it) > 0, "feed_invalid") }
            value["publishedAt"]?.let { Instant.parse(Wire.string(it, 40)) }
            for (key in listOf("prerelease", "physicalPhoneVerified", "fullAcceptance", "actualSignedApkEmulatorVerified"))
                if (value.containsKey(key)) Wire.bool(value[key])
            return UpdateCandidate(version, code, size, notes, packageName, url, digest.removePrefix("sha256:"), signer, minSdk.toInt(), targetSdk.toInt(), raw)
        } catch (error: UpdateFailure) { throw error }
        catch (_: Exception) { throw UpdateFailure("feed_invalid") }
    }

    fun installedMatches(installed: InstalledUpdateIdentity, trust: UpdateTrust) {
        updateRequire(installed.applicationId == trust.applicationId, "wrong_package")
        updateRequire(installed.signers == setOf(trust.signerSha256), "wrong_signer")
    }
    fun upgrade(candidate: UpdateCandidate, installed: InstalledUpdateIdentity, sdk: Int) {
        updateRequire(candidate.applicationId == installed.applicationId, "wrong_package")
        updateRequire(candidate.code > installed.code && compareVersions(candidate.versionName, installed.versionName) > 0, "downgrade")
        updateRequire(candidate.minSdk <= sdk, "sdk_unsupported")
        updateRequire(installed.signers == setOf(candidate.signerSha256), "wrong_signer")
    }
    private fun compareVersions(first: String, second: String): Int {
        val a = first.split('.').map { it.toIntOrNull() ?: throw UpdateFailure("version_mismatch") }
        val b = second.split('.').map { it.toIntOrNull() ?: throw UpdateFailure("version_mismatch") }
        updateRequire(a.size == 3 && b.size == 3, "version_mismatch")
        for (index in 0..2) if (a[index] != b[index]) return a[index].compareTo(b[index])
        return 0
    }

    private fun uri(address: String): URI {
        val result = try { URI(address) } catch (_: Exception) { throw UpdateFailure("host_not_allowed") }
        updateRequire(address.length <= 12000 && result.host != null && result.userInfo == null && result.rawFragment == null &&
            !address.contains('\\') && !address.any { it.code < 33 } && result.normalize() == result, "host_not_allowed")
        return result
    }
    fun debugOrigin(address: String): String {
        val value = uri(address)
        updateRequire(value.scheme == "http" && value.host in setOf("127.0.0.1", "10.0.2.2") && value.port in 1..65535 &&
            value.rawQuery == null && value.rawPath.matches(Regex("/[A-Za-z0-9_./-]+")), "host_not_allowed")
        return "http://${value.host}:${value.port}"
    }
    fun feed(address: String, trust: UpdateTrust) {
        updateRequire(address == trust.feedUrl, "host_not_allowed")
        if (trust.testOrigin == null) updateRequire(address == FEED, "host_not_allowed")
        else updateRequire(debugOrigin(address) == trust.testOrigin, "host_not_allowed")
    }
    fun initialAsset(address: String, version: String, trust: UpdateTrust) {
        val value = uri(address)
        if (trust.testOrigin != null) {
            updateRequire(debugOrigin(address) == trust.testOrigin && value.rawPath.endsWith(".apk"), "host_not_allowed")
        } else {
            updateRequire(address == "${RELEASE_ROOT}mouse-home-android-v$version/Mouse-Home-$version-Android.apk", "host_not_allowed")
        }
    }
    fun redirect(address: String, candidate: UpdateCandidate, trust: UpdateTrust) {
        val value = uri(address)
        if (trust.testOrigin != null) {
            initialAsset(address, candidate.versionName, trust)
            return
        }
        updateRequire(value.scheme == "https" && value.port in setOf(-1, 443), "host_not_allowed")
        if (value.host == "github.com") { initialAsset(address, candidate.versionName, trust); return }
        updateRequire(value.host in setOf("release-assets.githubusercontent.com", "objects.githubusercontent.com") &&
            value.rawPath.startsWith("/github-production-release-asset") && value.rawPath.length in 10..2048, "host_not_allowed")
    }
}
