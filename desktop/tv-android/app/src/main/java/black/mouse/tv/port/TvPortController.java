package black.mouse.tv.port;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import black.mouse.tv.R;
import black.mouse.tvlink.TvEndpoint;
import black.mouse.tvlink.TvServer;
import black.mouse.tvlink.Wire;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;
import java.net.Inet4Address;
import java.util.Collections;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** Local TV approval and NSD adapter. Receiver lifetime follows the visible app. */
public final class TvPortController implements AutoCloseable {
    public interface Host {
        Map<String,Object> state();
        void command(Map<String,Object> command,BooleanSupplier valid,Consumer<Map<String,Object>> reply);
        void controlConnection(boolean connected);
    }
    private final Activity activity;private final Host host;private final boolean russian;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final TvPairStore store;private final NsdManager nsd;
    private TvServer server;private NsdManager.RegistrationListener registration;
    private AlertDialog pairingDialog,approvalDialog,forgetDialog;private TextView connectionStatus;
    private Runnable expiry;private boolean visible,closed;private String connection="";
    private long generation;private TvServer.Approval currentApproval;private String locallyApprovedPairId;
    public TvPortController(Activity activity,Host host){this.activity=activity;this.host=host;russian=activity.getResources().getConfiguration().getLocales().get(0).getLanguage().equals("ru");store=new TvPairStore(activity);nsd=(NsdManager)activity.getSystemService(Context.NSD_SERVICE);}
    private String say(String ru,String en){return russian?ru:en;}
    private int dp(int value){return Math.round(value*activity.getResources().getDisplayMetrics().density);}
    public void start(){
        if(closed||server!=null)return;visible=true;
        final long receiverGeneration=++generation;
        try {
            server=new TvServer(store.deviceId(),"Mouse TV",store,new TvServer.Listener(){
                @Override public void onApproval(TvServer.Approval approval){main.post(()->{if(generation==receiverGeneration)showApproval(approval);else approval.reject();});}
                @Override public void onApprovalEnded(TvServer.Approval approval){main.post(()->{if(currentApproval==approval&&approvalDialog!=null){approvalDialog.dismiss();approvalDialog=null;currentApproval=null;}});}
                @Override public void onConnection(String label,boolean connected){}
                @Override public void onConnection(String pairId,String label,boolean connected){main.post(()->{
                    if(!visible||generation!=receiverGeneration)return;connection=connected?say("Подключено: ","Connected: ")+label:say("Пульт отключён. Просмотр продолжается.","Remote disconnected. Playback continues.");
                    if(connectionStatus!=null)connectionStatus.setText(connection);
                    // A remembered network peer cannot dismiss the owner's local
                    // approval or revoke window by reconnecting. Only completion
                    // of an explicit local approval closes its pairing screen.
                    if(connected&&pairId.equals(locallyApprovedPairId)){
                        locallyApprovedPairId=null;
                        if(forgetDialog==null||!forgetDialog.isShowing())dismissPairing();
                        if(approvalDialog!=null){approvalDialog.dismiss();approvalDialog=null;}
                    }
                    host.controlConnection(connected);
                });}
                @Override public void onCommand(Map<String,Object> command,BooleanSupplier valid,Consumer<Map<String,Object>> reply){main.post(()->{
                    if(!visible||closed||generation!=receiverGeneration||!valid.getAsBoolean()){reply.accept(Wire.obj("status","error","code","controller-disconnected","state",host.state()));return;}
                    // A known remote cannot press the local trust/revoke dialogs.
                    if(localTrustDialogVisible()){reply.accept(Wire.obj("status","error","code","local-approval-pending","state",host.state()));return;}
                    host.command(command,valid,reply);
                });}
            });server.publishState(host.state());register();
        }catch(Exception error){server=null;connection=say("Приёмник ТВ недоступен. Открой Mouse TV снова.","TV receiver unavailable. Open Mouse TV again.");}
    }
    private void register(){
        if(nsd==null||server==null)return;NsdServiceInfo info=new NsdServiceInfo();info.setServiceName("Mouse TV");info.setServiceType("_mousetv._tcp.");info.setPort(server.port());info.setAttribute("v","1");info.setAttribute("id",server.deviceId());info.setAttribute("name","Mouse TV");
        registration=new NsdManager.RegistrationListener(){
            @Override public void onServiceRegistered(NsdServiceInfo service){}
            @Override public void onRegistrationFailed(NsdServiceInfo service,int code){}
            @Override public void onServiceUnregistered(NsdServiceInfo service){}
            @Override public void onUnregistrationFailed(NsdServiceInfo service,int code){}
        };
        try{nsd.registerService(info,NsdManager.PROTOCOL_DNS_SD,registration);}catch(RuntimeException unavailable){registration=null;}
    }
    public void publishState(Map<String,Object> state){TvServer receiver=server;if(receiver!=null)receiver.publishState(state);}
    public void show(){
        if(!visible||closed)return;dismissPairing();
        LinearLayout body=new LinearLayout(activity);body.setOrientation(LinearLayout.VERTICAL);body.setGravity(Gravity.CENTER_HORIZONTAL);body.setPadding(dp(20),dp(12),dp(20),dp(12));
        connectionStatus=new TextView(activity);connectionStatus.setId(R.id.tv_pair_status);connectionStatus.setText(connection.isEmpty()?say("В Mouse на телефоне открой «Телевизор», отсканируй QR и подтверди подключение здесь.","Open TV in Mouse on your phone, scan the QR, then approve here."):connection);connectionStatus.setTextSize(18);connectionStatus.setPadding(0,0,0,dp(10));body.addView(connectionStatus);
        String address=localAddress();TvServer receiver=server;
        if(receiver!=null&&address!=null){
            try {
                TvServer.Pairing pairing=receiver.createPairing(address);ImageView qr=new ImageView(activity);qr.setId(R.id.tv_pair_qr);qr.setContentDescription(say("QR подключения к Mouse TV","Mouse TV pairing QR"));qr.setImageBitmap(qr(pairing.endpoint.toQr()));body.addView(qr,new LinearLayout.LayoutParams(dp(230),dp(230)));
                TextView code=new TextView(activity);code.setId(R.id.tv_pair_uri);code.setText(pairing.endpoint.toQr());code.setTextSize(11);code.setTextIsSelectable(true);code.setPadding(0,dp(6),0,dp(4));body.addView(code,new LinearLayout.LayoutParams(dp(540),-2));
                TextView hint=new TextView(activity);hint.setText(say("QR действует 5 минут. Код содержит ключ доступа — не публикуй его.","QR expires in 5 minutes. The code contains an access key; keep it private."));hint.setTextSize(14);body.addView(hint);
                expiry=()->{if(pairingDialog!=null&&pairingDialog.isShowing()){receiver.cancelPairing();code.setText(say("Код истёк. Закрой и снова открой подключение.","Code expired. Close and reopen pairing."));qr.setImageDrawable(null);}};main.postDelayed(expiry,300000);
            }catch(Exception unavailable){connectionStatus.setText(say("Не удалось создать QR. Повтори подключение.","Could not create QR. Try pairing again."));}
        }else connectionStatus.setText(say("Подключи ТВ к домашней сети и снова открой этот экран.","Connect the TV to your local network and reopen this screen."));
        LinearLayout actions=new LinearLayout(activity);actions.setGravity(Gravity.CENTER);
        Button disconnect=new Button(activity);disconnect.setId(R.id.tv_pair_disconnect);disconnect.setText(say("Отключить пульт","Disconnect remote"));disconnect.setOnClickListener(v->{if(server!=null)server.disconnect();});actions.addView(disconnect);
        Button forget=new Button(activity);forget.setId(R.id.tv_pair_forget);forget.setText(say("Забыть устройства","Forget devices"));forget.setOnClickListener(v->{
            if(forgetDialog!=null)forgetDialog.dismiss();forgetDialog=new AlertDialog.Builder(activity).setTitle(say("Забыть все пульты?","Forget all remotes?"))
                .setMessage(say("Просмотр продолжится. Для управления понадобится новый QR.","Playback continues. A new QR will be needed to control this TV."))
                .setPositiveButton(say("Забыть","Forget"),(dialog,which)->{try{if(server!=null)server.revokeAll();else store.clear();if(connectionStatus!=null)connectionStatus.setText(say("Устройства забыты","Devices forgotten"));}catch(Exception error){if(connectionStatus!=null)connectionStatus.setText(say("Не удалось удалить подключение","Could not remove pairing"));}})
                .setNegativeButton(say("Отмена","Cancel"),null).create();forgetDialog.setOnDismissListener(dialog->forgetDialog=null);forgetDialog.show();forgetDialog.getButton(AlertDialog.BUTTON_NEGATIVE).requestFocus();});actions.addView(forget);body.addView(actions);
        pairingDialog=new AlertDialog.Builder(activity).setTitle(say("Подключить телефон","Connect phone")).setView(body).setNegativeButton(say("Закрыть","Close"),null).create();
        pairingDialog.setOnDismissListener(dialog->{if(expiry!=null){main.removeCallbacks(expiry);expiry=null;}if(server!=null)server.cancelPairing();pairingDialog=null;connectionStatus=null;});pairingDialog.show();
    }
    private void showApproval(TvServer.Approval request){
        if(!visible||closed||server==null||pairingDialog==null){request.reject();return;}
        if(approvalDialog!=null)approvalDialog.dismiss();
        currentApproval=request;
        approvalDialog=new AlertDialog.Builder(activity).setTitle(say("Разрешить управление Mouse TV?","Allow Mouse TV control?"))
                .setMessage(request.label+"\n\n"+say("Устройство сможет открывать ссылки и управлять Mouse TV. Подтверди кнопкой на пульте телевизора.","This device can open links and control Mouse TV. Confirm with the TV's local remote."))
                .setPositiveButton(say("Разрешить","Allow"),(dialog,which)->{locallyApprovedPairId=request.pairId;request.approve();})
                .setNegativeButton(say("Отклонить","Reject"),(dialog,which)->request.reject()).create();
        approvalDialog.setOnCancelListener(dialog->request.reject());approvalDialog.setOnDismissListener(dialog->{approvalDialog=null;if(currentApproval==request)currentApproval=null;});approvalDialog.show();
        approvalDialog.getButton(AlertDialog.BUTTON_POSITIVE).setId(R.id.tv_pair_approve);
        approvalDialog.getButton(AlertDialog.BUTTON_NEGATIVE).setId(R.id.tv_pair_reject);
        approvalDialog.getButton(AlertDialog.BUTTON_NEGATIVE).requestFocus();
    }
    private Bitmap qr(String value) throws Exception {
        BitMatrix matrix=new MultiFormatWriter().encode(value,BarcodeFormat.QR_CODE,460,460,Collections.singletonMap(EncodeHintType.MARGIN,2));
        int[] pixels=new int[460*460];for(int y=0;y<460;y++)for(int x=0;x<460;x++)pixels[y*460+x]=matrix.get(x,y)?Color.BLACK:Color.WHITE;
        return Bitmap.createBitmap(pixels,460,460,Bitmap.Config.ARGB_8888);
    }
    private String localAddress(){
        try{ConnectivityManager manager=(ConnectivityManager)activity.getSystemService(Context.CONNECTIVITY_SERVICE);LinkProperties links=manager.getLinkProperties(manager.getActiveNetwork());if(links==null)return null;for(LinkAddress address:links.getLinkAddresses())if(address.getAddress() instanceof Inet4Address&&TvEndpoint.privateIPv4(address.getAddress().getHostAddress()))return address.getAddress().getHostAddress();}catch(RuntimeException ignored){}return null;
    }
    private boolean localTrustDialogVisible(){return (approvalDialog!=null&&approvalDialog.isShowing())||(forgetDialog!=null&&forgetDialog.isShowing())||(pairingDialog!=null&&pairingDialog.isShowing());}
    private void dismissPairing(){if(forgetDialog!=null){forgetDialog.dismiss();forgetDialog=null;}if(pairingDialog!=null)pairingDialog.dismiss();}
    public void stop(){
        visible=false;generation++;dismissPairing();if(approvalDialog!=null){approvalDialog.cancel();approvalDialog=null;}currentApproval=null;locallyApprovedPairId=null;
        if(expiry!=null){main.removeCallbacks(expiry);expiry=null;}
        if(registration!=null&&nsd!=null)try{nsd.unregisterService(registration);}catch(RuntimeException ignored){}registration=null;
        TvServer old=server;server=null;if(old!=null)old.close();connection="";host.controlConnection(false);
    }
    @Override public void close(){closed=true;stop();}
}
