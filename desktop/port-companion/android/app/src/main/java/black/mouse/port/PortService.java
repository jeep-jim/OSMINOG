package black.mouse.port;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.telephony.PhoneStateListener;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyManager;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** One explicit, memory-only phone session. The listener is loopback-only. */
public final class PortService extends Service {
    public interface Observer { void changed(); }
    public final class LocalBinder extends Binder { public PortService service(){return PortService.this;} }
    public static volatile PortService current;
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService network=Executors.newSingleThreadExecutor();
    private final IBinder binder=new LocalBinder();
    volatile boolean destroyed=false;
    volatile Session active;
    volatile ServerSocket server;
    Observer observer;
    PeerWebView web;
    String phase="waiting",status="Откройте Порт в Mouse и выберите этот Android.",sas="";
    boolean notificationConsent=false,callConsent=false,clipboardConsent=false,automaticLinks=false;
    boolean requestedNotifications=false,requestedCalls=false;
    TelephonyManager telephony;
    PhoneStateListener oldCalls;
    Object modernCalls;
    final Runnable permissionMonitor=new Runnable(){public void run(){if(destroyed)return;refreshCapabilities();main.postDelayed(this,2000);}};

    @Override public void onCreate(){super.onCreate();current=this;PortFiles.cleanAbandoned(this);
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("port-connection","Соединение Port",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,PortService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
        Notification note=new Notification.Builder(this,"port-connection").setSmallIcon(android.R.drawable.stat_sys_upload_done)
                .setContentTitle("Port · Mouse").setContentText("Локальное соединение с выбранным Mac").setOngoing(true)
                .setContentIntent(open).addAction(new Notification.Action.Builder(null,"Отключить",stop).build()).build();
        if(Build.VERSION.SDK_INT>=29)startForeground(647,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);else startForeground(647,note);
        try{web=new PeerWebView(this);}catch(Exception e){status="Системный Android WebView недоступен. Обновите его и откройте Port снова.";phase="error";}
        network.execute(this::listen);main.post(permissionMonitor);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){if(intent!=null&&"stop".equals(intent.getAction())){disconnect("Отключено на телефоне");stopSelf();}return START_NOT_STICKY;}
    @Override public IBinder onBind(Intent intent){return binder;}
    public void observe(Observer value){observer=value;if(value!=null)value.changed();}
    void changed(){main.post(()->{if(!destroyed&&observer!=null)observer.changed();});}
    private void listen(){try(ServerSocket socket=new ServerSocket()){
        server=socket;socket.setReuseAddress(false);socket.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"),37547),1);
        while(!destroyed){Socket client=socket.accept();client.setTcpNoDelay(true);client.setSoTimeout(120000);
            if(active!=null||web==null){client.close();continue;}
            Session session=new Session(client);active=session;session.begin();
            // This thread reads the current owned connection; extra peers are not
            // serviced and cannot replace an approved peer.
            session.run();
        }
    }catch(Exception e){if(!destroyed)main.post(()->{phase="error";status="Не удалось открыть локальный Port. Закройте другое соединение и повторите.";changed();});}finally{server=null;}}
    public void approve(){Session session=active;if(session!=null)session.approve();}
    public void reject(){disconnect("Коды не совпали. Соединение отклонено.");}
    public void disconnect(String why){Session s=active;if(s!=null)s.close(why);else reset(why);}
    private void reset(String why){main.post(()->{if(active!=null)return;notificationConsent=callConsent=clipboardConsent=automaticLinks=false;
        requestedNotifications=requestedCalls=false;unregisterCalls();if(web!=null)web.reset();sas="";phase="waiting";status=why;changed();});}
    boolean ready(){Session s=active;return s!=null&&s.ready&&!s.closed.get();}
    String peerId(){Session s=active;return s!=null?s.crypto.peerDeviceId():"";}
    public boolean notificationsGranted(){return PortNotifications.connected&&(Build.VERSION.SDK_INT<27||getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(this,PortNotifications.class)));}
    public boolean callsGranted(){return checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED&&getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY);}
    public void notificationConsent(boolean enable){notificationConsent=enable;refreshCapabilities();if(ready())send(capabilities("capabilities",lastNotifications,lastCalls));if(enable&&notificationsGranted())PortNotifications.initial();changed();}
    public void callConsent(boolean enable){callConsent=enable;refreshCapabilities();if(ready())send(capabilities("capabilities",lastNotifications,lastCalls));changed();}
    public void clipboardConsent(boolean enable){clipboardConsent=enable;if(web!=null)web.settings();changed();}
    public void automaticLinks(boolean enable){automaticLinks=enable;if(web!=null)web.settings();changed();}
    private boolean lastNotifications=false,lastCalls=false;
    public void refreshCapabilities(){
        boolean n=ready()&&requestedNotifications&&notificationConsent&&notificationsGranted(),c=ready()&&requestedCalls&&callConsent&&callsGranted();
        if(c&&oldCalls==null&&modernCalls==null)registerCalls();if(!c)unregisterCalls();
        c=c&&(oldCalls!=null||modernCalls!=null);
        if(n!=lastNotifications||c!=lastCalls){lastNotifications=n;lastCalls=c;if(ready())send(capabilities("capabilities",n,c));changed();}
    }
    Map<String,Object> capabilities(String type,boolean notifications,boolean calls){return Wire.obj("type",type,"capabilities",Wire.obj("notifications",notifications,"calls",calls,"dataChannel",true),"consents",Wire.obj("notifications",notificationConsent,"calls",callConsent),"version",1);}
    void send(Map<String,Object> value){Session s=active;if(s!=null&&s.ready)s.send(value);}
    public void notification(Map<String,Object> value){if(ready()&&requestedNotifications&&notificationConsent&&notificationsGranted())send(value);}
    private void callState(int state){if(!ready()||!requestedCalls||!callConsent||!callsGranted())return;String label=state==TelephonyManager.CALL_STATE_RINGING?"ringing":state==TelephonyManager.CALL_STATE_OFFHOOK?"offhook":"idle";
        send(Wire.obj("type","call","state",label,"subscription","default","at",System.currentTimeMillis()));}
    @SuppressWarnings("deprecation") private void registerCalls(){try{telephony=getSystemService(TelephonyManager.class);if(telephony==null)return;
        if(Build.VERSION.SDK_INT>=31){CallListener listener=new CallListener();telephony.registerTelephonyCallback(getMainExecutor(),listener);modernCalls=listener;}
        else{oldCalls=new PhoneStateListener(){@Override public void onCallStateChanged(int state,String ignoredNumber){callState(state);}};telephony.listen(oldCalls,PhoneStateListener.LISTEN_CALL_STATE);}
    }catch(SecurityException|UnsupportedOperationException e){oldCalls=null;modernCalls=null;}}
    @SuppressWarnings("deprecation") private void unregisterCalls(){if(telephony!=null){try{if(Build.VERSION.SDK_INT>=31&&modernCalls!=null)telephony.unregisterTelephonyCallback((TelephonyCallback)modernCalls);if(oldCalls!=null)telephony.listen(oldCalls,PhoneStateListener.LISTEN_NONE);}catch(Exception ignored){}}oldCalls=null;modernCalls=null;}
    private final class CallListener extends TelephonyCallback implements TelephonyCallback.CallStateListener {public void onCallStateChanged(int state){callState(state);}}
    void webReady(){Session s=active;if(s!=null)s.maybeReady();}
    void webSignal(Map<String,Object> value){Session s=active;if(s!=null&&s.ready)s.send(value);}
    @Override public void onDestroy(){destroyed=true;current=null;main.removeCallbacks(permissionMonitor);Session s=active;if(s!=null)s.close("Port закрыт");try{if(server!=null)server.close();}catch(IOException ignored){}network.shutdownNow();unregisterCalls();if(web!=null)web.destroy();observer=null;super.onDestroy();}

    final class Session {
        final Socket socket;final SecurePeer crypto;final BufferedOutputStream output;final AtomicBoolean closed=new AtomicBoolean();
        final ThreadPoolExecutor outbound=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(64));
        final long deadline=SystemClock.elapsedRealtime()+120000;
        volatile boolean localApproved=false,remoteApproved=false,ready=false;
        final Runnable expiry=()->{if(!ready)close("Время подтверждения истекло. Подключитесь снова.");};
        Session(Socket socket)throws Exception{this.socket=socket;crypto=new SecurePeer(true);output=new BufferedOutputStream(socket.getOutputStream());main.postDelayed(expiry,120000);}
        void begin(){main.post(()->{if(active!=this||closed.get())return;notificationConsent=callConsent=clipboardConsent=automaticLinks=false;requestedNotifications=requestedCalls=false;lastNotifications=lastCalls=false;unregisterCalls();if(web!=null)web.reset();});}
        void run(){try{BufferedInputStream input=new BufferedInputStream(socket.getInputStream());String first=Wire.line(input,Wire.MAX_HELLO);Wire.need(first!=null,"Missing hello");crypto.acceptHello(Wire.parse(first,Wire.MAX_HELLO));raw(crypto.hello());
            main.post(()->{if(active!=this||closed.get())return;sas=crypto.sas();phase="approval";status="Сравните шесть цифр с Mouse на вашем Mac.";changed();});
            String line;while(!closed.get()&&(line=Wire.line(input,Wire.MAX_LINE))!=null){Map<String,Object> payload=crypto.open(Wire.parse(line,Wire.MAX_LINE));receive(payload);}
        }catch(Exception e){/* Protocol details and payloads are deliberately not logged. */}finally{close("Соединение с Mouse закрыто.");}}
        synchronized void raw(Map<String,Object> value)throws Exception{Wire.need(!closed.get(),"Closed socket");byte[] bytes=Wire.bytes(Wire.json(value));Wire.need(bytes.length<=Wire.MAX_LINE,"Oversized outbound message");output.write(bytes);output.write(10);output.flush();}
        void send(Map<String,Object> value){if(closed.get())return;try{outbound.execute(()->{if(closed.get())return;try{raw(crypto.seal(value));}catch(Exception e){close("Защищённое соединение прервано.");}});}catch(java.util.concurrent.RejectedExecutionException e){close("Очередь защищённого соединения превышена.");}}
        void approve(){if(closed.get()||active!=this||SystemClock.elapsedRealtime()>deadline||localApproved)return;localApproved=true;send(Wire.obj("type","approve"));maybeReady();changed();}
        synchronized void maybeReady(){if(closed.get()||ready||!localApproved||!remoteApproved||web==null||!web.loaded)return;
            if(SystemClock.elapsedRealtime()>deadline){close("Время подтверждения истекло.");return;}ready=true;main.removeCallbacks(expiry);try{socket.setSoTimeout(0);}catch(IOException e){close("Соединение закрыто.");return;}
            main.post(()->{if(active!=this||closed.get())return;phase="connected";status="Коды подтверждены. Разрешения ниже выключены, пока вы их не включите.";web.start(crypto.peerDeviceId());send(capabilities("ready",false,false));refreshCapabilities();changed();});}
        void receive(Map<String,Object> value){String type=Wire.string(value.get("type"),32);
            if(!remoteApproved){Wire.keys(value,"type");Wire.need(type.equals("approve")||type.equals("reject"),"Approval must be first");Wire.need(SystemClock.elapsedRealtime()<=deadline,"Handshake expired");if(type.equals("reject")){close("Mouse отклонил соединение.");return;}remoteApproved=true;maybeReady();return;}
            Wire.need(ready,"Both visible approvals are required");
            if(type.equals("consent")){Wire.keys(value,"type","notifications","calls");boolean n=Wire.bool(value.get("notifications")),c=Wire.bool(value.get("calls"));main.post(()->{if(active!=this||closed.get())return;boolean initial=n&&!requestedNotifications;requestedNotifications=n;requestedCalls=c;refreshCapabilities();if(initial&&notificationConsent&&notificationsGranted())PortNotifications.initial();status="Выберите нужные разрешения на телефоне. Выключенные на Mac возможности не передаются.";changed();});return;}
            if(type.equals("rtc")){validateRtc(value);main.post(()->{if(active==this&&ready&&!closed.get()&&web!=null)web.signal(value);});return;}
            if(type.equals("reject")){Wire.keys(value,"type");close("Mouse отключился.");return;}
            throw new IllegalArgumentException("Unknown encrypted message");
        }
        void close(String why){if(!closed.compareAndSet(false,true))return;main.removeCallbacks(expiry);ready=false;outbound.shutdownNow();try{socket.close();}catch(IOException ignored){}crypto.close();if(active==this){active=null;reset(why);}}
    }
    static void validateRtc(Map<String,Object> value){
        Wire.need("rtc".equals(value.get("type")),"Wrong signaling type");Wire.id(value.get("session"));String kind=Wire.string(value.get("kind"),12);
        if(kind.equals("offer")||kind.equals("answer")){Wire.keys(value,"type","session","kind","sdp");Wire.string(value.get("sdp"),65536);}
        else if(kind.equals("candidate")){Wire.keys(value,"type","session","kind","candidate");Map<String,Object> c=Wire.object(value.get("candidate"));Wire.allowed(c,"candidate","sdpMid","sdpMLineIndex","usernameFragment");Wire.string(c.get("candidate"),4096);if(c.get("sdpMid")!=null)Wire.string(c.get("sdpMid"),256);if(c.get("sdpMLineIndex")!=null)Wire.need(Wire.integer(c.get("sdpMLineIndex"))<65536,"Invalid media index");if(c.get("usernameFragment")!=null)Wire.string(c.get("usernameFragment"),256);}
        else{Wire.need(kind.equals("close"),"Unknown signaling kind");Wire.keys(value,"type","session","kind");}
    }
}
