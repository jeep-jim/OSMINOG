package black.mouse.home.tv;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothHidDevice;
import android.bluetooth.BluetoothHidDeviceAppSdpSettings;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Optional standard mouse/keyboard connection. No event injection or privileged APIs. */
public final class BluetoothTvRemote implements AutoCloseable {
    public interface Listener { void changed(String state,String name,List<Device> devices); }
    public static final class Device {
        final BluetoothDevice value;
        public final String name;
        private Device(BluetoothDevice value) { this.value=value;this.name=label(value); }
    }
    private final Context context;
    private final Listener listener;
    private final Handler main=new Handler(Looper.getMainLooper());
    private BluetoothAdapter adapter;
    private BluetoothHidDevice hid;
    private BluetoothDevice peer;
    private boolean active,registered;
    private int generation;
    private String state="idle";
    public BluetoothTvRemote(Context context,Listener listener){this.context=context.getApplicationContext();this.listener=listener;}

    public void start(){
        close();
        if(Build.VERSION.SDK_INT<28){emit("unsupported");return;}
        if(Build.VERSION.SDK_INT>=31&&context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED){emit("permission");return;}
        active=true;final int ticket=++generation;
        try{
            BluetoothManager manager=context.getSystemService(BluetoothManager.class);
            adapter=manager==null?null:manager.getAdapter();
            if(adapter==null){emit("unsupported");return;}
            if(!adapter.isEnabled()){emit("disabled");return;}
            emit("starting");
            boolean requested=adapter.getProfileProxy(context,new BluetoothProfile.ServiceListener(){
                @Override public void onServiceConnected(int profile,BluetoothProfile proxy){main.post(()->{
                    if(!active||ticket!=generation){if(adapter!=null)adapter.closeProfileProxy(BluetoothProfile.HID_DEVICE,proxy);return;}
                    if(!(proxy instanceof BluetoothHidDevice)){emit("unsupported");return;}
                    hid=(BluetoothHidDevice)proxy;
                    try{
                        BluetoothHidDeviceAppSdpSettings sdp=new BluetoothHidDeviceAppSdpSettings("Mouse TV Remote","Mouse keyboard and air mouse","Mouse",BluetoothHidDevice.SUBCLASS1_COMBO,HidReports.descriptor());
                        if(!hid.registerApp(sdp,null,null,runnable->main.post(runnable),callback(ticket)))emit("unavailable");
                    }catch(SecurityException denied){emit("permission");}catch(RuntimeException error){emit("unavailable");}
                });}
                @Override public void onServiceDisconnected(int profile){main.post(()->{
                    if(!active||ticket!=generation)return;hid=null;registered=false;peer=null;emit("disconnected");
                });}
            },BluetoothProfile.HID_DEVICE);
            if(!requested)emit("unsupported");
            else main.postDelayed(()->{if(active&&ticket==generation&&!registered&&"starting".equals(state))emit("unavailable");},10000);
        }catch(SecurityException denied){emit("permission");}catch(RuntimeException error){emit("unavailable");}
    }

    private BluetoothHidDevice.Callback callback(int ticket){return new BluetoothHidDevice.Callback(){
        private boolean current(){return active&&ticket==generation;}
        @Override public void onAppStatusChanged(BluetoothDevice pluggedDevice,boolean registeredNow){
            if(!current())return;registered=registeredNow;
            if(!registeredNow){peer=null;emit("unavailable");}else emit("ready");
        }
        @Override public void onConnectionStateChanged(BluetoothDevice device,int next){
            if(!current())return;
            if(next==BluetoothProfile.STATE_CONNECTED){peer=device;emit("connected");}
            else if(next==BluetoothProfile.STATE_CONNECTING){emit("connecting");}
            else if(next==BluetoothProfile.STATE_DISCONNECTED){if(peer==null||peer.equals(device))peer=null;emit(registered?"ready":"disconnected");}
        }
        @Override public void onGetReport(BluetoothDevice device,byte type,byte id,int bufferSize){
            if(!current()||hid==null)return;
            try{
                if(type!=BluetoothHidDevice.REPORT_TYPE_INPUT){hid.reportError(device,BluetoothHidDevice.ERROR_RSP_UNSUPPORTED_REQ);return;}
                byte[] report=id==HidReports.KEYBOARD?HidReports.keyboard(0):id==HidReports.MOUSE?HidReports.mouse(0,0,0,0):id==HidReports.CONSUMER?HidReports.consumer(0):null;
                if(report==null)hid.reportError(device,BluetoothHidDevice.ERROR_RSP_INVALID_RPT_ID);
                else hid.replyReport(device,type,id,report);
            }catch(SecurityException denied){emit("permission");}
        }
        @Override public void onSetReport(BluetoothDevice device,byte type,byte id,byte[] data){
            if(!current()||hid==null)return;
            try{hid.reportError(device,BluetoothHidDevice.ERROR_RSP_UNSUPPORTED_REQ);}catch(SecurityException denied){emit("permission");}
        }
        @Override public void onVirtualCableUnplug(BluetoothDevice device){if(!current())return;peer=null;emit("ready");}
    };}

