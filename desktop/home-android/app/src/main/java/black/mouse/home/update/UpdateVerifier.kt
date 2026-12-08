package black.mouse.home.update

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import java.io.File
import java.security.MessageDigest

/** Independent APK metadata and certificate checks, repeated immediately before Android's installer. */
internal object UpdateVerifier {
    @Suppress("DEPRECATION")
    private fun flags() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    @Suppress("DEPRECATION")
    private fun code(info: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
    @Suppress("DEPRECATION")
    private fun signers(info: PackageInfo): Set<String> {
        val certificates = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        updateRequire(certificates != null && certificates.size == 1, "wrong_signer")
        return requireNotNull(certificates).map { hash(it.toByteArray()) }.toSet()
    }
    @Suppress("DEPRECATION")
    fun installed(context: Context): InstalledUpdateIdentity {
        val info = context.packageManager.getPackageInfo(context.packageName, flags())
        return InstalledUpdateIdentity(info.packageName, code(info), info.versionName ?: "", signers(info))
    }
    fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it.toInt() and 255) }
    fun hash(file: File, alive: () -> Unit = {}): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val bytes = ByteArray(128 * 1024)
            while (true) {
                alive()
                val count = input.read(bytes)
                if (count < 0) break
                digest.update(bytes, 0, count)
            }
        }
        alive()
        return digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    @Suppress("DEPRECATION")
    fun verify(context: Context, file: File, candidate: UpdateCandidate, installed: InstalledUpdateIdentity, alive: () -> Unit = {}) {
        UpdatePolicy.upgrade(candidate, installed, Build.VERSION.SDK_INT)
        updateRequire(file.isFile && file.length() == candidate.size && file.length() <= UpdatePolicy.MAX_APK, "size_mismatch")
        updateRequire(hash(file, alive) == candidate.sha256, "hash_mismatch")
        alive()
        val info = context.packageManager.getPackageArchiveInfo(file.absolutePath, flags()) ?: throw UpdateFailure("archive_invalid")
        updateRequire(info.packageName == installed.applicationId && info.packageName == candidate.applicationId, "wrong_package")
        updateRequire(code(info) == candidate.code && info.versionName == candidate.versionName, "version_mismatch")
        val application = info.applicationInfo ?: throw UpdateFailure("archive_invalid")
        updateRequire(application.minSdkVersion == candidate.minSdk && application.targetSdkVersion == candidate.targetSdk && application.minSdkVersion <= Build.VERSION.SDK_INT, "sdk_unsupported")
        updateRequire(signers(info) == installed.signers && signers(info) == setOf(candidate.signerSha256), "wrong_signer")
        alive()
    }
}
