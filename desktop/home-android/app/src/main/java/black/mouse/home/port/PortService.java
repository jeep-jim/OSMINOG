package black.mouse.home.port;

import black.mouse.home.R;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.KeyguardManager;
import android.content.ComponentName;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.telephony.PhoneStateListener;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyManager;
import androidx.annotation.RequiresApi;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.LinkedHashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** One explicit memory-only session; ADB loopback or a user-selected LAN QR. */
public final class PortService extends Service {
    @Override protected void attachBaseContext(Context base) { super.attachBaseContext(PortContext.wrap(base)); }
    private enum SessionEnd { CONNECT_FAILURE, USER_DISCONNECT, SERVICE_DESTROYED, APPROVAL_TIMEOUT, READ_EOF, READ_EXCEPTION, WRITE_EXCEPTION, QUEUE_FULL, SOCKET_SETUP, MOUSE_REJECTED, MOUSE_DISCONNECTED }
    private static void sessionDiagnostic(String stage,SessionEnd reason,Throwable error){
        // Never log exception messages, protocol values, URIs, keys or a raw
        // stack trace. Only fixed call-site stages and own code locations.
        try{String name=error==null?"none":error.getClass().getName();if(!name.matches("[A-Za-z0-9_.$]{1,160}"))name="unknown";
            StringBuilder value=new StringBuilder("stage=").append(stage).append(" reason=").append(reason.name()).append(" exception=").append(name);
            StackTraceElement[] frames=(error==null?new Throwable():error).getStackTrace();int count=0;
            for(StackTraceElement frame:frames){String owner=frame.getClassName(),method=frame.getMethodName();
                if(owner.startsWith("black.mouse.home.port.")&&owner.matches("[A-Za-z0-9_.$]{1,160}")&&method.matches("[A-Za-z0-9_$]{1,100}")&&!method.equals("sessionDiagnostic")){
                    value.append(" at=").append(owner).append('#').append(method).append(':').append(frame.getLineNumber());if(++count==4)break;}}
            android.util.Log.w("MousePortSession",value.toString());
        }catch(RuntimeException ignored){/* Diagnostics never alter session cleanup. */}
    }
    public interface Observer { void changed(); }
    public final class LocalBinder extends Binder { public PortService service(){return PortService.this;} }
    public static volatile PortService current;
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService network=Executors.newSingleThreadExecutor();
    final ExecutorService lanNetwork=Executors.newSingleThreadExecutor();
    private final IBinder binder=new LocalBinder();
    volatile boolean destroyed=false;
    volatile Session active;
    volatile ServerSocket server;
    Observer observer;
    PeerWebView web;
    volatile ScreenCapture capture;
    Notification foregroundNote;
    volatile Socket pendingLan;
    volatile boolean connectingLan;
    private final BroadcastReceiver screenLock=new BroadcastReceiver(){@Override public void onReceive(Context context,Intent intent){displayChanged();}};
    String phase="waiting",status="",sas="";
    boolean notificationConsent=false,callConsent=false,clipboardConsent=false,automaticLinks=false;
    boolean requestedNotifications=false,requestedCalls=false;
    boolean controlConsent=false,keepAwakeChoice=false,needsScreenPermission=false,resumeRequested=false;
    private boolean lastLocked=false;
    private volatile long inputEpoch=0;
    private long wakeRenewAt=0;
    private Map<String,Object> lastControl;
    private PowerManager.WakeLock screenWakeLock;
    TelephonyManager telephony;
    PhoneStateListener oldCalls;
    Object modernCalls;
    final Runnable permissionMonitor=new Runnable(){public void run(){if(destroyed)return;refreshCapabilities();main.postDelayed(this,2000);}};