    public boolean isConnected(){return active&&registered&&peer!=null&&hid!=null;}
    public void refresh(){emit(state);}
    public void connect(Device device){
        if(!active||!registered||hid==null){emit("unavailable");return;}
        final int ticket=generation;
        try{
            if(peer!=null&&!peer.equals(device.value))hid.disconnect(peer);
            peer=null;emit("connecting");
            if(!hid.connect(device.value)){emit("unavailable");return;}
            main.postDelayed(()->{if(active&&ticket==generation&&peer==null&&"connecting".equals(state))emit("failed");},12000);
        }catch(SecurityException denied){emit("permission");}catch(RuntimeException error){emit("failed");}
    }
    public boolean move(int dx,int dy){return report(HidReports.MOUSE,HidReports.mouse(0,dx,dy,0));}
    public boolean scroll(int dy){return report(HidReports.MOUSE,HidReports.mouse(0,0,0,-dy));}
    public boolean click(){boolean pressed=report(HidReports.MOUSE,HidReports.mouse(1,0,0,0));boolean released=report(HidReports.MOUSE,HidReports.mouse(0,0,0,0));return pressed&&released;}
    public boolean key(String key){
        int code=HidReports.key(key);if(code==0)return media(key);
        boolean pressed=report(HidReports.KEYBOARD,HidReports.keyboard(code));boolean released=report(HidReports.KEYBOARD,HidReports.keyboard(0));return pressed&&released;
    }
    public boolean media(String operation){
        int code=HidReports.usage(operation);if(code==0)return false;
        boolean pressed=report(HidReports.CONSUMER,HidReports.consumer(code));boolean released=report(HidReports.CONSUMER,HidReports.consumer(0));return pressed&&released;
    }
    private boolean report(int id,byte[] bytes){
        if(!isConnected())return false;
        try{return hid.sendReport(peer,id,bytes);}catch(SecurityException denied){emit("permission");return false;}catch(RuntimeException error){emit("failed");return false;}
    }
    private static String label(BluetoothDevice device){
        try{String value=device.getName();if(value!=null&&!value.trim().isEmpty())return value.replaceAll("[\\p{Cntrl}]","").substring(0,Math.min(128,value.replaceAll("[\\p{Cntrl}]","").length()));}catch(SecurityException ignored){}
        return "Bluetooth";
    }
    private void emit(String next){
        state=next;List<Device> devices=new ArrayList<>();
        if(active&&adapter!=null&&registered)try{for(BluetoothDevice value:adapter.getBondedDevices()){if(devices.size()>=32)break;devices.add(new Device(value));}}catch(SecurityException ignored){}
        listener.changed(next,peer==null?"":label(peer),Collections.unmodifiableList(devices));
    }
    @Override public void close(){
        // Let already-posted service callbacks run their generation guard so
        // they can release a proxy delivered after the screen was closed.
        active=false;++generation;
        if(hid!=null){
            try{if(peer!=null){hid.sendReport(peer,HidReports.KEYBOARD,HidReports.keyboard(0));hid.sendReport(peer,HidReports.MOUSE,HidReports.mouse(0,0,0,0));hid.disconnect(peer);}if(registered)hid.unregisterApp();}catch(RuntimeException ignored){}
            try{if(adapter!=null)adapter.closeProfileProxy(BluetoothProfile.HID_DEVICE,hid);}catch(RuntimeException ignored){}
        }
        hid=null;peer=null;registered=false;
    }
}
