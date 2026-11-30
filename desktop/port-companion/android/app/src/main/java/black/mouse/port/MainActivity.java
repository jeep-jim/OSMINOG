package black.mouse.port;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.projection.MediaProjectionManager;
import android.media.projection.MediaProjectionConfig;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ImageView;
import android.view.Gravity;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import java.net.URI;
import java.util.Map;
import java.util.UUID;

/** Visible SAS and permission consent, never an invisible ADB permission grant. */
public final class MainActivity extends Activity implements PortService.Observer {
    private static final int PHONE=10,NOTIFICATIONS=11,SEND_FILE=12,DESTINATION=13,SCREEN=14;
    PortService service;boolean bound=false,rendering=false;
    LinearLayout advanced,controlBox,restrictedHelp;TextView screenHint,controlHint;boolean dark;
    TextView state,code,detail;Button approve,reject,clipboard,file,text,disconnect,screen;
    Switch notifications,calls,clipboardSharing,autoLinks,remoteControl,keepAwake;
    AlertDialog inboundDialog;
    java.util.function.Consumer<Uri> destination;long selectedFileEpoch=-1;
    LanEndpoint pendingEndpoint;
    PortService.Session screenOwner;
    private final ServiceConnection connection=new ServiceConnection(){
        public void onServiceConnected(ComponentName name,IBinder binder){service=((PortService.LocalBinder)binder).service();service.observe(MainActivity.this);if(service.web!=null)service.web.activity=MainActivity.this;changed();showEndpoint();}
        public void onServiceDisconnected(ComponentName name){service=null;changed();}
    };
    @Override public void onCreate(Bundle saved){super.onCreate(saved);applyTheme();getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);build();
        acceptLink(getIntent());Intent intent=new Intent(this,PortService.class);startForegroundService(intent);bound=bindService(intent,connection,Context.BIND_AUTO_CREATE);
    }
    @Override public void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);acceptLink(intent);showEndpoint();}
    private void acceptLink(Intent intent){if(intent==null||intent.getData()==null)return;try{pendingEndpoint=LanEndpoint.parse(intent.getDataString());}catch(Exception error){pendingEndpoint=null;message(getString(R.string.invalid_qr));}finally{intent.setData(null);}}
    private void showEndpoint(){if(service==null||pendingEndpoint==null||isFinishing())return;LanEndpoint endpoint=pendingEndpoint;pendingEndpoint=null;
        new AlertDialog.Builder(this).setTitle(getString(R.string.connect_confirm_title)).setMessage(getString(R.string.connect_confirm_body,endpoint.host))
            .setPositiveButton(getString(R.string.connect),(d,w)->{if(service!=null)service.connectLan(endpoint);}).setNegativeButton(getString(R.string.cancel),null).show();}
    private void applyTheme(){dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        int theme=getResources().getIdentifier("PortTheme","style",getPackageName());if(theme!=0)getTheme().applyStyle(theme,true);
        int background=dark?Color.rgb(21,28,32):Color.rgb(247,250,248);getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);
        int flags=getWindow().getDecorView().getSystemUiVisibility();flags=dark?flags&~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if(Build.VERSION.SDK_INT>=26)flags=dark?flags&~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }
    @Override public void onConfigurationChanged(Configuration configuration){super.onConfigurationChanged(configuration);boolean next=(configuration.uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;if(next!=dark){applyTheme();build();}}
    private int dp(int value){return Math.round(getResources().getDisplayMetrics().density*value);}
    private TextView label(String value,int size){TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(dark?Color.rgb(238,246,241):Color.rgb(26,40,34));t.setPadding(0,dp(8),0,dp(8));return t;}
    private Button button(String value,LinearLayout parent,View.OnClickListener click){Button b=new Button(this);b.setText(value);b.setAllCaps(false);b.setTextSize(16);b.setMinHeight(dp(52));b.setPadding(dp(12),dp(10),dp(12),dp(10));
        LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(-1,-2);layout.topMargin=dp(6);layout.bottomMargin=dp(6);parent.addView(b,layout);b.setOnClickListener(click);return b;}
    private void build(){ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(dark?Color.rgb(21,28,32):Color.rgb(247,250,248));LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(dp(24),dp(32),dp(24),dp(32));scroll.addView(box);setContentView(scroll);
        LinearLayout brand=new LinearLayout(this);brand.setGravity(Gravity.CENTER_VERTICAL);ImageView mark=new ImageView(this);mark.setImageResource(R.drawable.mouseport_mark);mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);LinearLayout.LayoutParams markLayout=new LinearLayout.LayoutParams(dp(38),dp(34));markLayout.rightMargin=dp(12);brand.addView(mark,markLayout);brand.addView(label(getString(R.string.app_name),32));box.addView(brand);box.addView(label(getString(R.string.phone_next_to_mac),16));ImageView link=new ImageView(this);link.setImageResource(R.drawable.mouseport_connection);link.setContentDescription(getString(R.string.connection_illustration));link.setScaleType(ImageView.ScaleType.FIT_CENTER);box.addView(link,new LinearLayout.LayoutParams(-1,dp(108)));state=label(getString(R.string.preparing_connection),20);box.addView(state);code=label("",44);code.setLetterSpacing(.15f);box.addView(code);detail=label("",15);box.addView(detail);
        approve=button(getString(R.string.codes_match),box,v->{if(service!=null)service.approve();});reject=button(getString(R.string.codes_mismatch),box,v->{if(service!=null)service.reject();});
        screen=button(getString(R.string.show_screen),box,v->{if(service==null||!service.ready())return;if(service.screenSharing()){service.stopScreen(getString(R.string.screen_stopped_by_phone));return;}if(service.locked()){message(getString(R.string.unlock_required));return;}if(service.resumeScreen())return;screenOwner=service.active;MediaProjectionManager projection=getSystemService(MediaProjectionManager.class);startActivityForResult(Build.VERSION.SDK_INT>=34?projection.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()):projection.createScreenCaptureIntent(),SCREEN);});
        screenHint=label(getString(R.string.screen_help),15);box.addView(screenHint);
        controlBox=new LinearLayout(this);controlBox.setOrientation(LinearLayout.VERTICAL);box.addView(controlBox);controlBox.addView(label(getString(R.string.control_heading),21));
        remoteControl=new Switch(this);remoteControl.setText(getString(R.string.allow_control));controlBox.addView(remoteControl);remoteControl.setOnCheckedChangeListener((v,on)->{if(rendering||service==null)return;if(!on){service.controlConsent(false);return;}PortService.Session original=service.active;rendering=true;remoteControl.setChecked(false);rendering=false;
            new AlertDialog.Builder(this).setTitle(getString(R.string.control_confirm_title)).setMessage(getString(R.string.control_confirm_body))
                .setPositiveButton(getString(R.string.allow_this_connection),(d,w)->{if(service!=null&&service.active==original&&service.ready())service.controlConsent(true);}).setNegativeButton(getString(R.string.cancel),null).show();});
        controlHint=label("",15);controlBox.addView(controlHint);button(getString(R.string.configure_control),controlBox,v->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        restrictedHelp=null;if(Build.VERSION.SDK_INT>=33){restrictedHelp=new LinearLayout(this);restrictedHelp.setOrientation(LinearLayout.VERTICAL);controlBox.addView(restrictedHelp);restrictedHelp.addView(label(getString(R.string.restricted_settings_help),14));button(getString(R.string.app_info),restrictedHelp,v->startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()))));}
        keepAwake=new Switch(this);keepAwake.setText(getString(R.string.keep_screen_awake));controlBox.addView(keepAwake);keepAwake.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.keepAwake(on);});controlBox.addView(label(getString(R.string.keep_awake_help),14));
        advanced=new LinearLayout(this);advanced.setOrientation(LinearLayout.VERTICAL);box.addView(advanced);
        advanced.addView(label(getString(R.string.connection_permissions),21));
        notifications=new Switch(this);notifications.setText(getString(R.string.show_notifications));advanced.addView(notifications);notifications.setOnCheckedChangeListener((v,on)->{if(rendering||service==null)return;service.notificationConsent(on);if(on&&!service.notificationsGranted()){new AlertDialog.Builder(this).setTitle(getString(R.string.notification_access))
            .setMessage(getString(R.string.notification_access_help))
            .setPositiveButton(getString(R.string.open_settings),(d,w)->startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))).setNegativeButton(getString(R.string.cancel),(d,w)->{service.notificationConsent(false);changed();}).show();}});
        calls=new Switch(this);calls.setText(getString(R.string.show_call_state));advanced.addView(calls);calls.setOnCheckedChangeListener((v,on)->{if(rendering||service==null)return;service.callConsent(on);if(on&&!service.callsGranted())requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},PHONE);});
        clipboardSharing=new Switch(this);clipboardSharing.setText(getString(R.string.manual_clipboard));advanced.addView(clipboardSharing);clipboardSharing.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.clipboardConsent(on);});
        autoLinks=new Switch(this);autoLinks.setText(getString(R.string.automatic_links));advanced.addView(autoLinks);autoLinks.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.automaticLinks(on);});
        advanced.addView(label(getString(R.string.direct_data_help),14));
        clipboard=button(getString(R.string.send_clipboard),advanced,v->sendClipboard());text=button(getString(R.string.send_text_link),advanced,v->sendText());file=button(getString(R.string.select_file),advanced,v->chooseFile());
        if(Build.VERSION.SDK_INT>=33)button(getString(R.string.show_status_notification),box,v->requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS));
        disconnect=button(getString(R.string.disconnect_app),box,v->{if(service!=null)service.disconnect(getString(R.string.disconnected_on_phone));stopService(new Intent(this,PortService.class));finish();});changed();
    }
    @Override public void changed(){runOnUiThread(()->{if(isFinishing())return;rendering=true;try{
        boolean connected=service!=null&&service.ready(),pairing=service!=null&&"approval".equals(service.phase);
        state.setText(service==null?getString(R.string.preparing_connection):connected?getString(R.string.connection_verified):pairing?getString(R.string.compare_code):getString(R.string.waiting_for_mouse));
        code.setText(pairing?service.sas:"");code.setVisibility(pairing?View.VISIBLE:View.GONE);detail.setText(service==null?"":service.active==null&&"waiting".equals(service.phase)?getString(R.string.open_qr_help):service.status);
        approve.setVisibility(pairing?View.VISIBLE:View.GONE);reject.setVisibility(pairing?View.VISIBLE:View.GONE);approve.setEnabled(pairing&&service.active!=null&&!service.active.localApproved);
        boolean lan=service!=null&&(service.connectingLan||service.active!=null&&service.active.lan);
        advanced.setVisibility(connected&&service.active!=null&&!service.active.lan?View.VISIBLE:View.GONE);
        screenHint.setVisibility(connected&&service.active!=null&&!service.active.lan?View.GONE:View.VISIBLE);
        notifications.setEnabled(connected);calls.setEnabled(connected);clipboardSharing.setEnabled(connected);autoLinks.setEnabled(connected);
        boolean sharing=service!=null&&service.screenSharing();screen.setEnabled(connected&&service.active!=null&&service.active.lan);screen.setVisibility(connected&&service.active!=null&&!service.active.lan?View.GONE:View.VISIBLE);screen.setText(sharing?getString(R.string.stop_screen):service!=null&&(service.needsScreenPermission||service.capture!=null||service.resumeRequested)?getString(R.string.resume_screen):getString(R.string.show_screen));
        if(service!=null&&service.capture!=null)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        controlBox.setVisibility(connected&&lan?View.VISIBLE:View.GONE);remoteControl.setEnabled(connected&&lan);remoteControl.setChecked(service!=null&&service.controlConsent);keepAwake.setEnabled(connected&&lan);keepAwake.setChecked(service!=null&&service.keepAwakeChoice);
        controlHint.setText(service==null||!service.controlConsent?getString(R.string.control_disabled):PortAccessibility.current()==null?getString(R.string.control_enable_service):service.locked()?getString(R.string.control_locked):!sharing?getString(R.string.control_waiting_screen):getString(R.string.control_ready));
        if(restrictedHelp!=null)restrictedHelp.setVisibility(PortAccessibility.current()==null?View.VISIBLE:View.GONE);
        notifications.setChecked(service!=null&&service.notificationConsent);calls.setChecked(service!=null&&service.callConsent);clipboardSharing.setChecked(service!=null&&service.clipboardConsent);autoLinks.setChecked(service!=null&&service.automaticLinks);
        notifications.setText(service!=null&&service.notificationConsent&&!service.notificationsGranted()?getString(R.string.notifications_need_access):getString(R.string.show_notifications));
        calls.setText(service!=null&&service.callConsent&&!service.callsGranted()?getString(R.string.calls_need_access):getString(R.string.show_call_state));
        for(Switch option:new Switch[]{notifications,calls,clipboardSharing,autoLinks,remoteControl,keepAwake}){option.setMinHeight(dp(52));option.setTextSize(16);option.setTextColor(dark?Color.rgb(238,246,241):Color.rgb(26,40,34));}
        boolean data=connected&&service.web!=null&&service.web.dataOpen;clipboard.setEnabled(data&&service.clipboardConsent);text.setEnabled(data);file.setEnabled(data);
    }finally{rendering=false;}});}
    @Override public void onResume(){super.onResume();if(service!=null){service.refreshCapabilities();if(service.web!=null)service.web.activity=this;changed();}}
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){super.onRequestPermissionsResult(code,permissions,results);if(service!=null){if(code==PHONE&&(!service.callsGranted()))service.callConsent(false);service.refreshCapabilities();changed();}}
    void message(String text){runOnUiThread(()->{if(!isFinishing())new AlertDialog.Builder(this).setMessage(text).setPositiveButton(getString(R.string.understood),null).show();});}
    private void sendClipboard(){if(service==null||!service.ready()||!service.clipboardConsent)return;ClipboardManager manager=getSystemService(ClipboardManager.class);ClipData clip=manager.getPrimaryClip();if(clip==null||clip.getItemCount()==0)return;CharSequence data=clip.getItemAt(0).coerceToText(this);if(data==null)return;send("clipboard",data.toString());}
    private void sendText(){if(service==null||!service.ready())return;PortService.Session original=service.active;EditText input=new EditText(this);input.setMinLines(3);input.setHint(getString(R.string.text_hint));
        new AlertDialog.Builder(this).setTitle(getString(R.string.send_to_mac)).setView(input).setPositiveButton(getString(R.string.send),(d,w)->{String value=input.getText().toString();input.setText("");if(service!=null&&service.active==original&&service.ready())send(validUrl(value)?"url":"selection",value);}).setNegativeButton(getString(R.string.cancel),(d,w)->input.setText("")).show();}
    private void send(String kind,String value){try{Wire.need(Wire.bytes(value).length<=65536,getString(R.string.text_limit));if(service!=null&&service.ready()&&service.web!=null)service.web.command("send-text",Wire.obj("kind",kind,"text",value,"requestId",randomId()));}catch(Exception e){message(getString(R.string.text_failed));}}
    static String randomId(){return UUID.randomUUID().toString().replace("-","");}
    static boolean validUrl(String value){try{URI u=new URI(value);return ("https".equals(u.getScheme())||"http".equals(u.getScheme()))&&u.getHost()!=null&&u.getRawUserInfo()==null&&value.indexOf('\n')<0&&value.indexOf('\r')<0;}catch(Exception e){return false;}}
    void incomingText(Map<String,Object> value){if(service==null||!service.ready())return;String kind=Wire.string(value.get("kind"),16),text=Wire.string(value.get("text"),65536);
        if(kind.equals("clipboard")){if(service.clipboardConsent)getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Mouse",text));return;}
        if(kind.equals("url")){if(!validUrl(text))return;Runnable open=()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(text)));}catch(Exception e){message(getString(R.string.link_app_missing));}};
            if(service.automaticLinks){open.run();return;}showInbound(getString(R.string.link_from_mac),text,getString(R.string.open),open);return;}
        if(kind.equals("selection"))showInbound(getString(R.string.text_from_mac),text,getString(R.string.copy),()->getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Mouse",text)));
    }
    void showInbound(String title,String text,String action,Runnable accepted){if(isFinishing()||inboundDialog!=null){message(getString(R.string.finish_previous_action));return;}PortService.Session original=service==null?null:service.active;inboundDialog=new AlertDialog.Builder(this).setTitle(title).setMessage(text).setPositiveButton(action,(d,w)->{if(service!=null&&service.active==original&&service.ready())accepted.run();}).setNegativeButton(getString(R.string.cancel),null).create();inboundDialog.setOnDismissListener(d->inboundDialog=null);inboundDialog.show();}
    void fileOffer(Map<String,Object> offer){if(service==null||service.web==null)return;String transferId=Wire.id(offer.get("transferId"));long count=Wire.integer(offer.get("fileCount")),bytes=Wire.integer(offer.get("totalBytes"));final long generation=service.web.epoch;final PortService.Session original=service.active;
        new AlertDialog.Builder(this).setTitle(getString(R.string.files_from_mac)).setMessage(getString(R.string.file_offer_body,count,bytes))
            .setPositiveButton(getString(R.string.accept),(d,w)->{if(service!=null&&service.active==original&&service.ready()&&service.web.epoch==generation)service.web.command("file-answer",Wire.obj("transferId",transferId,"accepted",true));})
            .setNegativeButton(getString(R.string.decline),(d,w)->{if(service!=null&&service.active==original&&service.ready()&&service.web.epoch==generation)service.web.command("file-answer",Wire.obj("transferId",transferId,"accepted",false));}).setCancelable(false).show();}
    private void chooseFile(){if(service==null||!service.ready()||service.web==null)return;selectedFileEpoch=service.web.epoch;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(i,SEND_FILE);}
    void chooseDestination(java.util.function.Consumer<Uri> callback){if(destination!=null){callback.accept(null);return;}destination=callback;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);startActivityForResult(i,DESTINATION);}
    @Override public void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(request==SCREEN){PortService.Session owner=screenOwner;screenOwner=null;if(result==RESULT_OK&&data!=null&&service!=null&&service.ready()&&service.active==owner)service.startScreen(result,data);return;}
        if(request==DESTINATION){java.util.function.Consumer<Uri> cb=destination;destination=null;if(cb!=null)cb.accept(uri);}
        if(request==SEND_FILE){long generation=selectedFileEpoch;selectedFileEpoch=-1;if(uri!=null&&service!=null&&service.ready()&&service.web!=null&&service.web.epoch==generation)service.web.selectFile(uri);}
    }
    @Override public void onDestroy(){if(inboundDialog!=null)inboundDialog.dismiss();if(destination!=null){destination.accept(null);destination=null;}if(service!=null){service.observe(null);if(service.web!=null&&service.web.activity==this)service.web.activity=null;}if(bound)unbindService(connection);super.onDestroy();}
}
