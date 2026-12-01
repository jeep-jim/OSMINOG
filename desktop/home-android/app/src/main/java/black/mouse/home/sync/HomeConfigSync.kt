package black.mouse.home.sync

import android.content.Context
import black.mouse.home.identity.AccountException
import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.identity.HomeCrypto
import black.mouse.home.identity.SecureLocalStore
import black.mouse.home.identity.keySet
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SyncState(val phase: String = "idle", val lastSyncedAt: Long? = null, val pendingRemote: Boolean = false, val error: String = "")
data class SyncResult(val merged: JSONObject, val revision: Long, val pendingRemote: Boolean, val applied: Boolean)

/** Same authenticated /sync protocol, revision guard, and secret exclusion as desktop. */
class HomeConfigSync(context: Context, private val account: HomeAccountRepository, private val profileKey: String) {
    private val store = SecureLocalStore(context, "configuration-sync-v1:$profileKey")
    private val mutex = Mutex()
    private val mutable = MutableStateFlow(SyncState())
    val state: StateFlow<SyncState> = mutable
    @Volatile private var generation = 0L
    @Volatile private var disabled = false
    fun pause() { generation++; disabled = true; mutable.value = mutable.value.copy(phase = "idle") }
    fun resume() { disabled = false }
    suspend fun sync(local: JSONObject, apply: Boolean = false): SyncResult = synchronize(local, apply)
    suspend fun synchronize(local: JSONObject, apply: Boolean = false): SyncResult = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(!disabled); val ticket = generation; val id = account.state.value.accountId ?: error("Войдите в Mouse ID")
            check(profileKey == "account-$id") { "Синхронизация другого профиля запрещена" }
            fun guard() { check(!disabled && generation == ticket && account.state.value.accountId == id && account.certificate() != null) { "Синхронизация отменена после смены профиля" } }
            val localState = HomeSyncSchema.validate(local)
            mutable.value = mutable.value.copy(phase = "syncing", error = "")
            try {
                val cache = store.readJson("state.json", 8 * 1024 * 1024)
                if (cache != null) {
                    require(cache.keySet() == setOf("v", "accountId", "revision", "local", "cloud", "lastSyncedAt") && AccountProof.number(cache.get("v")) == 1L && AccountProof.number(cache.get("accountId"), 1) == id)
                    AccountProof.number(cache.get("revision")); AccountProof.number(cache.get("lastSyncedAt")); HomeSyncSchema.validate(cache.getJSONObject("cloud"))
                }
                val base = cache?.getJSONObject("local")?.let(HomeSyncSchema::validate)
                val response = account.request("GET", "/sync"); guard()
                require(response.keySet() == setOf("revision", "state", "updatedAt"))
                val revision = AccountProof.number(response.get("revision"))
                val cloud = if (response.isNull("state")) null else HomeSyncSchema.validate(response.getJSONObject("state"))
                // An unseen account imports its existing cloud state. Guest data is never
                // copied into someone else's signed-in account by a first login.
                val merged = if (cloud == null) localState else if (base == null) cloud else HomeSyncMerge.merge(base, localState, cloud)
                var nextRevision = revision; var finalCloud = cloud
                if (cloud == null || !HomeSyncMerge.equal(merged, cloud)) {
                    val written = account.request("PUT", "/sync", JSONObject().put("revision", revision).put("state", merged)); guard()
                    require(written.keySet() == setOf("revision", "state", "updatedAt"))
                    nextRevision = AccountProof.number(written.get("revision"))
                    require(nextRevision >= revision)
                    finalCloud = if (written.has("state") && !written.isNull("state")) HomeSyncSchema.validate(written.getJSONObject("state")) else merged
                }
                val next = requireNotNull(finalCloud); guard()
                val pending = !HomeSyncMerge.equal(next, localState)
                val now = System.currentTimeMillis()
                store.writeJson("state.json", JSONObject().put("v", 1).put("accountId", id).put("revision", nextRevision)
                    .put("local", if (apply) next else localState).put("cloud", next).put("lastSyncedAt", now))
                mutable.value = SyncState(if (pending && !apply) "pending" else "synced", now, pending && !apply)
                SyncResult(JSONObject(next.toString()), nextRevision, pending && !apply, apply)
            } catch (error: Exception) {
                mutable.value = mutable.value.copy(phase = if (error is AccountException && error.status == 409) "retry" else "error",
                    error = if (error is AccountException && error.status == 409) "Настройки изменились на другом устройстве. Повторите синхронизацию."
                    else "Синхронизация не завершена. Локальные данные сохранены.")
                throw error
            }
        }
    }
}

