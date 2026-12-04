package black.mouse.home.tv;

import android.bluetooth.BluetoothDevice;
import android.content.Context;
import android.os.Build;
import java.util.Collections;
import java.util.List;

/** API-26-safe facade. The API 28 HID implementation is created only after a runtime guard. */
public final class BluetoothTvRemote implements AutoCloseable {
    public interface Listener { void changed(String state,String name,List<Device> devices); }
    public static final class Device {
        final BluetoothDevice value;
        public final String name;
        Device(BluetoothDevice value) { this.value=value;this.name=label(value); }
    }
    interface Driver extends AutoCloseable {
        void start(); boolean isConnected(); void refresh(); void connect(Device device);
        boolean move(int dx,int dy); boolean scroll(int dy); boolean click();
        boolean key(String key); boolean media(String operation);
        @Override void close();
    }
    private final Context context;
    private final Listener listener;
    private Driver driver;
    public BluetoothTvRemote(Context context,Listener listener){this.context=context.getApplicationContext();this.listener=listener;}
    public void start(){
        if(Build.VERSION.SDK_INT<28){listener.changed("unsupported","",Collections.emptyList());return;}
        // Keep the newer framework class out of all fields, public signatures,
        // constructors and static initializers used on Android 8.0 / 8.1.
        if(driver==null)driver=new BluetoothHidRemoteApi28(context,listener);
        driver.start();
    }
    public boolean isConnected(){return driver!=null&&driver.isConnected();}
    public void refresh(){if(driver!=null)driver.refresh();}
    public void connect(Device device){if(driver!=null)driver.connect(device);}
    public boolean move(int dx,int dy){return driver!=null&&driver.move(dx,dy);}
    public boolean scroll(int dy){return driver!=null&&driver.scroll(dy);}
    public boolean click(){return driver!=null&&driver.click();}
    public boolean key(String key){return driver!=null&&driver.key(key);}
    public boolean media(String operation){return driver!=null&&driver.media(operation);}
    static String label(BluetoothDevice device){
        try{
            String value=device.getName();
            if(value!=null){value=value.replaceAll("[\\p{Cntrl}]","").trim();if(!value.isEmpty())return value.substring(0,Math.min(128,value.length()));}
        }catch(SecurityException ignored){}
        return "Bluetooth";
    }
    @Override public void close(){if(driver!=null){driver.close();driver=null;}}
}
