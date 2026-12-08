package black.mouse.home.model

import black.mouse.home.sync.HomeSyncSchema
import org.json.JSONObject
import java.io.File

/** Plain-JVM regression against the actual frozen schema-1 validator, not a mirrored allowlist. */
fun main(args: Array<String>) {
    require(args.size == 1) { "Pass the unchanged desktop-sync-fixture.json path" }
    val workspace = JSONObject(File(args[0]).readText())
    HomeSyncSchema.validate(workspace)
    fun wire(engine: String) = JSONObject(workspace.toString()).apply {
        getJSONObject("search").put("engine", engine)
    }
    fun accepted(selection: SearchEngineSelection) {
        check(HomeSyncSchema.validate(wire(selection.syncEngine)).getJSONObject("search").getString("engine") == selection.syncEngine)
    }
    val legacy = listOf("google", "yandex", "bing", "duckduckgo")
    val localOnly = SearchEngines.ids - legacy.toSet()
    check(localOnly.size == 8)
    var combinations = 0
    for (old in legacy) {
        val existing = SearchEngineSelection.restore(old)
        check(existing.engine == old && existing.syncEngine == old)
        accepted(existing)
        for (remote in legacy) {
            val synced = existing.applySchema1(remote)
            check(synced.engine == remote && synced.syncEngine == remote)
        }
        for (new in localOnly) {
            val selected = existing.choose(new)
            check(selected.engine == new && selected.syncEngine == old)
            check(SearchEngineSelection.restore(selected.engine, selected.syncEngine) == selected)
            accepted(selected)
            check(runCatching { HomeSyncSchema.validate(wire(new)) }.isFailure) {
                "The frozen validator unexpectedly accepts local-only engine $new"
            }
            for (remote in legacy) {
                val applied = selected.applySchema1(remote)
                check(applied.engine == new && applied.syncEngine == remote)
                check(SearchEngineSelection.restore(applied.engine, applied.syncEngine) == applied)
                accepted(applied)
                val switchedBack = applied.choose(old)
                check(switchedBack.engine == old && switchedBack.syncEngine == old)
                check(applied.choose("brave").syncEngine == remote)
                combinations++
            }
        }
    }
    // Old profiles have no shadow. New-only profiles must still export a valid v1 value.
    check(SearchEngineSelection.restore("baidu").syncEngine == "google")
    check(SearchEngineSelection.restore("naver", "yahoo-jp").syncEngine == "google")
    check(SearchEngineSelection.restore("bing", "google").syncEngine == "bing")
    check(SearchEngineSelection.restore(null).engine == "google")
    val local = SearchEngineSelection.restore("yahoo-jp", "yandex")
    check(runCatching { local.applySchema1("baidu") }.isFailure)
    check(local.engine == "yahoo-jp" && local.syncEngine == "yandex")
    // The local shadow never becomes a new schema-1 field.
    val shadowOnWire = wire("google").apply { getJSONObject("search").put("syncEngine", "yandex") }
    check(runCatching { HomeSyncSchema.validate(shadowOnWire) }.isFailure)
    println("SearchSyncCompatibilityTest PASS: $combinations local/legacy/remote combinations; actual frozen schema rejects all 8 new IDs and extra shadow field")
}
