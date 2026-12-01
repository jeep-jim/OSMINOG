package black.mouse.home.port;


import android.app.Notification;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Map;

/** Only actual Android callbacks; no notification/call synthesis or persistence. */
public final class PortNotifications extends NotificationListenerService {
    static volatile PortNotifications instance;
    static volatile boolean connected=false;
    @Override public void onListenerConnected(){instance=this;connected=true;PortService s=PortService.current;if(s!=null){s.main.post(s::refreshCapabilities);initial();}}
    @Override public void onListenerDisconnected(){connected=false;instance=null;PortService s=PortService.current;if(s!=null)s.main.post(s::refreshCapabilities);}
    @Override public void onNotificationPosted(StatusBarNotification notification){emit(notification,false);}
    @Override public void onNotificationRemoved(StatusBarNotification notification){PortService service=PortService.current;if(service==null||notification==null)return;
        try{service.notification(Wire.obj("type","notification","event","removed","key",SecurePeer.hex(SecurePeer.sha(Wire.bytes(notification.getKey()))),"at",System.currentTimeMillis()));}catch(Exception ignored){}
    }
    static void initial(){PortNotifications listener=instance;PortService service=PortService.current;
        if(listener==null||service==null||!service.ready()||!service.requestedNotifications||!service.notificationConsent||!service.notificationsGranted())return;
        try{StatusBarNotification[] active=listener.getActiveNotifications();if(active!=null)for(int i=Math.max(0,active.length-100);i<active.length;i++)listener.emit(active[i],true);}catch(SecurityException ignored){}
    }
    private void emit(StatusBarNotification sbn,boolean initial){PortService service=PortService.current;if(service==null||sbn==null||!service.ready()||!service.requestedNotifications||!service.notificationConsent||!service.notificationsGranted())return;
        try{Notification n=sbn.getNotification();Bundle e=n.extras;String app=sbn.getPackageName();
            try{ApplicationInfo info=getPackageManager().getApplicationInfo(sbn.getPackageName(),0);app=String.valueOf(getPackageManager().getApplicationLabel(info));}catch(Exception ignored){}
            Map<String,Object> value=Wire.obj("type","notification","event","posted","key",SecurePeer.hex(SecurePeer.sha(Wire.bytes(sbn.getKey()))),"package",bounded(sbn.getPackageName(),200),"app",bounded(app,80),"title",bounded(e==null?null:e.getCharSequence(Notification.EXTRA_TITLE),160),"text",bounded(e==null?null:e.getCharSequence(Notification.EXTRA_TEXT),500),"category",bounded(n.category,32),"ongoing",sbn.isOngoing(),"at",sbn.getPostTime());
            if(initial)value.put("initial",true);service.notification(value);
        }catch(Exception ignored){/* A malformed platform notification is not forwarded. */}}
    static String bounded(CharSequence value,int maximum){if(value==null)return "";String text=value.toString();int end=Math.min(text.length(),maximum);if(end>0&&Character.isHighSurrogate(text.charAt(end-1)))end--;return text.substring(0,end);}
}
