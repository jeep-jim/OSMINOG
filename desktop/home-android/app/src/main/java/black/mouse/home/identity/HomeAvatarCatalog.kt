package black.mouse.home.identity

import android.content.Context
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder

data class HomeAvatar(val presetId: String, val name: String, val nameEn: String, val rarity: String,
    val path: String, val sha256: String) {
    val rare get() = rarity == "rare"
    fun label(russian: Boolean) = if (russian) name else nameEn
}
data class HomeAvatarAccess(val unlockedPresetIds: Set<String>, val earned: Boolean = false, val progress: Int = 0)

/** The package owns paths and bytes. User input can select only a catalog ID. */
class HomeAvatarCatalog private constructor(val items: List<HomeAvatar>) {
    fun find(id: String) = items.firstOrNull { it.presetId == id }
    fun commonAccess() = HomeAvatarAccess(items.filterNot { it.rare }.map { it.presetId }.toSet())
    fun readImage(context: Context, avatar: HomeAvatar): ByteArray {
        require(find(avatar.presetId) == avatar)
        return context.assets.open("mouse-avatars/" + avatar.path).use { it.readBytesBounded(512 * 1024) }.also { bytes ->
            require(HomeCrypto.hex(HomeCrypto.sha256(bytes)) == avatar.sha256) { "Изображение Мауса не прошло проверку" }
            require(bytes.size >= 33 && bytes.take(8).toByteArray().contentEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10)))
            val header = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN)
            require(header.getInt(8) == 13 && header.getInt(12) == 0x49484452 && header.getInt(16) == 256 && header.getInt(20) == 256)
        }
    }
    fun identify(avatar: String?): HomeAvatar? {
        if (avatar == null) return null
        return try {
            require(avatar.startsWith("data:image/png;base64,"))
            val bytes = HomeCrypto.un64(avatar.substringAfter(','), max = 512 * 1024)
            val hash = HomeCrypto.hex(HomeCrypto.sha256(bytes))
            items.firstOrNull { it.sha256 == hash }
        } catch (_: Exception) { null }
    }
    fun access(value: JSONObject): HomeAvatarAccess {
        require(value.keySet() == setOf("schemaVersion", "collection", "unlockedPresetIds", "achievements"))
        require(AccountProof.number(value.get("schemaVersion")) == 1L && value.getString("collection") == COLLECTION)
        val ids = value.getJSONArray("unlockedPresetIds")
        require(ids.length() <= items.size)
        val unlocked = (0 until ids.length()).map { ids.getString(it).also { id -> require(find(id) != null) } }
        require(unlocked.toSet().size == unlocked.size && unlocked.containsAll(commonAccess().unlockedPresetIds))
        val achievements = value.getJSONArray("achievements")
        require(achievements.length() == 1)
        val achievement = achievements.getJSONObject(0)
        require(achievement.keySet() == setOf("id", "unlocked", "progress", "target") && achievement.getString("id") == "two-devices")
        require(AccountProof.number(achievement.get("target")) == 2L && achievement.get("unlocked") is Boolean)
        val progress = AccountProof.number(achievement.get("progress")).also { require(it in 0L..2L) }.toInt()
        val earned = achievement.getBoolean("unlocked")
        require(items.filter { it.rare }.all { (it.presetId in unlocked) == earned })
        return HomeAvatarAccess(unlocked.toSet(), earned, progress)
    }
    companion object {
        const val COLLECTION = "mouse-home-avatars-v1"
        private val rareIds = setOf("mouse-m10-lev", "mouse-f08-taya")
        fun load(context: Context): HomeAvatarCatalog = context.assets.open("mouse-avatars/manifest.json").use {
            parse(JSONObject(it.readBytesBounded(64 * 1024).toString(Charsets.UTF_8)))
        }
        internal fun parse(value: JSONObject): HomeAvatarCatalog {
            require(value.getInt("schemaVersion") == 1 && value.getString("collection") == COLLECTION)
            val rows = value.getJSONArray("items"); require(rows.length() == 30)
            val items = (0 until rows.length()).map { index ->
                val row = rows.getJSONObject(index)
                val id = row.getString("presetId"); require(id.matches(Regex("mouse-[mf][0-9]{2}-[a-z]+")))
                val path = row.getString("path"); require(path == "png/" + id.removePrefix("mouse-") + ".png")
                val hash = row.getString("sha256"); require(hash.matches(Regex("[a-f0-9]{64}")))
                require(row.getInt("width") == 256 && row.getInt("height") == 256)
                val rare = id in rareIds; require(row.getString("rarity") == if (rare) "rare" else "common")
                require(if (rare) row.getString("achievementId") == "two-devices" else row.isNull("achievementId"))
                HomeAvatar(id, AccountProof.name(row.getString("name")), AccountProof.name(row.getString("nameEn")), row.getString("rarity"), path, hash)
            }
            require(items.map { it.presetId }.toSet().size == 30 && items.map { it.sha256 }.toSet().size == 30)
            require(items.filter { it.rare }.map { it.presetId }.toSet() == rareIds)
            return HomeAvatarCatalog(items)
        }
    }
}

data class HomeAvatarChoice(val completed: Boolean = false, val presetId: String? = null)

/** Per-profile presentation only. No account rights, balance or grants are saved here. */
class HomeAvatarChoiceStore(context: Context, profileKey: String) {
    private val profileKey = canonicalProfileKey(profileKey)
    private val prefs = context.getSharedPreferences("mouse-avatar-choice-v1", Context.MODE_PRIVATE)
    companion object {
        internal fun canonicalProfileKey(value: String): String {
            if (value.startsWith("account-")) {
                val decimal = value.removePrefix("account-")
                require(decimal.matches(Regex("[1-9][0-9]*")))
                val id = AccountProof.number(requireNotNull(decimal.toLongOrNull()), min = 1)
                return "account-$id".also { require(it == value) }
            }
            require(value.matches(Regex("guest-[a-f0-9-]{36}")))
            return value
        }
    }
    fun read(catalog: HomeAvatarCatalog): HomeAvatarChoice {
        val saved = prefs.getString(profileKey, null) ?: return HomeAvatarChoice()
        require(saved.toByteArray().size <= 2048)
        val value = JSONObject(saved)
        require(value.keySet() == setOf("v", "completed", "presetId") && value.getInt("v") == 1 && value.get("completed") is Boolean)
        val id = if (value.isNull("presetId")) null else value.getString("presetId")
        require(id == null || profileKey.startsWith("guest-") && catalog.find(id)?.rare == false)
        return HomeAvatarChoice(value.getBoolean("completed"), id)
    }
    fun complete(catalog: HomeAvatarCatalog, presetId: String? = read(catalog).presetId): HomeAvatarChoice {
        require(presetId == null || profileKey.startsWith("guest-") && catalog.find(presetId)?.rare == false)
        val next = HomeAvatarChoice(true, presetId)
        val value = JSONObject().put("v", 1).put("completed", true).put("presetId", presetId ?: JSONObject.NULL)
        check(prefs.edit().putString(profileKey, value.toString()).commit()) { "Не удалось сохранить выбор Мауса" }
        return next
    }
    fun observe(changed: () -> Unit): () -> Unit {
        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, key -> if (key == profileKey) changed() }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        return { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
}
