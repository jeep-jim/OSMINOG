package black.mouse.home.tv

import android.content.Context
import black.mouse.home.identity.SecureLocalStore
import black.mouse.tvlink.TvEndpoint
import org.json.JSONArray
import org.json.JSONObject

/** TV grants belong to this browser profile and use Android Keystore at rest. */
internal class TvPairStore(context: Context, profile: String) {
    private val secure = SecureLocalStore(context, "mouse-tv-pairs-v1:$profile")
    data class Pair(val deviceId: String, val name: String, val endpoint: TvEndpoint)

    @Synchronized fun read(): List<Pair> {
        val value = secure.readJson("pairs.json", 32768) ?: return emptyList()
        require(value.getInt("v") == 1)
        val pairs = value.getJSONArray("pairs")
        require(pairs.length() <= 8)
        return (0 until pairs.length()).map { i ->
            val item = pairs.getJSONObject(i)
            val id = item.getString("deviceId")
            val name = item.getString("name")
            require(id.length in 1..128 && name.length in 1..128)
            Pair(id, name, TvEndpoint.parseQr(item.getString("endpoint")))
        }
    }

    @Synchronized fun save(pair: Pair) {
        val current = read().filter { it.deviceId != pair.deviceId }
        write((listOf(pair) + current).take(8))
    }

    @Synchronized fun forget(id: String) = write(read().filter { it.deviceId != id })

    private fun write(pairs: List<Pair>) {
        val array = JSONArray()
        pairs.forEach { array.put(JSONObject().put("deviceId", it.deviceId).put("name", it.name).put("endpoint", it.endpoint.toQr())) }
        secure.writeJson("pairs.json", JSONObject().put("v", 1).put("pairs", array))
    }
}