/** Three-way merge: unchanged local fields cannot overwrite another device. */
object HomeSyncMerge {
    private val missing = Any()
    fun equal(a: Any?, b: Any?): Boolean {
        if (a === b) return true
        if (a is JSONObject && b is JSONObject) return a.keySet() == b.keySet() && a.keySet().all { equal(a.get(it), b.get(it)) }
        if (a is JSONArray && b is JSONArray) return a.length() == b.length() && (0 until a.length()).all { equal(a.get(it), b.get(it)) }
        if (a is Number && b is Number) return a.toDouble() == b.toDouble()
        return a == b
    }
    private fun clone(v: Any?): Any? = when (v) { is JSONObject -> JSONObject(v.toString()); is JSONArray -> JSONArray(v.toString()); else -> v }
    private fun value(base: Any?, local: Any?, remote: Any?): Any? {
        if (equal(local, base)) return clone(remote)
        if (equal(remote, base) || equal(local, remote)) return clone(local)
        if (base is JSONObject && local is JSONObject && remote is JSONObject) {
            val out = JSONObject()
            (base.keySet() + local.keySet() + remote.keySet()).forEach { k ->
                val merged = value(if (base.has(k)) base.get(k) else missing, if (local.has(k)) local.get(k) else missing, if (remote.has(k)) remote.get(k) else missing)
                if (merged !== missing) out.put(k, merged)
            }
            return out
        }
        return clone(if (local === missing) remote else local)
    }
    private fun rows(a: JSONArray): List<JSONObject> = (0 until a.length()).map { a.getJSONObject(it) }
    private fun mergeRows(base: JSONArray, local: JSONArray, remote: JSONArray, duplicate: Boolean = false): JSONArray {
        if (equal(local, base)) return JSONArray(remote.toString())
        if (equal(remote, base) || equal(local, remote)) return JSONArray(local.toString())
        val bm = rows(base).associateBy { it.getString("id") }; val lm = rows(local).associateBy { it.getString("id") }; val rm = rows(remote).associateBy { it.getString("id") }
        val out = mutableListOf<JSONObject>()
        (rm.keys + lm.keys).forEach { k ->
            val b: Any? = bm[k] ?: missing; val l: Any? = lm[k] ?: missing; val r: Any? = rm[k] ?: missing
            if (l === missing && equal(r, b) || r === missing && equal(l, b)) return@forEach
            if (duplicate && b is JSONObject && l is JSONObject && r is JSONObject && !equal(l, b) && !equal(r, b) && !equal(l, r)) {
                out.add(JSONObject(l.toString())); out.add(JSONObject(r.toString()).put("id", UUID.randomUUID().toString()).put("title", (r.optString("title") + " · с другого устройства").take(500)))
            } else { val next = value(b, l, r); if (next is JSONObject) out.add(next) }
        }
        if (duplicate) out.sortWith(compareByDescending<JSONObject> { it.getLong("at") }.thenBy { it.getString("id") })
        return JSONArray(out)
    }
    fun merge(baseInput: JSONObject, localInput: JSONObject, remoteInput: JSONObject): JSONObject {
        val base = HomeSyncSchema.validate(baseInput); val local = HomeSyncSchema.validate(localInput); val remote = HomeSyncSchema.validate(remoteInput)
        val out = value(base, local, remote) as JSONObject
        out.put("bookmarks", mergeRows(base.getJSONArray("bookmarks"), local.getJSONArray("bookmarks"), remote.getJSONArray("bookmarks"), true))
        out.put("tabs", mergeRows(base.getJSONArray("tabs"), local.getJSONArray("tabs"), remote.getJSONArray("tabs")))
        val b = base.getJSONObject("desktops"); val l = local.getJSONObject("desktops"); val r = remote.getJSONObject("desktops"); val desks = out.getJSONObject("desktops")
        desks.put("items", mergeRows(b.getJSONArray("items"), l.getJSONArray("items"), r.getJSONArray("items")))
        val items = rows(desks.getJSONArray("items")); val ids = rows(out.getJSONArray("tabs")).map { it.getString("id") }.toSet(); val deskIds = items.map { it.getString("id") }.toSet()
        require(items.isNotEmpty())
        if (desks.getString("active") !in deskIds) desks.put("active", items.first().getString("id"))
        val members = desks.getJSONObject("members")
        members.keySet().forEach { if (it !in ids || members.getString(it) !in deskIds) members.remove(it) }
        ids.forEach { if (!members.has(it)) members.put(it, desks.getString("active")) }
        val alternatives = linkedMapOf<String, JSONObject>()
        listOf(remote, local).forEach { source -> source.optJSONArray("layoutAlternatives")?.let { rows(it).forEach { a -> alternatives[a.getString("id")] = JSONObject(a.toString()) } } }
        items.forEach { d ->
            val id = d.getString("id")
            val bl = rows(b.getJSONArray("items")).firstOrNull { it.getString("id") == id }?.getJSONObject("layout")
            val ll = rows(l.getJSONArray("items")).firstOrNull { it.getString("id") == id }?.getJSONObject("layout")
            val rl = rows(r.getJSONArray("items")).firstOrNull { it.getString("id") == id }?.getJSONObject("layout")
            if (bl != null && ll != null && rl != null && !equal(ll, bl) && !equal(rl, bl) && !equal(ll, rl)) {
                val altId = "sync-" + HomeCrypto.hash(id + rl.toString()).take(32)
                alternatives[altId] = JSONObject().put("id", altId).put("desktopId", id).put("layout", rl)
            }
            val chosen = if (equal(ll, bl)) rl ?: ll else ll ?: rl
            d.put("layout", JSONObject(requireNotNull(chosen).toString()))
            val own = ids.filter { members.getString(it) == id }.toSet(); val layout = d.getJSONObject("layout")
            HomeWorkspaceAdapter.pruneLayout(layout, own)
            val order = layout.getJSONArray("tabOrder"); val ordered = (0 until order.length()).map { order.getString(it) }.toMutableList()
            rows(out.getJSONArray("tabs")).filter { it.getString("id") in own && it.getString("lane") == "main" }.forEach { if (it.getString("id") !in ordered) ordered.add(it.getString("id")) }
            layout.put("tabOrder", JSONArray(ordered))
        }
        if (alternatives.isNotEmpty()) out.put("layoutAlternatives", JSONArray(alternatives.values.filter { it.getString("desktopId") in deskIds }.takeLast(30)))
        return HomeSyncSchema.validate(out)
    }
}
