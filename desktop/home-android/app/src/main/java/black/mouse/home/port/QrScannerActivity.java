package black.mouse.home.port;

import black.mouse.home.R;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.hardware.Camera;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.HybridBinarizer;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A visible, local-only scanner. Frames are neither stored nor sent anywhere. */
@SuppressWarnings("deprecation")
public final class QrScannerActivity extends Activity implements SurfaceHolder.Callback {
    static final String RESULT_QR="mouse_port_qr";
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService decoder=Executors.newSingleThreadExecutor();
    private SurfaceView preview;
    private TextView hint;
    private Camera camera;
    private boolean visible,surfaceReady,finished;
    private long generation;
    private int frameWidth,frameHeight;

    @Override protected void attachBaseContext(android.content.Context base) { super.attachBaseContext(PortContext.wrap(base)); }

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE|WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.rgb(18,24,28));getWindow().setNavigationBarColor(Color.rgb(18,24,28));
        getWindow().getDecorView().setSystemUiVisibility(getWindow().getDecorView().getSystemUiVisibility()
                & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(18,24,28));
        root.setPadding(dp(20),dp(22),dp(20),dp(20));setContentView(root);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            root.setPadding(dp(20)+insets.getSystemWindowInsetLeft(),dp(14)+insets.getSystemWindowInsetTop(),
                    dp(20)+insets.getSystemWindowInsetRight(),dp(14)+insets.getSystemWindowInsetBottom());return insets;
        });root.requestApplyInsets();
        TextView title=text(getString(R.string.port_scan_qr),24);root.addView(title);
        hint=text(getString(R.string.port_scanner_hint),16);hint.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);root.addView(hint);
        FrameLayout frame=new FrameLayout(this);LinearLayout.LayoutParams frameLayout=new LinearLayout.LayoutParams(-1,0,1f);
        frameLayout.topMargin=dp(14);frameLayout.bottomMargin=dp(14);root.addView(frame,frameLayout);
        preview=new SurfaceView(this);preview.getHolder().addCallback(this);frame.addView(preview,new FrameLayout.LayoutParams(-1,-1));
        frame.addView(new FrameGuide(),new FrameLayout.LayoutParams(-1,-1));
        root.addView(text(getString(R.string.port_scanner_privacy),13));
        Button cancel=new Button(this);cancel.setText(getString(R.string.port_cancel));cancel.setAllCaps(false);cancel.setMinHeight(dp(52));
        cancel.setOnClickListener(v->finish());root.addView(cancel,new LinearLayout.LayoutParams(-1,-2));
    }
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private TextView text(String value,int size){
        TextView text=new TextView(this);text.setText(value);text.setTextColor(Color.WHITE);text.setTextSize(size);
        text.setPadding(0,dp(6),0,dp(6));text.setGravity(Gravity.CENTER_HORIZONTAL);return text;
    }
    @Override public void onResume(){super.onResume();visible=true;openCamera();}
    @Override public void onPause(){visible=false;closeCamera();super.onPause();}
    @Override public void onDestroy(){closeCamera();decoder.shutdownNow();super.onDestroy();}
    @Override public void surfaceCreated(SurfaceHolder holder){surfaceReady=true;openCamera();}
    @Override public void surfaceChanged(SurfaceHolder holder,int format,int width,int height){}
    @Override public void surfaceDestroyed(SurfaceHolder holder){surfaceReady=false;closeCamera();}

    private void openCamera(){
        if(!visible||!surfaceReady||camera!=null||finished)return;
        if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){hint.setText(R.string.port_camera_permission_help);return;}
        Camera selected=null;
        try{
            int id=-1;Camera.CameraInfo info=new Camera.CameraInfo();
            for(int i=0;i<Camera.getNumberOfCameras();i++){
                Camera.getCameraInfo(i,info);if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK){id=i;break;}
            }
            if(id<0)throw new IllegalStateException("Camera unavailable");
            selected=Camera.open(id);Camera.Parameters parameters=selected.getParameters();
            Camera.Size best=null;long score=Long.MAX_VALUE;
            for(Camera.Size size:parameters.getSupportedPreviewSizes()){
                // Bound decode work while favoring a useful scanning resolution.
                if(size.width>1920||size.height>1080)continue;
                long distance=Math.abs((long)size.width*size.height-1280L*720);
                if(distance<score){best=size;score=distance;}
            }
            if(best==null)best=parameters.getPreviewSize();
            frameWidth=best.width;frameHeight=best.height;
            parameters.setPreviewSize(frameWidth,frameHeight);
            parameters.setPreviewFormat(android.graphics.ImageFormat.NV21);
            List<String> modes=parameters.getSupportedFocusModes();
            if(modes!=null&&modes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
                parameters.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            selected.setParameters(parameters);
            int rotation=getWindowManager().getDefaultDisplay().getRotation();
            int degrees=rotation==Surface.ROTATION_90?90:rotation==Surface.ROTATION_180?180:rotation==Surface.ROTATION_270?270:0;
            selected.setDisplayOrientation((info.orientation-degrees+360)%360);
            selected.setPreviewDisplay(preview.getHolder());
            camera=selected;generation++;selected.startPreview();hint.setText(R.string.port_scanner_hint);nextFrame(generation);
        }catch(Exception error){
            if(selected!=null&&selected!=camera)try{selected.release();}catch(Exception ignored){}
            closeCamera();hint.setText(R.string.port_camera_unavailable);
        }
    }
    private void nextFrame(long ticket){
        if(!visible||camera==null||finished||ticket!=generation)return;
        try{camera.setOneShotPreviewCallback((bytes,source)->{
            if(!visible||source!=camera||finished||ticket!=generation)return;
            final int width=frameWidth,height=frameHeight;
            if(bytes==null||bytes.length<(long)width*height){main.postDelayed(()->nextFrame(ticket),120);return;}
            final byte[] frame=bytes.clone();
            decoder.execute(()->decode(frame,width,height,ticket));
        });}catch(Exception error){hint.setText(R.string.port_camera_unavailable);closeCamera();}
    }
    private void decode(byte[] frame,int width,int height,long ticket){
        String link=null;boolean invalid=false;
        MultiFormatReader reader=new MultiFormatReader();
        try{
            Map<DecodeHintType,Object> hints=new EnumMap<>(DecodeHintType.class);
            hints.put(DecodeHintType.POSSIBLE_FORMATS,Collections.singletonList(BarcodeFormat.QR_CODE));
            hints.put(DecodeHintType.TRY_HARDER,Boolean.TRUE);
            reader.setHints(hints);
            PlanarYUVLuminanceSource source=new PlanarYUVLuminanceSource(frame,width,height,0,0,width,height,false);
            Result result=reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(source)));
            if(result!=null){
                try{LanEndpoint.parseQr(result.getText());link=result.getText();}
                catch(Exception error){invalid=true;}
            }
        }catch(Exception ignored){}
        finally{reader.reset();java.util.Arrays.fill(frame,(byte)0);}
        final String accepted=link;final boolean badQr=invalid;
        main.post(()->{
            if(!visible||finished||ticket!=generation)return;
            if(accepted!=null){finished=true;closeCamera();setResult(RESULT_OK,new Intent().putExtra(RESULT_QR,accepted));finish();return;}
            if(badQr)hint.setText(R.string.port_invalid_qr);
            main.postDelayed(()->nextFrame(ticket),120);
        });
    }
    private void closeCamera(){
        generation++;main.removeCallbacksAndMessages(null);Camera old=camera;camera=null;
        if(old!=null){try{old.setOneShotPreviewCallback(null);old.stopPreview();}catch(Exception ignored){}try{old.release();}catch(Exception ignored){}}
    }
    private final class FrameGuide extends View {
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        FrameGuide(){super(QrScannerActivity.this);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);}
        @Override protected void onDraw(Canvas canvas){
            super.onDraw(canvas);float size=Math.min(getWidth(),getHeight())*.76f;
            float left=(getWidth()-size)/2,top=(getHeight()-size)/2,right=left+size,bottom=top+size;
            paint.setStyle(Paint.Style.FILL);paint.setColor(0x55000000);
            canvas.drawRect(0,0,getWidth(),top,paint);canvas.drawRect(0,bottom,getWidth(),getHeight(),paint);
            canvas.drawRect(0,top,left,bottom,paint);canvas.drawRect(right,top,getWidth(),bottom,paint);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(3));paint.setColor(Color.rgb(112,216,174));
            canvas.drawRoundRect(left,top,right,bottom,dp(16),dp(16),paint);
        }
    }
}
