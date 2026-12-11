package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class VideoPresentationTest {
    private val commands = mutableListOf<Pair<Any, Boolean>>()
    private val presentation = VideoPresentation<Any> { session, hidden -> commands.add(session to hidden) }
    private val movie = Any()
    private val other = Any()

    @Test fun overviewAndWindowSwitchHideOnlyThePreviousVideoWindow() {
        presentation.foreground(true)
        presentation.show(movie)
        presentation.show(movie)
        assertFalse(presentation.hidden(movie))
        assertTrue(presentation.hidden(other))
        presentation.show(null)
        assertTrue(presentation.hidden(movie))
        presentation.show(null)
        presentation.show(movie)
        presentation.show(other)
        assertTrue(presentation.hidden(movie))
        assertFalse(presentation.hidden(other))
        assertEquals(listOf(movie to false, movie to true, movie to false, movie to true, other to false), commands)
    }

    @Test fun screenLockAndActivityStopCannotExposeAnotherTabOrReplayTheOldOne() {
        presentation.show(movie)
        assertTrue(presentation.hidden(movie))
        presentation.foreground(true)
        presentation.foreground(false)
        presentation.foreground(false)
        assertTrue(presentation.hidden(movie))
        presentation.show(other)
        assertTrue(presentation.hidden(other))
        presentation.foreground(true)
        assertEquals(listOf(movie to false, movie to true, other to false), commands)
    }

    @Test fun returningToHomeOrClosingTheSourceNeverResurrectsIt() {
        presentation.foreground(true)
        presentation.show(movie)
        presentation.show(null)
        presentation.foreground(false)
        presentation.foreground(true)
        assertEquals(listOf(movie to false, movie to true), commands)
        presentation.show(other)
        presentation.forget(other)
        presentation.foreground(false)
        presentation.foreground(true)
        assertTrue(presentation.hidden(other))
        assertEquals(3, commands.size)
    }

    @Test fun playbackRetentionDoesNotCountAsWindowPresentation() {
        val policy = MediaVisibilityPolicy()
        presentation.foreground(true)
        presentation.show(movie)
        policy.requestVisibility(true)
        policy.mediaState(true)
        presentation.show(null)
        assertTrue("Music can still use Gecko", policy.requestVisibility(false))
        assertTrue("A late video connection is already hidden", presentation.hidden(movie))
    }
}
