package black.mouse.home.identity

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class HomeAvatarCatalogTest {
    private fun fixture(): JSONObject {
        val rows = JSONArray()
        for (gender in listOf("m", "f")) for (index in 1..15) {
            val key = if (gender == "m" && index == 10) "m10-lev" else if (gender == "f" && index == 8) "f08-taya"
                else gender + index.toString().padStart(2, '0') + "-fixture"
            val rare = key in setOf("m10-lev", "f08-taya")
            rows.put(JSONObject().put("presetId", "mouse-$key").put("name", "Маус $index").put("nameEn", "Mouse $index")
                .put("rarity", if (rare) "rare" else "common").put("achievementId", if (rare) "two-devices" else JSONObject.NULL)
                .put("path", "png/$key.png").put("sha256", HomeCrypto.hash(key)).put("width", 256).put("height", 256))
        }
        return JSONObject().put("schemaVersion", 1).put("collection", HomeAvatarCatalog.COLLECTION).put("items", rows)
    }
    private fun response(catalog: HomeAvatarCatalog, earned: Boolean, progress: Number = 1): JSONObject = JSONObject()
        .put("schemaVersion", 1).put("collection", HomeAvatarCatalog.COLLECTION)
        .put("unlockedPresetIds", JSONArray(catalog.items.filter { !it.rare || earned }.map { it.presetId }))
        .put("achievements", JSONArray().put(JSONObject().put("id", "two-devices").put("unlocked", earned).put("progress", progress).put("target", 2)))
    private fun rejects(block: () -> Unit) { try { block(); fail("Untrusted avatar data must be rejected") } catch (_: IllegalArgumentException) { } }

    @Test fun profileKeysAcceptFullAccountRangeAndRejectInvalidIds() {
        assertEquals("account-1", HomeAvatarChoiceStore.canonicalProfileKey("account-1"))
        assertEquals("account-9007199254740991", HomeAvatarChoiceStore.canonicalProfileKey("account-9007199254740991"))
        for (value in listOf("account-9007199254740992", "account-9223372036854775808", "account-0", "account--1",
            "account-01", "account-+1", "account-1.0", "account-1/../2")) {
            rejects { HomeAvatarChoiceStore.canonicalProfileKey(value) }
        }
    }

    @Test fun pathsUnknownIdsAndForgedRareClassificationAreRejected() {
        val catalog = HomeAvatarCatalog.parse(fixture())
        assertEquals(28, catalog.commonAccess().unlockedPresetIds.size)
        assertNull(catalog.find("../avatar.png")); assertNull(catalog.find("1"))
        rejects { HomeAvatarCatalog.parse(fixture().apply { getJSONArray("items").getJSONObject(0).put("path", "../private.png") }) }
        rejects { HomeAvatarCatalog.parse(fixture().apply { getJSONArray("items").getJSONObject(9).put("rarity", "common") }) }
        rejects { HomeAvatarCatalog.parse(fixture().apply { getJSONArray("items").getJSONObject(0).put("width", 500) }) }
    }

    @Test fun duplicateCatalogEntriesAndHashesCannotAliasAnotherCharacter() {
        rejects { HomeAvatarCatalog.parse(fixture().apply { getJSONArray("items").put(1, getJSONArray("items").getJSONObject(0)) }) }
        rejects { HomeAvatarCatalog.parse(fixture().apply { getJSONArray("items").getJSONObject(1).put("sha256", getJSONArray("items").getJSONObject(0).getString("sha256")) }) }
    }

    @Test fun achievementReceiptCannotInventRareRightsOrUnknownCharacters() {
        val catalog = HomeAvatarCatalog.parse(fixture())
        assertEquals(28, catalog.access(response(catalog, false)).unlockedPresetIds.size)
        assertEquals(30, catalog.access(response(catalog, true, 2)).unlockedPresetIds.size)
        // A grant stays earned after a device is revoked; current device progress can be one.
        assertTrue(catalog.access(response(catalog, true, 1)).earned)
        rejects { catalog.access(response(catalog, false).apply { getJSONArray("unlockedPresetIds").put("mouse-m10-lev") }) }
        rejects { catalog.access(response(catalog, false).apply { getJSONArray("unlockedPresetIds").put("mouse-owner") }) }
        rejects { catalog.access(response(catalog, true).apply { put("unlockedPresetIds", JSONArray(catalog.commonAccess().unlockedPresetIds.toList())) }) }
    }

    @Test fun entitlementNumbersAndFieldsStayBoundedAndStrict() {
        val catalog = HomeAvatarCatalog.parse(fixture())
        rejects { catalog.access(response(catalog, false, 4294967296L)) }
        rejects { catalog.access(response(catalog, false, 1.5)) }
        rejects { catalog.access(response(catalog, false).put("balance", 100000)) }
        rejects { catalog.access(response(catalog, false).put("schemaVersion", "1")) }
        rejects { catalog.access(response(catalog, false).apply { getJSONArray("unlockedPresetIds").remove(0) }) }
    }
}
