package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class ImeSurfaceRecoveryGateTest {
    private val width = 1080
    private val height = 2400

    private fun reduced(gate: ImeSurfaceRecoveryGate, actualHeight: Int = 1499, bottom: Int = 0) =
        gate.observe(width, actualHeight, width, height, bottom)

    private fun restored(gate: ImeSurfaceRecoveryGate, visible: Boolean = false, bottom: Int = 0,
                         eligible: Boolean = true) =
        gate.takeRestored(visible, bottom, width, height, width, height, eligible)

    private fun commit(gate: ImeSurfaceRecoveryGate, plan: ImeSurfaceRecoveryPlan,
                       visible: Boolean = false, bottom: Int = 0, eligible: Boolean = true) =
        gate.commitRestored(plan, visible, bottom, width, height, width, height, eligible)

    @Test fun stableFullViewportNeverRequestsEvenAcrossImeVisibilityChanges() {
        val gate = ImeSurfaceRecoveryGate()
        repeat(20) {
            gate.observe(width, height, width, height, 901)
            assertNull(restored(gate, visible = true, bottom = 901))
            assertNull(restored(gate))
        }
        assertFalse(gate.isArmed)
    }

    @Test fun actualReducedViewportRestoresOnceWithoutHistoricalVisibleIme() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate, bottom = -1) // Root insets were unavailable on initial child layout.
        val plan = requireNotNull(restored(gate))
        assertEquals(ImeSurfaceRecoveryPlan(width, 1499, height, 0), plan)
        assertTrue(commit(gate, plan))
        assertFalse(commit(gate, plan))
        repeat(20) { assertNull(restored(gate)) }
    }

    @Test fun recoveryUsesObservedGeometryInsteadOfDerivingHeightFromImeInsets() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate, actualHeight = 1800, bottom = 600)
        reduced(gate, actualHeight = 1499, bottom = 850)
        reduced(gate, actualHeight = 1900, bottom = 900)
        val plan = requireNotNull(restored(gate))
        assertEquals(1499, plan.reducedHeight)
        assertEquals(900, plan.imeBottom)
        assertEquals(height, plan.restoredHeight)
        assertTrue(commit(gate, plan))
    }

    @Test fun fullGeometryStillRequiresHiddenImeAndZeroBottomInsets() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        assertNull(restored(gate, visible = true))
        assertNull(restored(gate, bottom = 1))
        assertNull(restored(gate, bottom = -1))
        assertTrue(gate.isArmed)
        val plan = requireNotNull(restored(gate))
        assertFalse(commit(gate, plan, visible = true))
        assertFalse(commit(gate, plan, bottom = 1))
        assertTrue(commit(gate, plan))
    }

    @Test fun hiddenOrUnfocusedViewDefersReservationUntilEligible() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        assertNull(restored(gate, eligible = false))
        assertTrue(gate.isArmed)
        assertTrue(commit(gate, requireNotNull(restored(gate))))
    }

    @Test fun losingFocusBetweenPostingAndExecutionDoesNotConsumeRestoration() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        val plan = requireNotNull(restored(gate))
        assertFalse(commit(gate, plan, eligible = false))
        assertNull(restored(gate, eligible = false))
        assertSame(plan, restored(gate))
        assertTrue(commit(gate, plan))
        assertNull(restored(gate))
    }

    @Test fun aRejectedPostCanRetryTheSameReservationWithoutDoubleRequest() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        val plan = requireNotNull(restored(gate))
        // No commit occurs when View.post rejects a runnable.
        assertSame(plan, restored(gate))
        assertTrue(commit(gate, plan))
        assertFalse(commit(gate, plan))
    }

    @Test fun aRenewedReductionInvalidatesThePreviouslyPostedPlan() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        val oldPlan = requireNotNull(restored(gate))
        assertTrue(reduced(gate))
        assertFalse(commit(gate, oldPlan))
        val newPlan = requireNotNull(restored(gate))
        assertEquals(oldPlan, newPlan)
        assertNotSame(oldPlan, newPlan)
        assertFalse(commit(gate, oldPlan))
        assertTrue(commit(gate, newPlan))
    }

    @Test fun rotationCannotReviveAnOldPlanAfterReturningToTheSameRootSize() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        val oldPlan = requireNotNull(restored(gate))
        assertTrue(gate.observe(height, width, height, width, 0))
        assertNull(restored(gate))
        assertFalse(commit(gate, oldPlan))
        reduced(gate)
        val newPlan = requireNotNull(restored(gate))
        assertEquals(oldPlan, newPlan)
        assertFalse(commit(gate, oldPlan))
        assertTrue(commit(gate, newPlan))
    }

    @Test fun sessionOrDetachResetInvalidatesSameSizedPendingCallbacks() {
        val gate = ImeSurfaceRecoveryGate()
        reduced(gate)
        val oldPlan = requireNotNull(restored(gate))
        gate.reset() // Both host lifecycle boundaries invoke this reset.
        assertFalse(gate.isArmed)
        assertFalse(commit(gate, oldPlan))
        assertNull(restored(gate))
        reduced(gate)
        assertFalse(commit(gate, oldPlan))
        assertTrue(commit(gate, requireNotNull(restored(gate))))
    }

    @Test fun invalidOrWidthMismatchedViewportCannotArmOrRetainAPendingPlan() {
        val invalid = listOf(
            intArrayOf(width - 1, 1499, width, height),
            intArrayOf(width, 0, width, height),
            intArrayOf(width, height + 1, width, height),
            intArrayOf(0, 1499, 0, height),
            intArrayOf(width, 1499, width, 0))
        invalid.forEach { geometry ->
            val gate = ImeSurfaceRecoveryGate()
            gate.observe(geometry[0], geometry[1], geometry[2], geometry[3], 0)
            assertNull(restored(gate))
            reduced(gate)
            val oldPlan = requireNotNull(restored(gate))
            assertTrue(gate.observe(geometry[0], geometry[1], geometry[2], geometry[3], 0))
            assertFalse(commit(gate, oldPlan))
            assertNull(restored(gate))
        }
    }

    @Test fun anotherActualReductionAllowsExactlyOneNewRecovery() {
        val gate = ImeSurfaceRecoveryGate()
        repeat(3) {
            reduced(gate)
            val plan = requireNotNull(restored(gate))
            assertTrue(commit(gate, plan))
            assertFalse(commit(gate, plan))
            assertNull(restored(gate))
        }
    }
}
