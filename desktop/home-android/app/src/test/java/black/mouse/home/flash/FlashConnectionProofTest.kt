package black.mouse.home.flash

import black.mouse.home.identity.keySet
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FlashConnectionProofTest {
    private fun vector() = JSONObject().put("v", 1).put("requestId", "A".repeat(43)).put("purpose", "files").put("intent", "receive")
        .put("fromCertificate", JSONObject().put("signature", "fixture-signature").put("claims", JSONObject().put("deviceId", "b".repeat(32))
            .put("accountId", 42).put("v", 2).put("name", "Mouse / Дом <test>").put("expiresAt", 1900000300000L)))
        .put("toAccountId", 7).put("toDeviceId", "c".repeat(32)).put("issuedAt", 1900000000000L).put("expiresAt", 1900000300000L).put("invite", JSONObject.NULL)
    @Test fun desktopCanonicalVectorAndSignatureDomainAreExact() {
        val request = vector()
        assertEquals("961be2a8fc358c0689bcf9f9a196cb6c48ac25a77a34898f9a3c43e8f259331a", FlashConnectionProof.transcript(request))
        val reordered = JSONObject(); request.keySet().sortedDescending().forEach { reordered.put(it, request.get(it)) }
        assertEquals(FlashConnectionProof.transcript(request), FlashConnectionProof.transcript(reordered))
        request.put("signature", "fixture-signature")
        assertEquals("files", FlashConnectionProof.validate(request, now = 1900000000000L).getString("purpose"))
        val response = vector().put("requestHash", FlashConnectionProof.transcript(request)).put("signature", "fixture-signature")
        assertNotEquals(FlashConnectionProof.transcript(request), FlashConnectionProof.transcript(response, true))
        assertEquals("[\"/\",\"Дом\",\"\\ud800\",2]", FlashConnectionProof.canonical(JSONArray().put("/").put("Дом").put("\ud800").put(2)))
    }
    @Test fun purposeExpiryExtraFieldsAndUnsafeNumbersAreRefused() {
        fun refused(change: (JSONObject) -> Unit) {
            val value = vector().put("signature", "fixture-signature"); change(value)
            assertThrows(IllegalArgumentException::class.java) { FlashConnectionProof.validate(value, now = 1900000000000L) }
        }
        refused { it.put("purpose", "screen") }
        refused { it.put("toAccountId", "7") }
        refused { it.put("expiresAt", 1900000000000L) }
        refused { it.put("expiresAt", 1900000300001L) }
        refused { it.put("issuedAt", 1900000060001L).put("expiresAt", 1900000300000L) }
        refused { it.put("path", "/not-a-connection-field") }
        refused { it.put("invite", "unexpected") }
        assertThrows(IllegalArgumentException::class.java) { FlashConnectionProof.canonical(9007199254740992L) }
    }
}
