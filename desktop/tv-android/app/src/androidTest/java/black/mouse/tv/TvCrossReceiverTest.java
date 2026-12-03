package black.mouse.tv;

import static org.junit.Assert.*;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;
import org.junit.Test;

/** Explicit two-AVD acceptance only; never part of the ordinary eight TV tests. */
public final class TvCrossReceiverTest {
    @Test public void actualPhoneScreenOffLeavesActualTvDecoderRunning()throws Exception{
        org.junit.Assume.assumeTrue("Explicit cross-device harness required","1".equals(InstrumentationRegistry.getArguments().getString("mouseTvCross")));
        String nonce=InstrumentationRegistry.getArguments().getString("crossNonce");assertTrue(nonce!=null&&nonce.matches("[a-f0-9]{32}"));
        Instrumentation instrumentation=InstrumentationRegistry.getInstrumentation();Context context=instrumentation.getTargetContext();String packageName=context.getPackageName();UiDevice device=UiDevice.getInstance(instrumentation);
        File directory=new File(context.getExternalFilesDir(null),"tv-cross/"+nonce);assertTrue(directory.mkdirs()||directory.isDirectory());
        File secret=new File(directory,"pairing-private.json"),marker=new File(directory,"phone-off.marker"),finish=new File(directory,"finish.marker");
        context.getSharedPreferences("mouse-tv-port",Context.MODE_PRIVATE).edit().clear().commit();
        Instrumentation.ActivityMonitor monitor=instrumentation.addMonitor("black.mouse.tv.MainActivity",null,false);Activity activity=null;Fixture fixture=null;
        try {
            fixture=new Fixture(instrumentation.getContext());fixture.start();
            Intent launch=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER).setClassName(packageName,"black.mouse.tv.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TASK);context.startActivity(launch);
            activity=monitor.waitForActivityWithTimeout(15000);assertNotNull("Real Mouse TV Activity",activity);final Activity actual=activity;
            await(()->{UiObject2 status=device.findObject(By.res(packageName,"home_status"));return status!=null&&status.getText().contains("Android TV");},20000,"TV browser ready");
            required(device,packageName,"home_connect").click();String qr=required(device,packageName,"tv_pair_uri").getText();
            black.mouse.tvlink.TvEndpoint.parseQr(qr);
            write(secret,new JSONObject().put("nonce",nonce).put("pairingUri",qr).put("mediaUrl",fixture.url()).put("package",packageName));qr=null;
            stage(directory,nonce,"pairing",null);
            UiObject2 allow=device.wait(Until.findObject(By.res(packageName,"tv_pair_approve")),120000);assertNotNull("Phone reaches the real local TV approval",allow);allow.click();
            await(()->device.findObject(By.res(packageName,"tv_pair_uri"))==null,10000,"Local pairing UI closed");secret.delete();stage(directory,nonce,"approved",null);
            await(()->{try{return sample(instrumentation,actual).getDouble("time")>0.2;}catch(Exception ignored){return false;}},90000,"Actual phone UI starts the actual TV MP4");
            assertTrue("TV fetched owned MP4 bytes itself",fixture.requests.get()>0);stage(directory,nonce,"playing",null);
            await(marker::isFile,60000,"Host independently observes phone display off");assertEquals(nonce,new String(Files.readAllBytes(marker.toPath()),StandardCharsets.UTF_8).trim());
            JSONObject before=sample(instrumentation,actual);assertFalse(before.getBoolean("paused"));double start=before.getDouble("time");
            SystemClock.sleep(1400);JSONObject after=sample(instrumentation,actual);double end=after.getDouble("time");
            assertFalse("TV remains playing after phone screen off",after.getBoolean("paused"));assertTrue("Actual decoder time advances while phone screen is off",end>start+0.7);
            JSONObject proof=new JSONObject().put("beforeSeconds",start).put("afterSeconds",end).put("advanceSeconds",end-start).put("actualVideoRequests",fixture.requests.get()).put("continuedAfterPhoneScreenOff",true);
            stage(directory,nonce,"continued",proof);
            await(finish::isFile,120000,"Phone completes actual reconnect and controls");assertEquals(nonce,new String(Files.readAllBytes(finish.toPath()),StandardCharsets.UTF_8).trim());
            assertNull("No pairing secret in final evidence",device.findObject(By.res(packageName,"tv_pair_uri")));
            assertTrue(device.takeScreenshot(new File(directory,"tv-after-phone-screen-off.png")));device.dumpWindowHierarchy(new File(directory,"tv-after-phone-screen-off.xml"));
            stage(directory,nonce,"complete",proof);
        }finally{
            secret.delete();marker.delete();finish.delete();
            if(activity!=null){final Activity closing=activity;instrumentation.runOnMainSync(closing::finish);}instrumentation.removeMonitor(monitor);if(fixture!=null)fixture.close();
        }
    }
    private static void stage(File dir,String nonce,String phase,JSONObject proof)throws Exception{JSONObject state=new JSONObject().put("nonce",nonce).put("phase",phase).put("physicalPhoneVerified",false).put("physicalTvVerified",false);if(proof!=null)state.put("proof",proof);write(new File(dir,"state.json"),state);}
    private static void write(File file,JSONObject value)throws Exception{File temporary=new File(file.getParentFile(),file.getName()+".tmp");Files.write(temporary.toPath(),value.toString().getBytes(StandardCharsets.UTF_8));assertTrue("Atomic fixture marker",temporary.renameTo(file));}
    private static UiObject2 required(UiDevice device,String name,String id){
        UiObject2 value=device.wait(Until.findObject(By.res(name,id)),20000);
        String diagnostic="";
        if(value==null&&"tv_pair_uri".equals(id))diagnostic=" (pairing dialog visible="+(device.findObject(By.res(name,"tv_pair_status"))!=null)+", QR view visible="+(device.findObject(By.res(name,"tv_pair_qr"))!=null)+")";
        // Pairing text remains private even when a CI assertion fails.
        assertNotNull("Native TV view "+id+diagnostic,value);return value;
    }
    private static void await(BooleanSupplier condition,long timeout,String label){long end=SystemClock.uptimeMillis()+timeout;while(SystemClock.uptimeMillis()<end){if(condition.getAsBoolean())return;SystemClock.sleep(100);}fail(label);}
    private static JSONObject sample(Instrumentation instrumentation,Activity activity)throws Exception{
        CompletableFuture<JSONObject> value=new CompletableFuture<>();instrumentation.runOnMainSync(()->{
            WebView browser=activity.findViewById(R.id.web_content);if(browser==null){value.completeExceptionally(new IllegalStateException("No browser"));return;}
            browser.evaluateJavascript("(()=>{const v=document.querySelector('video');return v?JSON.stringify({time:v.currentTime,paused:v.paused,ended:v.ended}):null})()",raw->{try{Object decoded=new org.json.JSONTokener(raw).nextValue();value.complete(new JSONObject((String)decoded));}catch(Exception error){value.completeExceptionally(error);}});
        });return value.get(5,TimeUnit.SECONDS);
    }
    private static final class Fixture implements AutoCloseable {
        final ServerSocket server;final byte[] video;final AtomicInteger requests=new AtomicInteger();volatile boolean closed;
        Fixture(Context context)throws Exception{server=new ServerSocket(0,8,InetAddress.getByName("127.0.0.1"));try(InputStream input=context.getAssets().open("tv-cross-fixture.mp4")){ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] data=new byte[8192];for(int n;(n=input.read(data))>=0;)bytes.write(data,0,n);video=bytes.toByteArray();}}
        String url(){return "http://127.0.0.1:"+server.getLocalPort()+"/owned-cross-fixture.mp4";}
        void start(){Thread listener=new Thread(()->{while(!closed)try{Socket socket=server.accept();Thread worker=new Thread(()->serve(socket),"tv-cross-owned-media");worker.setDaemon(true);worker.start();}catch(Exception error){if(!closed)throw new RuntimeException(error);}},"tv-cross-media-listener");listener.setDaemon(true);listener.start();}
        void serve(Socket socket){try(Socket request=socket){request.setSoTimeout(5000);InputStream input=request.getInputStream();ByteArrayOutputStream header=new ByteArrayOutputStream();int c,matched=0;while(header.size()<16384&&(c=input.read())>=0){header.write(c);matched=c=="\r\n\r\n".charAt(matched)?matched+1:c=='\r'?1:0;if(matched==4)break;}
            String headers=header.toString("US-ASCII");requests.incrementAndGet();int start=0,end=video.length-1;boolean partial=false;java.util.regex.Matcher range=java.util.regex.Pattern.compile("(?im)^Range: bytes=(\\d+)-(\\d*)").matcher(headers);if(range.find()){start=Integer.parseInt(range.group(1));if(!range.group(2).isEmpty())end=Math.min(end,Integer.parseInt(range.group(2)));partial=start<=end;}
            String response="HTTP/1.1 "+(partial?"206 Partial Content":"200 OK")+"\r\nContent-Type: video/mp4\r\nCache-Control: no-store\r\nAccept-Ranges: bytes\r\nConnection: close\r\n"+(partial?"Content-Range: bytes "+start+"-"+end+"/"+video.length+"\r\n":"")+"Content-Length: "+(partial?end-start+1:video.length)+"\r\n\r\n";OutputStream output=request.getOutputStream();output.write(response.getBytes(StandardCharsets.US_ASCII));if(!headers.startsWith("HEAD "))output.write(video,partial?start:0,partial?end-start+1:video.length);output.flush();
        }catch(Exception ignored){/* Only the fixture's current request can end. */}}
        @Override public void close()throws Exception{closed=true;server.close();}
    }
}
