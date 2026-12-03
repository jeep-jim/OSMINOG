package black.mouse.home.port;

import org.junit.Test;
import static org.junit.Assert.*;

public final class PortSetupStateTest {
    @Test public void screenPermissionDoesNotRequireAccessibilityOrInputConsent(){
        PortSetupState neither=new PortSetupState(true,false,false,false,false,false,false);
        assertTrue(neither.canRequestScreen());assertFalse(neither.ready);
        assertEquals(PortSetupState.Control.SERVICE_REQUIRED,neither.control);
        PortSetupState serviceOnly=new PortSetupState(true,true,false,false,false,false,false);
        assertTrue(serviceOnly.canRequestScreen());assertFalse(serviceOnly.ready);
        assertEquals(PortSetupState.Control.CONSENT_REQUIRED,serviceOnly.control);
        PortSetupState viewOnly=new PortSetupState(true,false,false,true,true,false,false);
        assertTrue(viewOnly.canOpenApps());assertFalse(viewOnly.ready);
        assertEquals(PortSetupState.Screen.SHARING,viewOnly.screen);
        assertEquals(PortSetupState.Control.SERVICE_REQUIRED,viewOnly.control);
    }

    @Test public void everyInputGateMustRemainTrueForReady(){
        PortSetupState active=new PortSetupState(true,true,true,true,true,false,false);
        assertTrue(active.ready);assertEquals(PortSetupState.Control.READY,active.control);
        PortSetupState disconnected=new PortSetupState(false,true,true,true,true,false,false);
        assertFalse(disconnected.ready);assertEquals(PortSetupState.Control.DISCONNECTED,disconnected.control);
        PortSetupState serviceLost=new PortSetupState(true,false,true,true,true,false,false);
        assertFalse(serviceLost.ready);assertEquals(PortSetupState.Control.SERVICE_REQUIRED,serviceLost.control);
        PortSetupState revoked=new PortSetupState(true,true,false,true,true,false,false);
        assertFalse(revoked.ready);assertEquals(PortSetupState.Control.CONSENT_REQUIRED,revoked.control);
        PortSetupState screenLost=new PortSetupState(true,true,true,false,false,false,false);
        assertFalse(screenLost.ready);assertEquals(PortSetupState.Control.WAITING_SCREEN,screenLost.control);
        PortSetupState locked=new PortSetupState(true,true,true,true,true,true,false);
        assertFalse(locked.ready);assertEquals(PortSetupState.Control.LOCKED,locked.control);
        assertFalse(locked.canOpenApps());assertFalse(locked.canRequestScreen());
    }

    @Test public void duplicateProjectionPromptsAndUnpairedSharingAreUnavailable(){
        PortSetupState unpaired=new PortSetupState(false,false,false,false,false,false,false);
        assertFalse(unpaired.canRequestScreen());assertEquals(PortSetupState.Screen.DISCONNECTED,unpaired.screen);
        PortSetupState requesting=new PortSetupState(true,false,false,false,false,false,true);
        assertFalse(requesting.canRequestScreen());assertEquals(PortSetupState.Screen.REQUESTING,requesting.screen);
        PortSetupState preparing=new PortSetupState(true,false,false,true,false,false,false);
        assertFalse(preparing.canRequestScreen());assertEquals(PortSetupState.Screen.PREPARING,preparing.screen);
        PortSetupState shared=new PortSetupState(true,true,true,true,true,false,false);
        assertFalse(shared.canRequestScreen());assertTrue(shared.canOpenApps());
        PortSetupState cancelled=new PortSetupState(true,false,false,false,false,false,false);
        assertTrue(cancelled.canRequestScreen());assertFalse(cancelled.ready);
    }
}
