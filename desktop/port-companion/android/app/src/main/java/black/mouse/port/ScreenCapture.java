package black.mouse.port;

import android.app.Activity;
import android.content.Intent;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.DisplayMetrics;
import android.view.Surface;
import android.view.WindowManager;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

/** Android's visible projection consent supplies every capture token, exactly once. */
final class ScreenCapture implements AutoCloseable {
    private final PortService service;
    final PortService.Session owner;
    private final AtomicBoolean closed=new AtomicBoolean();
    private final HandlerThread worker=new HandlerThread("PortScreenEncoder");
    private Handler handler;
    private MediaProjection projection;
    private MediaCodec codec;
    private Surface surface;
    private VirtualDisplay display;
    private int width,height,density;
    private boolean remoteReady;
    private long sequence;
    private byte[] lastConfig;
    private final Runnable readyTimeout=()->stop("Mouse не подтвердил готовность экрана. Подключитесь снова.");
    private final MediaProjection.Callback callback=new MediaProjection.Callback(){@Override public void onStop(){stop("Трансляция остановлена на телефоне.");}};
    ScreenCapture(PortService service,PortService.Session owner){this.service=service;this.owner=owner;}
    @SuppressWarnings("deprecation") void start(int result,Intent permission)throws Exception{
        Wire.need(result==Activity.RESULT_OK&&permission!=null&&service.active==owner&&owner.ready&&!owner.closed.get(),"Screen permission unavailable");
        worker.start();handler=new Handler(worker.getLooper());
        DisplayMetrics metrics=new DisplayMetrics();service.getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
        int longest=Math.max(metrics.widthPixels,metrics.heightPixels);double scale=Math.min(1.0,1080.0/Math.max(1,longest));
        width=Math.max(2,((int)Math.round(metrics.widthPixels*scale))&~1);height=Math.max(2,((int)Math.round(metrics.heightPixels*scale))&~1);density=metrics.densityDpi;
        MediaFormat format=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,width,height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE,4000000);format.setInteger(MediaFormat.KEY_FRAME_RATE,30);format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
        codec=MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        for(MediaCodecInfo.CodecProfileLevel profile:codec.getCodecInfo().getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).profileLevels)if(profile.profile==MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline){format.setInteger(MediaFormat.KEY_PROFILE,MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);break;}
        codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);surface=codec.createInputSurface();codec.start();
        projection=service.getSystemService(MediaProjectionManager.class).getMediaProjection(result,permission);
        Wire.need(projection!=null,"Screen permission unavailable");projection.registerCallback(callback,service.main);
        service.sendScreen(owner,Wire.obj("type","screen-config","width",width,"height",height,"codec","h264"));
        service.main.postDelayed(readyTimeout,30000);
    }
    void ready(){
        if(closed.get()||remoteReady||service.active!=owner||!owner.ready)return;
        remoteReady=true;service.main.removeCallbacks(readyTimeout);
        try{display=projection.createVirtualDisplay("Port · Mouse",width,height,density,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,surface,null,handler);handler.post(this::drain);service.status="Экран передаётся на выбранный Mac. Остановить можно здесь или в системном индикаторе.";service.changed();}
        catch(Exception error){stop("Android не разрешил начать трансляцию. Разрешите показ экрана ещё раз.");}
    }
    private void drain(){
        MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        try{
            while(!closed.get()&&service.active==owner&&owner.ready&&!owner.closed.get()){
                int index=codec.dequeueOutputBuffer(info,10000);
                if(index==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                    MediaFormat outputFormat=codec.getOutputFormat();byte[] first=csd(outputFormat,"csd-0"),second=csd(outputFormat,"csd-1");
                    if(first.length+second.length>0)config(SecurePeer.concat(first,second));
                }
                if(index>=0){try{
                    if(info.size>0){Wire.need(info.size<=ScreenFrames.MAX_FRAME_BYTES,"Screen frame is too large");ByteBuffer output=codec.getOutputBuffer(index);Wire.need(output!=null,"Missing encoder output");output.position(info.offset);output.limit(info.offset+info.size);byte[] bytes=new byte[info.size];output.get(bytes);
                        boolean config=(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)!=0,key=(info.flags&MediaCodec.BUFFER_FLAG_KEY_FRAME)!=0;
                        if(config)config(bytes);else ScreenFrames.emit(bytes,++sequence,Math.max(0,info.presentationTimeUs),key,false,value->service.sendScreen(owner,value));
                    }
                }finally{codec.releaseOutputBuffer(index,false);}}
            }
        }catch(Exception error){if(!closed.get())stop("Передача экрана прервана. Подключитесь снова и разрешите трансляцию.");}
    }
    private static byte[] csd(MediaFormat format,String key){ByteBuffer original=format.getByteBuffer(key);if(original==null)return new byte[0];ByteBuffer buffer=original.duplicate();Wire.need(buffer.remaining()<=ScreenFrames.MAX_FRAME_BYTES,"Codec configuration is too large");byte[] bytes=new byte[buffer.remaining()];buffer.get(bytes);return bytes;}
    private void config(byte[] bytes){if(Arrays.equals(lastConfig,bytes))return;ScreenFrames.emit(bytes,++sequence,0,false,true,value->service.sendScreen(owner,value));lastConfig=bytes;}
    private void stop(String why){service.main.post(()->{if(service.capture==this)service.stopScreen(why);});}
    @Override public void close(){
        if(!closed.compareAndSet(false,true))return;
        service.main.removeCallbacks(readyTimeout);
        // Serialize teardown after the encoder loop leaves dequeueOutputBuffer.
        Runnable release=()->{
            if(display!=null){display.release();display=null;}
            if(projection!=null){projection.unregisterCallback(callback);projection.stop();projection=null;}
            if(codec!=null){try{codec.stop();}catch(Exception ignored){}codec.release();codec=null;}
            if(surface!=null){surface.release();surface=null;}
            lastConfig=null;
            worker.quitSafely();
        };
        if(handler!=null)handler.post(release);else release.run();
    }
}