    @Override public void onCreate(){super.onCreate();status=getString(R.string.port_service_initial);current=this;PortFiles.cleanAbandoned(this);
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("port-connection",getString(R.string.port_connection_channel),NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,PortActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,PortService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
        foregroundNote=new Notification.Builder(this,"port-connection").setSmallIcon(R.drawable.port_notification)
                .setContentTitle(getString(R.string.port_app_name)).setContentText(getString(R.string.port_local_connection)).setOngoing(true)
                .setContentIntent(open).addAction(new Notification.Action.Builder(null,getString(R.string.port_disconnect),stop).build()).build();
        if(Build.VERSION.SDK_INT>=29)startForeground(647,foregroundNote,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);else startForeground(647,foregroundNote);
        IntentFilter displayEvents=new IntentFilter(Intent.ACTION_SCREEN_OFF);displayEvents.addAction(Intent.ACTION_SCREEN_ON);displayEvents.addAction(Intent.ACTION_USER_PRESENT);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(screenLock,displayEvents,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(screenLock,displayEvents);
        lastLocked=locked();
        try{web=new PeerWebView(this);}catch(Exception e){status=getString(R.string.port_webview_unavailable);phase="error";}
        network.execute(this::listen);main.post(permissionMonitor);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){if(intent!=null&&"stop".equals(intent.getAction())){disconnect(getString(R.string.port_disconnected_on_phone));stopSelf();}return START_NOT_STICKY;}
    @Override public IBinder onBind(Intent intent){return binder;}
    public void observe(Observer value){observer=value;if(value!=null)value.changed();}
    void changed(){main.post(()->{if(!destroyed&&observer!=null)observer.changed();});}
    private void listen(){try(ServerSocket socket=new ServerSocket()){
        server=socket;socket.setReuseAddress(false);socket.bind(new java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"),37547),1);
        while(!destroyed){Socket client=socket.accept();client.setTcpNoDelay(true);client.setSoTimeout(120000);
            Session session=claimSession(client,false);if(session==null){client.close();continue;}session.begin();
            // This thread reads the current owned connection; extra peers are not
            // serviced and cannot replace an approved peer.
            session.run();
        }
    }catch(Exception e){if(!destroyed)main.post(()->{phase="error";status=getString(R.string.port_local_port_failed);changed();});}finally{server=null;}}
    private synchronized Session claimSession(Socket socket,boolean lan)throws Exception{if(destroyed||active!=null||web==null)return null;Session session=new Session(socket,lan);active=session;return session;}
    public void connectLan(LanEndpoint endpoint){
        if(destroyed||active!=null||connectingLan){status=getString(R.string.port_disconnect_first);changed();return;}
        connectingLan=true;phase="connecting";status=getString(R.string.port_connecting_wifi);changed();
        lanNetwork.execute(()->{Socket socket=new Socket();pendingLan=socket;Session session=null;
            try{socket.connect(new InetSocketAddress(endpoint.host,endpoint.port),10000);socket.setTcpNoDelay(true);socket.setSoTimeout(120000);
                if(destroyed||!connectingLan)throw new IOException("Cancelled");
                session=claimSession(socket,true);if(session==null)throw new IOException("Another session is active");
                pendingLan=null;connectingLan=false;
                session.raw(Wire.obj("v",1,"type","join","token",endpoint.token));session.begin();session.run();
            }catch(Exception error){if(session!=null){sessionDiagnostic("connect",SessionEnd.CONNECT_FAILURE,error);session.close(getString(R.string.port_connection_interrupted),SessionEnd.CONNECT_FAILURE);}else{try{socket.close();}catch(IOException ignored){}if(!destroyed)main.post(()->{if(active==null){phase="error";status=getString(R.string.port_connection_failed);changed();}});}}
            finally{if(pendingLan==socket)pendingLan=null;connectingLan=false;}
        });
    }
    public boolean screenSharing(){return capture!=null&&capture.screenReady();}
    boolean locked(){PowerManager power=getSystemService(PowerManager.class);KeyguardManager guard=getSystemService(KeyguardManager.class);return power==null||!power.isInteractive()||guard!=null&&guard.isKeyguardLocked();}
    public boolean resumeScreen(){if(capture==null||locked())return false;capture.resume();resumeRequested=false;return true;}
    public void startScreen(int result,Intent permission){Session owner=active;if(owner==null||!owner.ready||!owner.lan||capture!=null)return;
        try{
            cancelInput("screen-changed");needsScreenPermission=false;resumeRequested=false;
            if(Build.VERSION.SDK_INT>=29)startForeground(647,foregroundNote,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE|ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            capture=new ScreenCapture(this,owner);capture.start(result,permission);status=getString(R.string.port_screen_preparing);changed();
        }catch(Exception error){captureEnded(capture,true,getString(R.string.port_screen_denied));}
    }
    void sendScreen(Session owner,Map<String,Object> value){Wire.need(active==owner&&owner.ready&&!owner.closed.get(),"Screen session ended");owner.send(value);}
    void sendScreen(ScreenCapture source,long generation,Map<String,Object> value){Session owner=source.owner;owner.send(value,()->active==owner&&capture==source&&source.generationIs(generation)&&owner.ready);}
    public void stopScreen(String why){main.post(()->{
        cancelInput("cancelled");needsScreenPermission=false;resumeRequested=false;ScreenCapture old=capture;capture=null;if(old!=null)old.close();projectionForeground(false);releaseWake();
        if(ready()&&active.lan){active.send(Wire.obj("type","screen-stop"));screenState("stopped");}
        if(!destroyed){status=why;refreshControl();changed();}
    });}
    void captureEnded(ScreenCapture source,boolean permissionRequired,String why){main.post(()->{
        if(source!=null&&capture!=source)return;cancelInput("screen-changed");ScreenCapture old=capture;capture=null;if(old!=null)old.close();needsScreenPermission=permissionRequired;resumeRequested=permissionRequired;projectionForeground(false);releaseWake();
        if(ready()&&active.lan){active.send(Wire.obj("type","screen-stop"));screenState(locked()?"locked":permissionRequired?"permission-required":"stopped");}
        if(!destroyed){status=why;refreshControl();changed();}
    });}
    private void projectionForeground(boolean projected){if(!destroyed&&Build.VERSION.SDK_INT>=29)startForeground(647,foregroundNote,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE|(projected?ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION:0));}
    void screenState(String state){if(ready()&&active.lan)active.send(Wire.obj("type","screen-state","state",state,"needsPermission",needsScreenPermission));}
    void captureLockObserved(ScreenCapture source,long token){main.post(()->{
        if(destroyed||capture!=source)return;
        source.acknowledgeLock(token,()->{
            lastLocked=true;releaseWake();if(ready()&&active.lan)screenState("locked");
            status=getString(R.string.port_phone_locked);refreshControl();changed();
            // Record the observed lock even if wake beat the display broadcast.
            // The normal transition then resumes immediately or on later wake.
            displayChanged();
        });
    });}
    void captureReady(ScreenCapture source){if(capture!=source||locked())return;status=getString(R.string.port_screen_streaming);resumeRequested=false;screenState("streaming");refreshControl();changed();}
    private void displayChanged(){boolean now=locked();if(now==lastLocked)return;lastLocked=now;
        if(now){cancelInput("locked");releaseWake();if(capture!=null)capture.pause();if(ready()&&active.lan)screenState("locked");status=getString(R.string.port_phone_locked);}
        else if(capture!=null){capture.resume();status=getString(R.string.port_phone_unlocked);}
        else if(needsScreenPermission){resumeRequested=true;screenState("permission-required");status=getString(R.string.port_projection_stopped);}
        refreshControl();changed();
    }
    void requestScreenResume(){if(!ready()||!active.lan)return;resumeRequested=true;status=locked()?getString(R.string.port_resume_request_locked):getString(R.string.port_resume_request);getSystemService(NotificationManager.class).notify(647,new Notification.Builder(this,"port-connection").setSmallIcon(R.drawable.port_notification).setContentTitle(getString(R.string.port_resume_notification_title)).setContentText(getString(R.string.port_resume_notification_body)).setOngoing(true).setContentIntent(PendingIntent.getActivity(this,0,new Intent(this,PortActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT)).build());changed();}
    public void controlConsent(boolean enabled){Session owner=active;if(owner==null||!owner.ready||owner.closed.get()||!owner.lan||PortAccessibility.current()==null)enabled=false;controlConsent=enabled;if(!enabled)cancelInput("consent-required");refreshControl();changed();}
    public void keepAwake(boolean enabled){keepAwakeChoice=enabled&&ready()&&active.lan;refreshControl();changed();}
    void accessibilityChanged(boolean available){main.post(()->{if(!available){controlConsent=false;cancelInput("accessibility-unavailable");}refreshControl();changed();});}
    void cancelInput(String reason){inputEpoch++;PortAccessibility accessibility=PortAccessibility.current();if(accessibility!=null)accessibility.cancelInput(reason);}
    @SuppressWarnings("deprecation") private void updateWake(){boolean wanted=keepAwakeChoice&&ready()&&active.lan&&screenSharing()&&!locked();
        if(!wanted){releaseWake();return;}if(screenWakeLock==null){screenWakeLock=getSystemService(PowerManager.class).newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK,"Mouse:PortVisibleScreen");screenWakeLock.setReferenceCounted(false);}
        if(!screenWakeLock.isHeld()||SystemClock.elapsedRealtime()>=wakeRenewAt){screenWakeLock.acquire(120000);wakeRenewAt=SystemClock.elapsedRealtime()+60000;}
    }
    private void releaseWake(){if(screenWakeLock!=null&&screenWakeLock.isHeld())screenWakeLock.release();wakeRenewAt=0;}
    void refreshControl(){if(Looper.myLooper()!=Looper.getMainLooper()){main.post(this::refreshControl);return;}if(destroyed)return;updateWake();boolean isLocked=locked(),available=PortAccessibility.current()!=null,screenReady=screenSharing()&&!isLocked;
        Map<String,Object> state=Wire.obj("type","control-state","available",available,"consent",controlConsent,"enabled",ready()&&active.lan&&controlConsent&&available&&screenReady,"locked",isLocked,"screenReady",screenReady,"needsScreenPermission",needsScreenPermission,"keepAwake",screenWakeLock!=null&&screenWakeLock.isHeld());
        if(!state.equals(lastControl)){lastControl=state;if(ready()&&active.lan)active.send(state);changed();}
    }
    final class InputTicket {
        final PortService service=PortService.this;final Session owner;final ScreenCapture capture;final long epoch;
        InputTicket(Session owner,ScreenCapture capture,long epoch){this.owner=owner;this.capture=capture;this.epoch=epoch;}
        String reason(){String reason=InputProtocol.gate(active==owner&&!owner.closed.get(),owner.ready&&owner.lan,controlConsent,PortAccessibility.current()!=null,locked(),capture!=null&&capture==PortService.this.capture&&capture.screenReady());if(!reason.equals("ok"))return reason;if(!capture.sameDisplay())return"screen-changed";return epoch==inputEpoch?"ok":"cancelled";}
    }
    public void approve(){Session session=active;if(session!=null)session.approve();}
    public void reject(){disconnect(getString(R.string.port_codes_rejected));}
    public void disconnect(String why){connectingLan=false;try{if(pendingLan!=null)pendingLan.close();}catch(IOException ignored){}Session s=active;if(s!=null)s.close(why,SessionEnd.USER_DISCONNECT);else reset(why);}
    private void reset(String why){main.post(()->{if(active!=null)return;cancelInput("stale-session");controlConsent=keepAwakeChoice=needsScreenPermission=resumeRequested=false;lastControl=null;releaseWake();notificationConsent=callConsent=clipboardConsent=automaticLinks=false;
        requestedNotifications=requestedCalls=false;unregisterCalls();if(capture!=null){ScreenCapture old=capture;capture=null;old.close();}if(web!=null)web.reset();sas="";phase="waiting";status=why;changed();});}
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
        displayChanged();refreshControl();
        if(capture!=null&&capture.screenReady()&&!capture.sameDisplay())captureEnded(capture,true,getString(R.string.port_screen_size_changed));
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
        if(Build.VERSION.SDK_INT>=31){modernCalls=Api31Calls.register(this,telephony);}
        else{oldCalls=new PhoneStateListener(){@Override public void onCallStateChanged(int state,String ignoredNumber){callState(state);}};telephony.listen(oldCalls,PhoneStateListener.LISTEN_CALL_STATE);}
    }catch(SecurityException|UnsupportedOperationException e){oldCalls=null;modernCalls=null;}}
    @SuppressWarnings("deprecation") private void unregisterCalls(){if(telephony!=null){try{if(Build.VERSION.SDK_INT>=31&&modernCalls!=null)Api31Calls.unregister(telephony,modernCalls);if(oldCalls!=null)telephony.listen(oldCalls,PhoneStateListener.LISTEN_NONE);}catch(Exception ignored){}}oldCalls=null;modernCalls=null;}
    /** Loaded only behind SDK 31 guards; older Android keeps PhoneStateListener. */
    @RequiresApi(31)
    private static final class Api31Calls {
        static Object register(PortService owner,TelephonyManager telephony){
            CallListener listener=new CallListener(owner);telephony.registerTelephonyCallback(owner.getMainExecutor(),listener);return listener;
        }
        static void unregister(TelephonyManager telephony,Object listener){telephony.unregisterTelephonyCallback((TelephonyCallback)listener);}
        private static final class CallListener extends TelephonyCallback implements TelephonyCallback.CallStateListener {
            private final PortService owner;
            CallListener(PortService owner){this.owner=owner;}
            @Override public void onCallStateChanged(int state){owner.callState(state);}
        }
    }
    void webReady(){Session s=active;if(s!=null)s.maybeReady();}
    void webSignal(Map<String,Object> value){Session s=active;if(s!=null&&s.ready)s.send(value);}
    @Override public void onDestroy(){cancelInput("stale-session");controlConsent=false;releaseWake();destroyed=true;current=null;connectingLan=false;main.removeCallbacks(permissionMonitor);try{unregisterReceiver(screenLock);}catch(IllegalArgumentException ignored){}Session s=active;if(s!=null)s.close(getString(R.string.port_app_closed),SessionEnd.SERVICE_DESTROYED);if(capture!=null){capture.close();capture=null;}try{if(server!=null)server.close();if(pendingLan!=null)pendingLan.close();}catch(IOException ignored){}network.shutdownNow();lanNetwork.shutdownNow();unregisterCalls();if(web!=null)web.destroy();observer=null;super.onDestroy();}

    final class Session {
        final Socket socket;final boolean lan;final SecurePeer crypto;final BufferedOutputStream output;final AtomicBoolean closed=new AtomicBoolean();
        final ThreadPoolExecutor outbound=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(64));
        final long deadline=SystemClock.elapsedRealtime()+120000;
        volatile boolean localApproved=false,remoteApproved=false,ready=false;
        final LinkedHashSet<String> inputIds=new LinkedHashSet<>();
        final java.util.concurrent.atomic.AtomicInteger queuedInputs=new java.util.concurrent.atomic.AtomicInteger();
        final Runnable expiry=()->{if(!ready)close(getString(R.string.port_approval_expired_retry),SessionEnd.APPROVAL_TIMEOUT);};
        Session(Socket socket,boolean lan)throws Exception{this.socket=socket;this.lan=lan;crypto=new SecurePeer(true);output=new BufferedOutputStream(socket.getOutputStream());main.postDelayed(expiry,120000);}
        void begin(){main.post(()->{if(active!=this||closed.get())return;cancelInput("stale-session");controlConsent=keepAwakeChoice=needsScreenPermission=resumeRequested=false;lastControl=null;releaseWake();notificationConsent=callConsent=clipboardConsent=automaticLinks=false;requestedNotifications=requestedCalls=false;lastNotifications=lastCalls=false;unregisterCalls();if(web!=null)web.reset();});}
        void run(){String stage="hello-read";SessionEnd ended=SessionEnd.READ_EOF;try{BufferedInputStream input=new BufferedInputStream(socket.getInputStream());String first=Wire.line(input,Wire.MAX_HELLO);stage="hello-validate";Wire.need(first!=null,"Missing hello");crypto.acceptHello(Wire.parse(first,Wire.MAX_HELLO));stage="hello-reply";raw(crypto.hello());
            main.post(()->{if(active!=this||closed.get())return;sas=crypto.sas();phase="approval";status=getString(R.string.port_compare_six_digits);changed();});
            stage="encrypted-read";String line;while(!closed.get()&&(line=Wire.line(input,Wire.MAX_LINE))!=null){stage="encrypted-open";Map<String,Object> payload=crypto.open(Wire.parse(line,Wire.MAX_LINE));stage="encrypted-receive";receive(payload);stage="encrypted-read";}
            if(!closed.get())sessionDiagnostic("read-eof",SessionEnd.READ_EOF,null);
        }catch(Exception error){ended=SessionEnd.READ_EXCEPTION;sessionDiagnostic(closed.get()?"read-after-close":stage,ended,error);}finally{close(getString(R.string.port_mouse_connection_closed),ended);}}
        synchronized void raw(Map<String,Object> value)throws Exception{Wire.need(!closed.get(),"Closed socket");byte[] bytes=Wire.bytes(Wire.json(value));Wire.need(bytes.length<=Wire.MAX_LINE,"Oversized outbound message");output.write(bytes);output.write(10);output.flush();}
        void send(Map<String,Object> value){send(value,()->true);}
        void send(Map<String,Object> value,BooleanSupplier valid){if(closed.get())return;try{outbound.execute(()->{if(closed.get()||!valid.getAsBoolean())return;try{raw(crypto.seal(value));}catch(Exception error){sessionDiagnostic("write",SessionEnd.WRITE_EXCEPTION,error);close(getString(R.string.port_secure_connection_interrupted),SessionEnd.WRITE_EXCEPTION);}});}catch(java.util.concurrent.RejectedExecutionException error){sessionDiagnostic("queue",SessionEnd.QUEUE_FULL,error);close(getString(R.string.port_secure_queue_full),SessionEnd.QUEUE_FULL);}}
        void approve(){if(closed.get()||active!=this||SystemClock.elapsedRealtime()>deadline||localApproved)return;localApproved=true;send(Wire.obj("type","approve"));maybeReady();changed();}
        synchronized void maybeReady(){if(closed.get()||ready||!localApproved||!remoteApproved||web==null||!web.loaded)return;
            if(SystemClock.elapsedRealtime()>deadline){close(getString(R.string.port_approval_expired),SessionEnd.APPROVAL_TIMEOUT);return;}ready=true;main.removeCallbacks(expiry);try{socket.setSoTimeout(0);}catch(IOException error){sessionDiagnostic("socket-setup",SessionEnd.SOCKET_SETUP,error);close(getString(R.string.port_connection_closed),SessionEnd.SOCKET_SETUP);return;}
            // Send independent input/screen facts immediately after the approved
            // peer becomes ready. The Mac must not wait for a video captureId.
            main.post(()->{if(active!=this||closed.get())return;phase="connected";status=lan?getString(R.string.port_approved_share_screen):getString(R.string.port_approved_permissions_off);web.start(crypto.peerDeviceId());send(capabilities("ready",false,false));lastControl=null;refreshCapabilities();changed();});}
        void receive(Map<String,Object> value){String type=Wire.string(value.get("type"),32);
            if(!remoteApproved){Wire.keys(value,"type");Wire.need(type.equals("approve")||type.equals("reject"),"Approval must be first");Wire.need(SystemClock.elapsedRealtime()<=deadline,"Handshake expired");if(type.equals("reject")){close(getString(R.string.port_mouse_rejected),SessionEnd.MOUSE_REJECTED);return;}remoteApproved=true;maybeReady();return;}
            Wire.need(ready,"Both visible approvals are required");
            if(type.equals("input")){Wire.need(lan,"Input requires LAN");String id=Wire.id(value.get("id"));if(inputIds.contains(id)){send(InputProtocol.result(id,"invalid-input"));return;}inputIds.add(id);if(inputIds.size()>2048)inputIds.remove(inputIds.iterator().next());
                final InputProtocol.Request request;try{request=InputProtocol.parse(value);}catch(IllegalArgumentException error){send(InputProtocol.result(id,"invalid-input"));return;}
                if(queuedInputs.incrementAndGet()>16){queuedInputs.decrementAndGet();send(InputProtocol.result(id,"busy"));return;}
                final ScreenCapture requestedCapture=capture;final long requestedEpoch=inputEpoch;
                main.post(()->{queuedInputs.decrementAndGet();InputTicket ticket=new InputTicket(this,requestedCapture,requestedEpoch);String reason=ticket.reason();if(!reason.equals("ok")){send(InputProtocol.result(id,reason));return;}PortAccessibility accessibility=PortAccessibility.current();accessibility.execute(ticket,request,result->{if(active==this&&ready&&!closed.get())send(InputProtocol.result(id,result));});});return;}
            if(type.equals("input-cancel")){Wire.keys(value,"type");Wire.need(lan,"Input requires LAN");main.post(()->{if(active==this&&!closed.get())cancelInput("cancelled");});return;}
            if(type.equals("screen-resume")){Wire.keys(value,"type");Wire.need(lan,"Screen requires LAN");main.post(()->{if(active==this&&!closed.get())requestScreenResume();});return;}
            if(type.equals("screen-ready")){Wire.keys(value,"type");main.post(()->{if(active==this&&!closed.get()&&capture!=null)capture.ready();});return;}
            if(type.equals("screen-stop")){Wire.keys(value,"type");main.post(()->{if(active==this&&!closed.get())stopScreen(getString(R.string.port_screen_stopped_by_mac));});return;}
            if(type.equals("consent")){Wire.keys(value,"type","notifications","calls");boolean n=Wire.bool(value.get("notifications")),c=Wire.bool(value.get("calls"));main.post(()->{if(active!=this||closed.get())return;boolean initial=n&&!requestedNotifications;requestedNotifications=n;requestedCalls=c;refreshCapabilities();if(initial&&notificationConsent&&notificationsGranted())PortNotifications.initial();status=getString(R.string.port_choose_permissions);changed();});return;}
            if(type.equals("rtc")){validateRtc(value);main.post(()->{if(active==this&&ready&&!closed.get()&&web!=null)web.signal(value);});return;}
            if(type.equals("reject")){Wire.keys(value,"type");close(getString(R.string.port_mouse_disconnected),SessionEnd.MOUSE_DISCONNECTED);return;}
            throw new IllegalArgumentException("Unknown encrypted message");
        }
        void close(String why,SessionEnd reason){if(!closed.compareAndSet(false,true))return;sessionDiagnostic("close",reason,null);main.removeCallbacks(expiry);ready=false;outbound.shutdownNow();try{socket.close();}catch(IOException ignored){}crypto.close();main.post(()->{if(capture!=null&&capture.owner==this){ScreenCapture old=capture;capture=null;old.close();if(!destroyed&&Build.VERSION.SDK_INT>=29)startForeground(647,foregroundNote,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);}});if(active==this){active=null;reset(why);}}
    }
    static void validateRtc(Map<String,Object> value){
        Wire.need("rtc".equals(value.get("type")),"Wrong signaling type");Wire.id(value.get("session"));String kind=Wire.string(value.get("kind"),12);
        if(kind.equals("offer")||kind.equals("answer")){Wire.keys(value,"type","session","kind","sdp");Wire.string(value.get("sdp"),65536);}
        else if(kind.equals("candidate")){Wire.keys(value,"type","session","kind","candidate");Map<String,Object> c=Wire.object(value.get("candidate"));Wire.allowed(c,"candidate","sdpMid","sdpMLineIndex","usernameFragment");Wire.string(c.get("candidate"),4096);if(c.get("sdpMid")!=null)Wire.string(c.get("sdpMid"),256);if(c.get("sdpMLineIndex")!=null)Wire.need(Wire.integer(c.get("sdpMLineIndex"))<65536,"Invalid media index");if(c.get("usernameFragment")!=null)Wire.string(c.get("usernameFragment"),256);}
        else{Wire.need(kind.equals("close"),"Unknown signaling kind");Wire.keys(value,"type","session","kind");}
    }
}
