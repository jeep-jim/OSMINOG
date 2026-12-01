package black.mouse.home.port;

import black.mouse.home.R;

import android.app.Activity;
import android.content.Intent;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.DisplayMetrics;
import android.view.Surface;
import android.view.WindowManager;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

/** One visible Android permission token; pause never tears down the paired channel. */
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
    private int width,height,density,physicalWidth,physicalHeight;
    private volatile boolean remoteReady=false,paused=false;
    private final ScreenEpoch epochs=new ScreenEpoch();
    private boolean draining=false,configSent=false,waitingKey=true;
    private long sequence;
    private byte[] lastConfig;
    private final Runnable readyTimeout=this::timeout;
    private final MediaProjection.Callback callback=new MediaProjection.Callback(){@Override public void onStop(){service.captureEnded(ScreenCapture.this,true,service.getString(R.string.port_projection_revoked));}};
    ScreenCapture(PortService service,PortService.Session owner){this.service=service;this.owner=owner;}
    private void timeout(){if(closed.get()||remoteReady)return;pause();service.status=service.getString(R.string.port_receiver_not_ready);service.screenState("paused");service.refreshControl();service.changed();}
    private void observeLock(){if(closed.get())return;long token=epochs.observeLock(service.locked());if(token!=ScreenEpoch.NONE)service.captureLockObserved(this,token);}
    boolean screenReady(){observeLock();return !closed.get()&&!paused&&remoteReady&&epochs.active();}
    boolean generationIs(long value){observeLock();return !closed.get()&&!paused&&epochs.valid(value);}
    boolean matches(int encodedWidth,int encodedHeight,int screenWidth,int screenHeight){return screenReady()&&width==encodedWidth&&height==encodedHeight&&physicalWidth==screenWidth&&physicalHeight==screenHeight;}
    @SuppressWarnings("deprecation") boolean sameDisplay(){DisplayMetrics metrics=new DisplayMetrics();service.getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);return physicalWidth==metrics.widthPixels&&physicalHeight==metrics.heightPixels;}
    @SuppressWarnings("deprecation") void start(int result,Intent permission)throws Exception{
        Wire.need(result==Activity.RESULT_OK&&permission!=null&&service.active==owner&&owner.ready&&!owner.closed.get(),"Screen permission unavailable");
        worker.start();handler=new Handler(worker.getLooper());
        DisplayMetrics metrics=new DisplayMetrics();service.getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
        physicalWidth=metrics.widthPixels;physicalHeight=metrics.heightPixels;int longest=Math.max(physicalWidth,physicalHeight);double scale=Math.min(1.0,1080.0/Math.max(1,longest));
        width=Math.max(2,((int)Math.round(physicalWidth*scale))&~1);height=Math.max(2,((int)Math.round(physicalHeight*scale))&~1);density=metrics.densityDpi;
        MediaFormat format=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,width,height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE,4000000);format.setInteger(MediaFormat.KEY_FRAME_RATE,30);format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
        codec=MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        for(MediaCodecInfo.CodecProfileLevel profile:codec.getCodecInfo().getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).profileLevels)if(profile.profile==MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline){format.setInteger(MediaFormat.KEY_PROFILE,MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);break;}
        codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);surface=codec.createInputSurface();codec.start();
        projection=service.getSystemService(MediaProjectionManager.class).getMediaProjection(result,permission);
        Wire.need(projection!=null,"Screen permission unavailable");projection.registerCallback(callback,service.main);
        prepare(epochs.current());
    }
    private void prepare(long expected){if(closed.get())return;
        long next=epochs.prepare(expected,()->{remoteReady=false;paused=false;sequence=0;configSent=false;waitingKey=true;});if(next==ScreenEpoch.NONE)return;
        service.sendScreen(this,next,Wire.obj("type","screen-config","width",width,"height",height,"codec","h264"));service.main.removeCallbacks(readyTimeout);service.main.postDelayed(readyTimeout,30000);service.main.post(service::refreshControl);
    }
    void ready(){if(closed.get()||remoteReady||paused||handler==null)return;final long requested=epochs.current();
        handler.post(()->{if(!generationIs(requested)||paused||remoteReady||service.active!=owner||!owner.ready||service.locked())return;
            try{if(display==null)display=projection.createVirtualDisplay(service.getString(R.string.port_app_name),width,height,density,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,surface,null,handler);
                remoteReady=true;service.main.removeCallbacks(readyTimeout);if(lastConfig!=null)emitConfig();Bundle params=new Bundle();params.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME,0);codec.setParameters(params);
                if(!draining){draining=true;handler.post(this::drain);}service.main.post(()->{if(generationIs(requested))service.captureReady(this);});
            }catch(Exception error){service.captureEnded(this,true,service.getString(R.string.port_projection_start_denied));}
        });
    }
    private void pauseState(){paused=true;remoteReady=false;service.main.removeCallbacks(readyTimeout);service.cancelInput("locked");service.refreshControl();}
    void pause(){epochs.pause(this::pauseState);}
    boolean acknowledgeLock(long token,Runnable publish){return !closed.get()&&epochs.acknowledgePause(token,()->{pauseState();publish.run();});}
    @SuppressWarnings("deprecation") void resume(){if(closed.get()||handler==null||service.locked()||screenReady())return;service.cancelInput("screen-changed");final long expected=epochs.current();
        handler.post(()->{if(closed.get()||service.locked())return;DisplayMetrics metrics=new DisplayMetrics();service.getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(metrics);
            if(metrics.widthPixels!=physicalWidth||metrics.heightPixels!=physicalHeight){service.captureEnded(this,true,service.getString(R.string.port_rotation_needs_permission));return;}prepare(expected);
        });
    }
    private void drain(){if(closed.get()||service.active!=owner||!owner.ready||owner.closed.get()){draining=false;return;}MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        try{
            for(int count=0;count<8&&!closed.get();count++){
                int index=codec.dequeueOutputBuffer(info,count==0?1000:0);if(index==MediaCodec.INFO_TRY_AGAIN_LATER)break;
                if(index==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){MediaFormat format=codec.getOutputFormat();byte[] first=csd(format,"csd-0"),second=csd(format,"csd-1");if(first.length+second.length>0)config(SecurePeer.concat(first,second));}
                if(index>=0){try{if(info.size>0){Wire.need(info.size<=ScreenFrames.MAX_FRAME_BYTES,"Screen frame is too large");ByteBuffer output=codec.getOutputBuffer(index);Wire.need(output!=null,"Missing encoder output");output.position(info.offset);output.limit(info.offset+info.size);byte[] bytes=new byte[info.size];output.get(bytes);
                    boolean config=(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)!=0,key=(info.flags&MediaCodec.BUFFER_FLAG_KEY_FRAME)!=0;
                    if(config)config(bytes);else if(screenReady()&&configSent&&(!waitingKey||key)){waitingKey=false;final long current=epochs.current();ScreenFrames.emit(bytes,++sequence,Math.max(0,info.presentationTimeUs),key,false,value->service.sendScreen(this,current,value));}
                }}finally{codec.releaseOutputBuffer(index,false);}}
            }
            if(!closed.get())handler.postDelayed(this::drain,5);
        }catch(Exception error){draining=false;if(!closed.get())service.captureEnded(this,true,service.getString(R.string.port_screen_transfer_interrupted));}
    }
    private static byte[] csd(MediaFormat format,String key){ByteBuffer original=format.getByteBuffer(key);if(original==null)return new byte[0];ByteBuffer buffer=original.duplicate();Wire.need(buffer.remaining()<=ScreenFrames.MAX_FRAME_BYTES,"Codec configuration is too large");byte[] bytes=new byte[buffer.remaining()];buffer.get(bytes);return bytes;}
    private void config(byte[] bytes){if(Arrays.equals(lastConfig,bytes)){if(!configSent&&screenReady())emitConfig();return;}lastConfig=bytes;configSent=false;if(screenReady())emitConfig();}
    private void emitConfig(){if(lastConfig==null||!screenReady())return;final long current=epochs.current();ScreenFrames.emit(lastConfig,++sequence,0,false,true,value->service.sendScreen(this,current,value));configSent=true;waitingKey=true;}
    @Override public void close(){if(!closed.compareAndSet(false,true))return;remoteReady=false;epochs.close();service.main.removeCallbacks(readyTimeout);
        Runnable release=()->{if(display!=null){display.release();display=null;}if(projection!=null){projection.unregisterCallback(callback);projection.stop();projection=null;}if(codec!=null){try{codec.stop();}catch(Exception ignored){}codec.release();codec=null;}if(surface!=null){surface.release();surface=null;}lastConfig=null;worker.quitSafely();};
        if(handler!=null)handler.post(release);else release.run();
    }
}
