package black.mouse.tv;

import static org.junit.Assert.*;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.BySelector;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import black.mouse.tvlink.SecureChannel;
import black.mouse.tvlink.TvClient;
import black.mouse.tvlink.TvEndpoint;
import black.mouse.tvlink.Wire;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** Real encrypted socket peer controls the installed Activity and actual MP4 decoder. */
public final class TvPortTest {
    private Instrumentation instrumentation;private Context target;private Activity activity;
    private UiDevice device;private String packageName;private TvEndpoint endpoint;
    private Fixture fixture;private TvClient client;private final AtomicReference<TvClient> connecting=new AtomicReference<>();
    private final ExecutorService network=Executors.newSingleThreadExecutor();
    private Instrumentation.ActivityMonitor monitor;

    @Before public void prepare()throws Exception{
        instrumentation=InstrumentationRegistry.getInstrumentation();target=instrumentation.getTargetContext();packageName=target.getPackageName();device=UiDevice.getInstance(instrumentation);
        target.getSharedPreferences("mouse-tv",Context.MODE_PRIVATE).edit().clear().putBoolean("keyboard-russian",false).commit();
        target.getSharedPreferences("mouse-tv-port",Context.MODE_PRIVATE).edit().clear().commit();
        fixture=new Fixture(instrumentation.getContext());fixture.start();
        monitor=instrumentation.addMonitor("black.mouse.tv.MainActivity",null,false);
        Intent launch=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER).setClassName(packageName,"black.mouse.tv.MainActivity");
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TASK);target.startActivity(launch);
        activity=monitor.waitForActivityWithTimeout(15000);assertNotNull(activity);required("home_connect");
        await(()->{UiObject2 status=device.findObject(By.res(packageName,"home_status"));return status!=null&&status.getText().contains("Android TV");},"Actual TV browser loaded");
    }
    @After public void finish()throws Exception{
        if(client!=null)client.close();TvClient pending=connecting.get();if(pending!=null)pending.close();network.shutdownNow();
        if(activity!=null)instrumentation.runOnMainSync(activity::finish);
        if(monitor!=null)instrumentation.removeMonitor(monitor);if(fixture!=null)fixture.close();
    }

    @Test public void localApprovalAndSocketDpadOpenRealPageInFullscreen()throws Exception{
        Future<TvClient> pending=beginPairing();required("tv_pair_approve");assertFalse("A network peer cannot approve itself",pending.isDone());
        required("tv_pair_approve").click();client=pending.get(10,TimeUnit.SECONDS);await(()->device.findObject(By.res(packageName,"tv_pair_uri"))==null,"Pairing QR disappears after local approval");
        // Socket acceptance and dialog dismissal can precede the connection
        // callback posted to the Activity's main thread. Wait for its real view.
        await(this::remoteCursorReady,"Authorized phone creates a visible, laid-out TV cursor without an input command");
        assertEquals("Phone cursor appears immediately on the TV home screen",View.VISIBLE,visibility(R.id.remote_pointer_overlay));
        Map<String,Object> accepted=client.command(Wire.randomId(),"openUrl",Wire.obj("url",fixture.url("/tap"),"fullscreen",true));assertEquals("accepted",accepted.get("status"));
        assertNotNull(device.wait(Until.findObject(By.text("PORT_TARGET")),15000));assertEquals("Full page occupies the TV",View.GONE,visibility(R.id.tv_toolbar));
        recordCursorViewport();
        client.command(Wire.randomId(),"key",Wire.obj("key","left"));client.command(Wire.randomId(),"key",Wire.obj("key","right"));
        client.command(Wire.randomId(),"key",Wire.obj("key","ok"));await(()->fixture.clicks.get()>0,"Encrypted remote OK reaches real WebView hit testing");
        client.command(Wire.randomId(),"openUrl",Wire.obj("url",fixture.url("/pointer"),"fullscreen",true));
        assertNotNull(device.wait(Until.findObject(By.text("POINTER_LEFT")),15000));
        assertEquals("executed",client.command(Wire.randomId(),"pointer",Wire.obj("operation","show")).get("status"));
        assertEquals("executed",client.command(Wire.randomId(),"pointer",Wire.obj("operation","move","dx",-250,"dy",0)).get("status"));
        client.command(Wire.randomId(),"pointer",Wire.obj("operation","click"));
        await(()->fixture.leftClicks.get()==1,"Signed negative motion and click reach the actual left page target");
        client.command(Wire.randomId(),"pointer",Wire.obj("operation","move","dx",500,"dy",0));
        client.command(Wire.randomId(),"pointer",Wire.obj("operation","click"));
        await(()->fixture.rightClicks.get()==1,"Relative phone movement reaches a different actual page target");
        client.command(Wire.randomId(),"pointer",Wire.obj("operation","scroll","dx",0,"dy",3));
        await(()->scrollY()>0,"Phone wheel changes actual WebView scroll position");
        screenshot("phone-cursor-native-page-targets");
        client.command(Wire.randomId(),"key",Wire.obj("key","back"));assertEquals(View.VISIBLE,visibility(R.id.tv_toolbar));
        client.command(Wire.randomId(),"key",Wire.obj("key","home"));required("home_search");
        client.command(Wire.randomId(),"key",Wire.obj("key","back"));assertFalse("Remote Back does not exit Mouse TV home",activity.isFinishing());
        required("home_connect").click();required("tv_pair_forget").click();
        Map<String,Object> blocked=client.command(Wire.randomId(),"key",Wire.obj("key","home"));
        assertEquals("error",blocked.get("status"));assertEquals("local-approval-pending",blocked.get("code"));
        assertEquals("local-approval-pending",client.command(Wire.randomId(),"pointer",Wire.obj("operation","click")).get("code"));
        client.close();client=TvClient.connect(endpoint,"Mouse instrumentation",event->{});
        assertEquals("Remembered reconnect cannot dismiss the local revoke confirmation","local-approval-pending",client.command(Wire.randomId(),"pointer",Wire.obj("operation","click")).get("code"));
        UiObject2 cancel=device.wait(Until.findObject(By.res("android","button2")),5000);assertNotNull("Local revoke dialog remains visible",cancel);
        BySelector cancelledChild=By.res("android","button2").text(cancel.getText());cancel.click();closePairingAfterChild(cancelledChild);
        screenshot("port-local-approval-and-dpad");
    }

    @Test public void directMediaContinuesAfterControllerDisconnectReconnectAndRevoke()throws Exception{
        pair();Map<String,Object> result=client.command(Wire.randomId(),"loadMedia",Wire.obj("url",fixture.url("/fixture.mp4"),"mime","video/mp4","title","Mouse owned MP4 fixture"));assertEquals("accepted",result.get("status"));
        await(()->fixture.videoRequests.get()>0&&"playing".equals(client.state().get("status"))&&((Number)client.state().get("positionMs")).longValue()>100,"Receiver reports real playing state and advancing media time");
        double before=videoTime();client.close();client=null;SystemClock.sleep(800);double after=videoTime();
        assertTrue("Actual TV decoder continues after controller socket closes",after>before+0.3);
        client=TvClient.connect(endpoint,"Mouse instrumentation",event->{});assertTrue(client.isConnected());assertNull("Remembered pair reconnects without another approval",device.findObject(By.res(packageName,"tv_pair_approve")));
        assertEquals("executed",client.command(Wire.randomId(),"media",Wire.obj("operation","pause")).get("status"));
        double paused=videoTime();SystemClock.sleep(350);assertTrue("Pause command affects actual decoder",Math.abs(videoTime()-paused)<0.2);
        assertEquals("executed",client.command(Wire.randomId(),"media",Wire.obj("operation","play")).get("status"));before=videoTime();client.revoke();client=null;SystemClock.sleep(800);
        assertTrue("Revoking remote permission also preserves TV playback",videoTime()>before+0.3);
        try{TvClient.connect(endpoint,"Revoked instrumentation",event->{});fail("Revoked pairing must not reconnect");}catch(Exception expected){/* Exact failure is intentionally not logged with credentials. */}
        screenshot("port-video-after-controller-disconnect");
    }

    @Test public void rejectedPairWrongSecretAndReplayCannotControlInstalledTv()throws Exception{
        Future<TvClient> rejected=beginPairing();required("tv_pair_reject").click();
        try{rejected.get(5,TimeUnit.SECONDS);fail("Rejected pair must not connect");}catch(java.util.concurrent.ExecutionException expected){}
        closePairingAfterChild(By.res(packageName,"tv_pair_reject"));pair();client.close();client=null;
        TvEndpoint wrong=new TvEndpoint(endpoint.host,endpoint.port,endpoint.pairId,Wire.b64(Wire.randomBytes(32)));
        try{TvClient.connect(wrong,"Wrong secret",event->{});fail("Wrong secret must not authenticate");}catch(Exception expected){}
        try(RawPeer peer=new RawPeer(endpoint)){
            peer.send(Wire.obj("type","auth","label","Replay fixture"));assertEquals("ready",peer.read().get("type"));
            Map<String,Object> encrypted=peer.cipher.seal(Wire.obj("type","command","id",Wire.randomId(),"action","state"));
            Wire.write(peer.socket.getOutputStream(),encrypted);assertEquals("result",peer.read().get("type"));
            Wire.write(peer.socket.getOutputStream(),encrypted);assertNull("Repeated GCM sequence closes actual receiver session",Wire.read(peer.socket.getInputStream()));
        }
        client=TvClient.connect(endpoint,"Mouse instrumentation",event->{});assertEquals("executed",client.command(Wire.randomId(),"state",Wire.obj()).get("status"));
        required("home_search");screenshot("port-rejected-auth-and-replay");
    }

    private Future<TvClient> beginPairing()throws Exception{
        required("home_connect").click();required("tv_pair_uri");
        // Read only in memory. Never screenshot/log a QR or pairing secret.
        // AlertDialog has its own window: UiAutomator exposes its actual rendered text.
        endpoint=TvEndpoint.parseQr(required("tv_pair_uri").getText());
        return network.submit(()->TvClient.connect(endpoint,"Mouse instrumentation",new TvClient.Listener(){
            @Override public void onEvent(Map<String,Object> event){}
            @Override public void onConnecting(TvClient pending){connecting.set(pending);}
        }));
    }
    private void pair()throws Exception{Future<TvClient> pending=beginPairing();required("tv_pair_approve").click();client=pending.get(10,TimeUnit.SECONDS);await(()->device.findObject(By.res(packageName,"tv_pair_uri"))==null,"Pairing closed");}
    private void closePairingAfterChild(BySelector child)throws Exception{
        // AlertDialog queues dismissal after its button callback. Sending Back
        // before that window is removed targets the closing child, not pairing.
        assertTrue("Local child dialog was removed",device.wait(Until.gone(child),5000));
        device.waitForIdle();
        await(this::activeWindowIsPairing,"Native pairing window became active after child dismissal");
        required("tv_pair_status");device.pressBack();
        assertTrue("Actual Back closes the pairing window",device.wait(Until.gone(By.res(packageName,"tv_pair_status")),5000));
        required("home_connect");
    }
    private boolean activeWindowIsPairing(){
        AccessibilityNodeInfo root=instrumentation.getUiAutomation().getRootInActiveWindow();if(root==null)return false;
        List<AccessibilityNodeInfo> status=null;
        try{status=root.findAccessibilityNodeInfosByViewId(packageName+":id/tv_pair_status");return !status.isEmpty();}
        finally{if(status!=null)for(AccessibilityNodeInfo node:status)node.recycle();root.recycle();}
    }
    private int visibility(int id){AtomicInteger value=new AtomicInteger();instrumentation.runOnMainSync(()->value.set(activity.findViewById(id).getVisibility()));return value.get();}
    private boolean remoteCursorReady(){
        AtomicBoolean ready=new AtomicBoolean();instrumentation.runOnMainSync(()->{View cursor=activity.findViewById(R.id.remote_pointer_overlay);ready.set(cursor!=null&&cursor.isShown()&&cursor.getWidth()>0&&cursor.getHeight()>0);});return ready.get();
    }
    private int scrollY(){AtomicInteger value=new AtomicInteger();instrumentation.runOnMainSync(()->value.set(activity.findViewById(R.id.web_content).getScrollY()));return value.get();}
    private void recordCursorViewport()throws Exception{
        AtomicReference<Map<String,Object>> snapshot=new AtomicReference<>();
        instrumentation.runOnMainSync(()->{
            View browser=activity.findViewById(R.id.web_content),legacy=activity.findViewById(R.id.pointer_overlay),remote=activity.findViewById(R.id.remote_pointer_overlay);
            snapshot.set(Wire.obj("schema",1,"browserWidth",browser.getWidth(),"browserHeight",browser.getHeight(),
                "legacyPointerWidth",legacy.getWidth(),"legacyPointerHeight",legacy.getHeight(),"legacyPointerVisibility",legacy.getVisibility(),"remotePointerVisibility",remote.getVisibility()));
        });
        Map<String,Object> geometry=snapshot.get();File dir=new File(target.getExternalFilesDir(null),"tv-evidence");assertTrue(dir.isDirectory()||dir.mkdirs());
        try(FileOutputStream output=new FileOutputStream(new File(dir,"phone-dpad-viewport.json"))){output.write(Wire.json(geometry).getBytes(StandardCharsets.UTF_8));}
        assertTrue("Real WebView has a positive input viewport",((Number)geometry.get("browserWidth")).intValue()>0&&((Number)geometry.get("browserHeight")).intValue()>0);
        // The hidden drawing overlay can have zero dimensions. Its measurements
        // are evidence, never the coordinate reference for real page input.
    }
    private double videoTime()throws Exception{
        CompletableFuture<Double> value=new CompletableFuture<>();instrumentation.runOnMainSync(()->{WebView browser=activity.findViewById(R.id.web_content);browser.evaluateJavascript("document.querySelector('video').currentTime",raw->{try{value.complete(Double.parseDouble(raw));}catch(Exception error){value.completeExceptionally(error);}});});return value.get(5,TimeUnit.SECONDS);
    }
    private UiObject2 required(String id){
        UiObject2 value=device.wait(Until.findObject(By.res(packageName,id)),15000);
        String diagnostic="";
        if(value==null&&"tv_pair_uri".equals(id))diagnostic=" (pairing dialog visible="+(device.findObject(By.res(packageName,"tv_pair_status"))!=null)+", QR view visible="+(device.findObject(By.res(packageName,"tv_pair_qr"))!=null)+")";
        // Only fixed labels and view-existence booleans; never print pairing text.
        assertNotNull("Missing native TV view "+id+diagnostic,value);return value;
    }
    private void await(BooleanSupplier condition,String label)throws Exception{long end=SystemClock.uptimeMillis()+15000;while(SystemClock.uptimeMillis()<end){if(condition.getAsBoolean())return;SystemClock.sleep(80);}fail(label);}
    private void screenshot(String name)throws Exception{assertNull("Evidence must not contain pairing secrets",device.findObject(By.res(packageName,"tv_pair_uri")));File dir=new File(target.getExternalFilesDir(null),"tv-evidence");assertTrue(dir.isDirectory()||dir.mkdirs());assertTrue(device.takeScreenshot(new File(dir,name+".png")));device.dumpWindowHierarchy(new File(dir,name+".xml"));}

    private static final class RawPeer implements AutoCloseable {
        final Socket socket;final SecureChannel cipher;
        RawPeer(TvEndpoint endpoint)throws Exception{socket=new Socket(endpoint.host,endpoint.port);socket.setSoTimeout(5000);byte[] nonce=Wire.randomBytes(32);Wire.write(socket.getOutputStream(),Wire.obj("v",1,"type","hello","pairId",endpoint.pairId,"nonce",Wire.b64(nonce)));Map<String,Object> hello=Wire.read(socket.getInputStream());cipher=new SecureChannel(true,endpoint.pairId,Wire.un64(endpoint.key,32,32),nonce,Wire.un64(hello.get("nonce"),32,32));}
        void send(Map<String,Object> value)throws Exception{Wire.write(socket.getOutputStream(),cipher.seal(value));}Map<String,Object> read()throws Exception{Map<String,Object> value;do{value=cipher.open(Wire.read(socket.getInputStream()));}while("state".equals(value.get("type")));return value;}
        @Override public void close()throws Exception{socket.close();cipher.close();}
    }

    private static final class Fixture implements AutoCloseable {
        final ServerSocket listener;final byte[] video;final AtomicInteger clicks=new AtomicInteger(),videoRequests=new AtomicInteger(),leftClicks=new AtomicInteger(),rightClicks=new AtomicInteger();volatile boolean closed;
        Fixture(Context context)throws Exception{listener=new ServerSocket(0,8,InetAddress.getByName("127.0.0.1"));try(InputStream input=context.getAssets().open("tv-port-fixture.mp4")){ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buffer=new byte[8192];for(int n;(n=input.read(buffer))>=0;)bytes.write(buffer,0,n);video=bytes.toByteArray();}}
        String url(String path){return "http://127.0.0.1:"+listener.getLocalPort()+path;}
        void start(){Thread thread=new Thread(()->{while(!closed)try{Socket socket=listener.accept();Thread worker=new Thread(()->serve(socket),"tv-port-fixture");worker.setDaemon(true);worker.start();}catch(Exception error){if(!closed)throw new RuntimeException(error);}},"tv-port-fixture-listen");thread.setDaemon(true);thread.start();}
        void serve(Socket socket){try(Socket peer=socket){peer.setSoTimeout(5000);InputStream input=peer.getInputStream();ByteArrayOutputStream header=new ByteArrayOutputStream();int matched=0,c;while(header.size()<16384&&(c=input.read())>=0){header.write(c);matched=c=="\r\n\r\n".charAt(matched)?matched+1:c=='\r'?1:0;if(matched==4)break;}
            String headers=header.toString("US-ASCII"),request=headers.split("\r\n",2)[0];String path=request.split(" ")[1];byte[] body;String mime;
            if(path.startsWith("/fixture.mp4")){videoRequests.incrementAndGet();body=video;mime="video/mp4";}
            else if(path.startsWith("/clicked")){clicks.incrementAndGet();body="ok".getBytes(StandardCharsets.UTF_8);mime="text/plain";}
            else if(path.startsWith("/pointer-left")){leftClicks.incrementAndGet();body="ok".getBytes(StandardCharsets.UTF_8);mime="text/plain";}
            else if(path.startsWith("/pointer-right")){rightClicks.incrementAndGet();body="ok".getBytes(StandardCharsets.UTF_8);mime="text/plain";}
            else if(path.equals("/pointer")){body=("<!doctype html><html><meta name='viewport' content='width=device-width,initial-scale=1'><style>html,body{margin:0;width:100%;min-height:250vh;background:#17151d;color:white}button{position:absolute;top:40vh;width:20vw;height:20vh;font-size:20px}#left{left:15vw}#right{left:65vw}</style><button id='left' onclick=\"fetch('/pointer-left')\">POINTER_LEFT</button><button id='right' onclick=\"fetch('/pointer-right')\">POINTER_RIGHT</button></html>").getBytes(StandardCharsets.UTF_8);mime="text/html";}
            else{body=("<!doctype html><html><meta name='viewport' content='width=device-width,initial-scale=1'><style>html,body{margin:0;width:100%;height:100%;background:#17151d;color:white}button{position:absolute;left:20%;top:25%;width:60%;height:50%;font-size:30px}</style><button onclick=\"this.textContent='PORT_CLICKED';fetch('/clicked')\">PORT_TARGET</button></html>").getBytes(StandardCharsets.UTF_8);mime="text/html";}
            int start=0,end=body.length-1;boolean partial=false;if(mime.equals("video/mp4")){java.util.regex.Matcher range=java.util.regex.Pattern.compile("(?im)^Range: bytes=(\\d+)-(\\d*)").matcher(headers);if(range.find()){start=Integer.parseInt(range.group(1));if(!range.group(2).isEmpty())end=Math.min(end,Integer.parseInt(range.group(2)));partial=start<=end;}}
            OutputStream output=peer.getOutputStream();String response="HTTP/1.1 "+(partial?"206 Partial Content":"200 OK")+"\r\nContent-Type: "+mime+"\r\nCache-Control: no-store\r\nConnection: close\r\nAccept-Ranges: bytes\r\n"+(partial?"Content-Range: bytes "+start+"-"+end+"/"+body.length+"\r\n":"")+"Content-Length: "+(partial?end-start+1:body.length)+"\r\n\r\n";output.write(response.getBytes(StandardCharsets.US_ASCII));if(!request.startsWith("HEAD "))output.write(body,partial?start:0,partial?end-start+1:body.length);output.flush();
        }catch(Exception ignored){/* A test navigation may cancel HTTP. */}}
        @Override public void close()throws Exception{closed=true;listener.close();}
    }
}
