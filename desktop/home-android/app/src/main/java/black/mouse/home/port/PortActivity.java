package black.mouse.home.port;

import black.mouse.home.R;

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
public final class PortActivity extends Activity implements PortService.Observer {
    private static final int PHONE=10, NOTIFICATIONS=11, SEND_FILE=12, DESTINATION=13, SCREEN=14, SCAN=15, CAMERA=16;
    PortService service;
    boolean bound=false, rendering=false, dark, optionsOpen=false;
    LinearLayout steps, pairingBox, connectionActions, options, controlBox, advanced, awakeBox;
    TextView state, code, detail, stepConnection, stepControl, stepScreen, controlHint, screenHint, serviceIdentity;
    Button primary, controlAction, approve, reject, paste, permissionHelp, more, screen, diagnostics, clipboard, file, text, disconnect;
    Switch notifications, calls, clipboardSharing, autoLinks, remoteControl, keepAwake;
    AlertDialog inboundDialog, controlDialog, endpointDialog, diagnosticsDialog;
    java.util.function.Consumer<Uri> destination;
    long selectedFileEpoch=-1;
    LanEndpoint pendingEndpoint;
    PortService.Session screenOwner;

    @Override protected void attachBaseContext(Context base) { super.attachBaseContext(PortContext.wrap(base)); }

    private final ServiceConnection connection=new ServiceConnection(){
        public void onServiceConnected(ComponentName name,IBinder binder){
            service=((PortService.LocalBinder)binder).service();
            service.observe(PortActivity.this);
            if(service.web!=null)service.web.activity=PortActivity.this;
            changed();showEndpoint();
        }
        public void onServiceDisconnected(ComponentName name){service=null;changed();}
    };

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);applyTheme();getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);build();
        acceptLink(getIntent());
        Intent intent=new Intent(this,PortService.class);
        startForegroundService(intent);
        bound=bindService(intent,connection,Context.BIND_AUTO_CREATE);
    }
    @Override public void onNewIntent(Intent intent){
        super.onNewIntent(intent);setIntent(intent);acceptLink(intent);showEndpoint();
    }
    private void acceptLink(Intent intent){
        if(intent==null||intent.getData()==null)return;
        try{pendingEndpoint=LanEndpoint.parse(intent.getDataString());}
        catch(Exception error){pendingEndpoint=null;message(getString(R.string.port_invalid_qr));}
        finally{intent.setData(null);}
    }
    private void acceptQr(String value){
        try{pendingEndpoint=LanEndpoint.parseQr(value);showEndpoint();}
        catch(Exception error){pendingEndpoint=null;message(getString(R.string.port_invalid_qr));}
    }
    private void showEndpoint(){
        if(service==null||pendingEndpoint==null||isFinishing())return;
        LanEndpoint endpoint=pendingEndpoint;pendingEndpoint=null;
        if(service.active!=null||service.connectingLan){message(getString(R.string.port_disconnect_first));return;}
        if(endpointDialog!=null)return;
        endpointDialog=new AlertDialog.Builder(this)
                .setTitle(getString(R.string.port_connect_confirm_title))
                .setMessage(getString(R.string.port_connect_confirm_body,endpoint.host))
                .setPositiveButton(getString(R.string.port_connect),(d,w)->{if(service!=null)service.connectLan(endpoint);})
                .setNegativeButton(getString(R.string.port_cancel),null).create();
        endpointDialog.setOnDismissListener(d->endpointDialog=null);endpointDialog.show();
    }
    private void applyTheme(){
        dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        getTheme().applyStyle(R.style.port_Theme,true);
        int background=background();
        getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);
        int flags=getWindow().getDecorView().getSystemUiVisibility();
        flags=dark?flags&~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        flags=dark?flags&~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:flags|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }
    @Override public void onConfigurationChanged(Configuration configuration){
        super.onConfigurationChanged(configuration);
        boolean next=(configuration.uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        if(next!=dark){applyTheme();build();}
    }
    private int dp(int value){return Math.round(getResources().getDisplayMetrics().density*value);}
    private int background(){return dark?Color.rgb(17,18,23):Color.rgb(245,245,247);}
    private int foreground(){return dark?Color.rgb(240,240,244):Color.rgb(32,33,38);}
    private int muted(){return dark?Color.rgb(181,182,193):Color.rgb(98,101,112);}
    private TextView label(String value,int size){
        TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(foreground());
        t.setPadding(0,dp(6),0,dp(6));t.setLineSpacing(dp(2),1f);return t;
    }
    private Button button(String value,LinearLayout parent,View.OnClickListener click){
        Button b=new Button(this);b.setText(value);b.setAllCaps(false);b.setTextSize(16);b.setMinHeight(dp(48));
        b.setPadding(dp(12),dp(10),dp(12),dp(10));
        LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(-1,-2);
        layout.topMargin=dp(4);layout.bottomMargin=dp(4);parent.addView(b,layout);b.setOnClickListener(click);return b;
    }
    private LinearLayout column(LinearLayout parent){
        LinearLayout value=new LinearLayout(this);value.setOrientation(LinearLayout.VERTICAL);parent.addView(value);return value;
    }
    private LinearLayout card(LinearLayout parent){
        LinearLayout value=new LinearLayout(this);value.setOrientation(LinearLayout.VERTICAL);
        value.setPadding(dp(18),dp(12),dp(18),dp(12));
        android.graphics.drawable.GradientDrawable shape=new android.graphics.drawable.GradientDrawable();
        shape.setColor(dark?Color.rgb(29,30,37):Color.rgb(250,250,252));shape.setCornerRadius(dp(16));
        shape.setStroke(dp(1),dark?Color.rgb(75,77,90):Color.rgb(210,212,220));value.setBackground(shape);
        LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(-1,-2);layout.topMargin=dp(14);layout.bottomMargin=dp(10);
        parent.addView(value,layout);return value;
    }
    private Switch option(String title,LinearLayout parent){
        Switch value=new Switch(this);value.setText(title);value.setTextSize(16);value.setMinHeight(dp(52));
        value.setTextColor(foreground());parent.addView(value);return value;
    }
    private void build(){
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(background());
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(16),dp(8),dp(16),dp(16));scroll.addView(box);setContentView(scroll);
        scroll.setOnApplyWindowInsetsListener((v,insets)->{
            box.setPadding(dp(16)+insets.getSystemWindowInsetLeft(),dp(8)+insets.getSystemWindowInsetTop(),
                    dp(16)+insets.getSystemWindowInsetRight(),dp(16)+insets.getSystemWindowInsetBottom());return insets;
        });
        scroll.requestApplyInsets();
        LinearLayout brand=new LinearLayout(this);brand.setGravity(Gravity.CENTER_VERTICAL);
        Button back=new Button(this);back.setText("‹");back.setTextSize(28);back.setAllCaps(false);
        back.setContentDescription(getString(R.string.port_back));back.setPadding(0,0,0,0);
        back.setMinWidth(dp(48));back.setMinimumWidth(dp(48));back.setMinHeight(dp(48));
        back.setTextColor(foreground());back.setBackgroundColor(Color.TRANSPARENT);
        back.setOnClickListener(v->finish());brand.addView(back,new LinearLayout.LayoutParams(dp(48),dp(48)));
        ImageView mark=new ImageView(this);mark.setImageResource(R.drawable.mouse_head);mark.setColorFilter(foreground());
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams markLayout=new LinearLayout.LayoutParams(dp(28),dp(25));markLayout.setMarginEnd(dp(10));
        brand.addView(mark,markLayout);brand.addView(label(getString(R.string.port_title),22));box.addView(brand);
        TextView tagline=label(getString(R.string.port_home_tagline),15);tagline.setTextColor(muted());box.addView(tagline);
        ImageView link=new ImageView(this);link.setImageResource(R.drawable.port_connection);
        link.setContentDescription(getString(R.string.port_connection_illustration));link.setScaleType(ImageView.ScaleType.FIT_CENTER);
        box.addView(link,new LinearLayout.LayoutParams(-1,dp(64)));
        state=label(getString(R.string.port_home_welcome),20);state.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);box.addView(state);
        detail=label("",16);detail.setTextColor(muted());box.addView(detail);

        pairingBox=card(box);code=label("",40);code.setLetterSpacing(.12f);code.setGravity(Gravity.CENTER);
        pairingBox.addView(code);pairingBox.addView(label(getString(R.string.port_home_pairing_help),15));
        approve=button(getString(R.string.port_codes_match),pairingBox,v->{if(service!=null)service.approve();});
        reject=button(getString(R.string.port_codes_mismatch),pairingBox,v->{if(service!=null)service.reject();});

        steps=card(box);stepConnection=label("",15);steps.addView(stepConnection);
        stepScreen=label("",15);stepScreen.setId(R.id.port_screen_status);steps.addView(stepScreen);
        stepControl=label("",15);stepControl.setId(R.id.port_control_status);steps.addView(stepControl);
        awakeBox=column(box);keepAwake=option(getString(R.string.port_keep_screen_awake),awakeBox);
        keepAwake.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.keepAwake(on);});
        TextView awakeHelp=label(getString(R.string.port_keep_awake_help),14);awakeHelp.setTextColor(muted());awakeBox.addView(awakeHelp);
        primary=button(getString(R.string.port_scan_qr),box,v->nextStep());
        primary.setId(R.id.port_primary_action);
        primary.setBackgroundTintList(android.content.res.ColorStateList.valueOf(dark?Color.rgb(208,201,235):Color.rgb(89,84,117)));
        primary.setTextColor(dark?Color.rgb(48,43,67):Color.WHITE);
        connectionActions=column(box);
        paste=button(getString(R.string.port_paste_connection_link),connectionActions,v->pasteLink());
        TextView cameraHelp=label(getString(R.string.port_home_camera_fallback),14);cameraHelp.setTextColor(muted());connectionActions.addView(cameraHelp);
        controlAction=button(getString(R.string.port_configure_control),box,v->{
            if(service!=null&&service.controlConsent)service.controlConsent(false);else requestControl();
        });controlAction.setId(R.id.port_control_action);
        serviceIdentity=label(PortDiagnostics.identity(this,PortDiagnostics.read(this)),13);serviceIdentity.setTextColor(muted());serviceIdentity.setId(R.id.port_service_identity);box.addView(serviceIdentity);
        permissionHelp=button(getString(R.string.port_control_help_button),box,v->controlHelp());permissionHelp.setId(R.id.port_permission_help);
        controlHint=label("",14);controlHint.setTextColor(muted());box.addView(controlHint);
        screenHint=label(getString(R.string.port_screen_help),14);screenHint.setTextColor(muted());box.addView(screenHint);
        screen=button(getString(R.string.port_stop_screen),box,v->{if(service!=null)service.stopScreen(getString(R.string.port_screen_stopped_by_phone));});
        screen.setId(R.id.port_stop_sharing);

        more=button(getString(R.string.port_home_more),box,v->{optionsOpen=!optionsOpen;changed();});
        options=column(box);controlBox=column(options);
        remoteControl=option(getString(R.string.port_allow_control),controlBox);
        remoteControl.setOnCheckedChangeListener((v,on)->{
            if(rendering||service==null)return;
            if(!on){service.controlConsent(false);return;}
            rendering=true;remoteControl.setChecked(false);rendering=false;requestControl();
        });
        button(getString(R.string.port_configure_control),controlBox,v->openAccessibility());
        if(Build.VERSION.SDK_INT>=33)button(getString(R.string.port_show_status_notification),options,
                v->requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS));
        advanced=column(options);advanced.addView(label(getString(R.string.port_connection_permissions),20));
        notifications=option(getString(R.string.port_show_notifications),advanced);
        notifications.setOnCheckedChangeListener((v,on)->{
            if(rendering||service==null)return;
            service.notificationConsent(on);
            if(on&&!service.notificationsGranted())new AlertDialog.Builder(this).setTitle(getString(R.string.port_notification_access))
                    .setMessage(getString(R.string.port_notification_access_help))
                    .setPositiveButton(getString(R.string.port_open_settings),(d,w)->openSettings(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)))
                    .setNegativeButton(getString(R.string.port_cancel),(d,w)->{if(service!=null)service.notificationConsent(false);changed();}).show();
        });
        calls=option(getString(R.string.port_show_call_state),advanced);
        calls.setOnCheckedChangeListener((v,on)->{if(rendering||service==null)return;service.callConsent(on);if(on&&!service.callsGranted())requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},PHONE);});
        clipboardSharing=option(getString(R.string.port_manual_clipboard),advanced);
        clipboardSharing.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.clipboardConsent(on);});
        autoLinks=option(getString(R.string.port_automatic_links),advanced);
        autoLinks.setOnCheckedChangeListener((v,on)->{if(!rendering&&service!=null)service.automaticLinks(on);});
        advanced.addView(label(getString(R.string.port_direct_data_help),14));
        clipboard=button(getString(R.string.port_send_clipboard),advanced,v->sendClipboard());
        text=button(getString(R.string.port_send_text_link),advanced,v->sendText());
        file=button(getString(R.string.port_select_file),advanced,v->chooseFile());
        diagnostics=button(getString(R.string.port_diagnostics),box,v->showDiagnostics());diagnostics.setId(R.id.port_setup_diagnostics);
        disconnect=button(getString(R.string.port_disconnect_app),box,v->{
            if(service!=null)service.disconnect(getString(R.string.port_disconnected_on_phone));
            stopService(new Intent(this,PortService.class));finish();
        });
        changed();
    }
    private void nextStep(){
        if(service==null){message(getString(R.string.port_preparing_connection));return;}
        if(!service.ready()){scanQr();return;}
        if(service.active==null||!service.active.lan)return;
        // A screen grant does not depend on Accessibility. Input stays behind
        // its own visible consent and every existing service/capture guard.
        PortSetupState setup=setupState();
        if(!setup.canOpenApps()){if(setup.canRequestScreen())requestScreen();return;}
        try{startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME));}
        catch(Exception error){moveTaskToBack(true);}
    }
    private void requestControl(){
        if(service==null||!service.ready()||service.active==null||!service.active.lan)return;
        if(PortAccessibility.current()==null){openAccessibility();return;}
        if(controlDialog!=null)return;
        PortService.Session original=service.active;
        controlDialog=new AlertDialog.Builder(this).setTitle(getString(R.string.port_control_confirm_title))
                .setMessage(getString(R.string.port_control_confirm_body))
                .setPositiveButton(getString(R.string.port_allow_this_connection),(d,w)->{
                    if(service!=null&&service.active==original&&service.ready()&&PortAccessibility.current()!=null)service.controlConsent(true);
                }).setNegativeButton(getString(R.string.port_cancel),null).create();
        controlDialog.setOnDismissListener(d->{controlDialog=null;changed();});controlDialog.show();
    }
    private void requestScreen(){
        if(service==null||!service.ready()||service.active==null||!service.active.lan||screenOwner!=null)return;
        if(service.locked()){message(getString(R.string.port_unlock_required));return;}
        if(service.resumeScreen())return;
        screenOwner=service.active;
        changed();
        try{
            MediaProjectionManager projection=getSystemService(MediaProjectionManager.class);
            startActivityForResult(Build.VERSION.SDK_INT>=34
                    ?projection.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
                    :projection.createScreenCaptureIntent(),SCREEN);
        }catch(Exception error){screenOwner=null;changed();message(getString(R.string.port_screen_denied));}
    }
    private void openAccessibility(){
        new AlertDialog.Builder(this).setTitle(getString(R.string.port_configure_control))
                .setMessage(getString(R.string.port_home_accessibility_steps,getString(R.string.port_accessibility_name))+"\n\n"+
                        PortDiagnostics.identity(this,PortDiagnostics.read(this)))
                .setPositiveButton(getString(R.string.port_open_settings),(d,w)->openSettings(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)))
                .setNegativeButton(getString(R.string.port_cancel),null).show();
    }
    private void controlHelp(){
        AlertDialog.Builder help=new AlertDialog.Builder(this).setTitle(getString(R.string.port_control_help_button))
                .setMessage((Build.VERSION.SDK_INT>=33?getString(R.string.port_restricted_settings_help):
                        getString(R.string.port_home_accessibility_steps,getString(R.string.port_accessibility_name)))+"\n\n"+
                        PortDiagnostics.identity(this,PortDiagnostics.read(this)))
                .setPositiveButton(getString(R.string.port_app_info),(d,w)->openAppInfo())
                .setNegativeButton(getString(R.string.port_cancel),null);
        help.setNeutralButton(getString(R.string.port_configure_control),(d,w)->openAccessibility());help.show();
    }
    private void openSettings(Intent intent){
        try{startActivity(intent);}catch(Exception error){message(getString(R.string.port_home_settings_unavailable));}
    }
    private void openAppInfo(){openSettings(PortDiagnostics.appInfoIntent(this));}
    private void showDiagnostics(){
        if(diagnosticsDialog!=null)return;
        PortSetupState setup=setupState();
        String value=PortDiagnostics.text(this,PortDiagnostics.read(this),screenStatus(setup),controlStatus(setup));
        ScrollView scroll=new ScrollView(this);TextView details=label(value,14);details.setId(R.id.port_diagnostic_details);
        details.setPadding(dp(20),dp(8),dp(20),dp(8));details.setTextIsSelectable(true);scroll.addView(details);
        diagnosticsDialog=new AlertDialog.Builder(this).setTitle(getString(R.string.port_diagnostics)).setView(scroll)
                .setPositiveButton(getString(R.string.port_app_info),(d,w)->openAppInfo())
                .setNeutralButton(getString(R.string.port_copy_diagnostics),(d,w)->{
                    getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText(getString(R.string.port_diagnostics),value));
                }).setNegativeButton(getString(R.string.port_understood),null).create();
        diagnosticsDialog.setOnDismissListener(d->diagnosticsDialog=null);diagnosticsDialog.show();
    }
    private void scanQr(){
        if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);return;
        }
        try{startActivityForResult(new Intent(this,QrScannerActivity.class),SCAN);}
        catch(Exception error){message(getString(R.string.port_camera_unavailable));}
    }
    private void pasteLink(){
        EditText input=new EditText(this);input.setSingleLine(true);
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(512)});
        input.setHint(getString(R.string.port_connection_link_hint));
        LinearLayout holder=new LinearLayout(this);holder.setPadding(dp(22),dp(8),dp(22),0);
        holder.addView(input,new LinearLayout.LayoutParams(-1,-2));
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(getString(R.string.port_paste_connection_link))
                .setMessage(getString(R.string.port_connection_link_help)).setView(holder)
                .setPositiveButton(getString(R.string.port_connect),null)
                .setNegativeButton(getString(R.string.port_cancel),(d,w)->input.setText(""))
                .setNeutralButton(getString(R.string.port_paste),null).create();
        dialog.setOnShowListener(ignored->{
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
                try{LanEndpoint endpoint=LanEndpoint.parseQr(input.getText().toString().trim());input.setText("");dialog.dismiss();pendingEndpoint=endpoint;showEndpoint();}
                catch(Exception error){input.setError(getString(R.string.port_invalid_qr));}
            });
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->{
                ClipboardManager manager=getSystemService(ClipboardManager.class);ClipData clip=manager.getPrimaryClip();
                if(clip==null||clip.getItemCount()==0)return;
                CharSequence value=clip.getItemAt(0).coerceToText(this);
                if(value!=null&&value.length()<=512)input.setText(value);
            });
        });dialog.show();
    }
    PortSetupState setupState(){
        PortService owner=service;PortService.Session peer=owner==null?null:owner.active;
        boolean paired=peer!=null&&peer.ready&&!peer.closed.get()&&peer.lan;
        return new PortSetupState(paired,PortAccessibility.current()!=null,paired&&owner.controlConsent,
                paired&&owner.capture!=null,paired&&owner.screenSharing(),owner!=null&&owner.locked(),screenOwner!=null);
    }
    private String screenStatus(PortSetupState setup){
        int resource;
        switch(setup.screen){
            case LOCKED:resource=R.string.port_setup_screen_locked;break;
            case REQUESTING:resource=R.string.port_setup_screen_requesting;break;
            case PREPARING:resource=R.string.port_setup_screen_preparing;break;
            case SHARING:resource=R.string.port_step_screen_done;break;
            case PERMISSION_REQUIRED:resource=R.string.port_step_screen_waiting;break;
            default:resource=R.string.port_setup_screen_disconnected;
        }
        return getString(resource);
    }
    private String controlStatus(PortSetupState setup){
        int resource;
        switch(setup.control){
            case SERVICE_REQUIRED:resource=R.string.port_step_control_waiting;break;
            case CONSENT_REQUIRED:resource=R.string.port_step_control_permission;break;
            case WAITING_SCREEN:resource=R.string.port_setup_control_waiting_screen;break;
            case LOCKED:resource=R.string.port_setup_control_locked;break;
            case READY:resource=R.string.port_step_control_done;break;
            default:resource=R.string.port_setup_control_disconnected;
        }
        return getString(resource);
    }
    @Override public void changed(){runOnUiThread(()->{
        if(isFinishing()||state==null)return;rendering=true;
        try{
            boolean connected=service!=null&&service.ready();
            boolean pairing=service!=null&&"approval".equals(service.phase);
            boolean busy=service!=null&&service.connectingLan;
            boolean lan=connected&&service.active!=null&&service.active.lan;
            PortSetupState setup=setupState();
            boolean available=setup.serviceAvailable,consent=setup.consent,sharing=setup.screenReady,ready=setup.ready;
            state.setText(getString(pairing?R.string.port_compare_code:ready?R.string.port_home_ready:
                    connected?R.string.port_connection_verified:busy?R.string.port_connecting_wifi:R.string.port_home_welcome));
            String explanation=getString(R.string.port_home_connect_help);
            if(service!=null&&"error".equals(service.phase))explanation=service.status;
            else if(pairing)explanation=getString(service.active!=null&&service.active.localApproved?R.string.port_home_waiting_mac:R.string.port_compare_six_digits);
            else if(busy)explanation=getString(R.string.port_home_connecting_help);
            else if(ready)explanation=getString(R.string.port_home_ready_help);
            else if(lan)explanation=getString(setup.locked?R.string.port_unlock_required:sharing?R.string.port_home_view_only:R.string.port_home_independent_permissions);
            else if(connected)explanation=service.status;
            detail.setText(explanation);
            pairingBox.setVisibility(pairing?View.VISIBLE:View.GONE);
            code.setText(pairing?service.sas:"");approve.setEnabled(pairing&&service.active!=null&&!service.active.localApproved);
            steps.setVisibility(pairing||busy?View.GONE:View.VISIBLE);
            stepConnection.setText(getString(connected?R.string.port_step_connection_done:R.string.port_step_connection_waiting));
            stepControl.setText(controlStatus(setup));stepScreen.setText(screenStatus(setup));
            awakeBox.setVisibility(lan&&sharing?View.VISIBLE:View.GONE);
            primary.setVisibility(pairing||busy||connected&&!lan?View.GONE:View.VISIBLE);
            primary.setText(getString(!connected?R.string.port_scan_qr:setup.canOpenApps()?R.string.port_home_open_apps:
                    setup.screen==PortSetupState.Screen.REQUESTING?R.string.port_setup_wait_android:
                    setup.screen==PortSetupState.Screen.PREPARING?R.string.port_setup_wait_screen:
                    service.needsScreenPermission||service.resumeRequested?R.string.port_resume_screen:R.string.port_show_screen));
            primary.setEnabled(!connected||setup.canOpenApps()||setup.canRequestScreen());
            controlAction.setVisibility(lan?View.VISIBLE:View.GONE);
            controlAction.setText(getString(consent?R.string.port_stop_control:available?R.string.port_allow_control:R.string.port_configure_control));
            serviceIdentity.setVisibility(lan?View.VISIBLE:View.GONE);
            connectionActions.setVisibility(!connected&&!pairing&&!busy?View.VISIBLE:View.GONE);
            permissionHelp.setVisibility(lan&&!available?View.VISIBLE:View.GONE);
            controlHint.setVisibility(lan?View.VISIBLE:View.GONE);
            boolean enabledButUnbound=!available&&Boolean.TRUE.equals(PortDiagnostics.accessibility(this).enabled);
            controlHint.setText(!available?getString(enabledButUnbound?R.string.port_service_enabled_waiting:R.string.port_home_control_next,getString(R.string.port_accessibility_name)):
                    getString(!consent?R.string.port_home_consent_next:setup.locked?R.string.port_control_locked:!sharing?R.string.port_control_waiting_screen:R.string.port_control_ready));
            screenHint.setVisibility(lan?View.VISIBLE:View.GONE);
            screen.setVisibility(lan&&service.capture!=null?View.VISIBLE:View.GONE);
            more.setVisibility(connected?View.VISIBLE:View.GONE);more.setText(getString(optionsOpen?R.string.port_home_less:R.string.port_home_more));
            options.setVisibility(connected&&optionsOpen?View.VISIBLE:View.GONE);controlBox.setVisibility(lan?View.VISIBLE:View.GONE);
            advanced.setVisibility(connected&&!lan?View.VISIBLE:View.GONE);
            remoteControl.setChecked(consent);keepAwake.setChecked(service!=null&&service.keepAwakeChoice);
            if(service!=null&&service.capture!=null)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            notifications.setChecked(service!=null&&service.notificationConsent);calls.setChecked(service!=null&&service.callConsent);
            clipboardSharing.setChecked(service!=null&&service.clipboardConsent);autoLinks.setChecked(service!=null&&service.automaticLinks);
            notifications.setText(getString(service!=null&&service.notificationConsent&&!service.notificationsGranted()?R.string.port_notifications_need_access:R.string.port_show_notifications));
            calls.setText(getString(service!=null&&service.callConsent&&!service.callsGranted()?R.string.port_calls_need_access:R.string.port_show_call_state));
            boolean data=connected&&service.web!=null&&service.web.dataOpen;
            clipboard.setEnabled(data&&service.clipboardConsent);text.setEnabled(data);file.setEnabled(data);
            disconnect.setVisibility(connected||pairing||busy?View.VISIBLE:View.GONE);
        }finally{rendering=false;}
    });}
    @Override public void onResume(){
        super.onResume();if(service!=null){service.refreshCapabilities();if(service.web!=null)service.web.activity=this;changed();}
    }
    @Override public void onPause(){
        if(service!=null&&service.web!=null&&service.web.activity==this)service.web.activity=null;
        super.onPause();
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==CAMERA){
            if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)scanQr();
            else new AlertDialog.Builder(this).setTitle(getString(R.string.port_camera_permission_title))
                    .setMessage(getString(R.string.port_camera_permission_help))
                    .setPositiveButton(getString(R.string.port_app_info),(d,w)->openAppInfo())
                    .setNeutralButton(getString(R.string.port_paste_connection_link),(d,w)->pasteLink())
                    .setNegativeButton(getString(R.string.port_cancel),null).show();
        }
        if(service!=null){if(code==PHONE&&!service.callsGranted())service.callConsent(false);service.refreshCapabilities();changed();}
    }
    void message(String text){
        runOnUiThread(()->{if(!isFinishing())new AlertDialog.Builder(this).setMessage(text).setPositiveButton(getString(R.string.port_understood),null).show();});
    }
    private void sendClipboard(){if(service==null||!service.ready()||!service.clipboardConsent)return;ClipboardManager manager=getSystemService(ClipboardManager.class);ClipData clip=manager.getPrimaryClip();if(clip==null||clip.getItemCount()==0)return;CharSequence data=clip.getItemAt(0).coerceToText(this);if(data==null)return;send("clipboard",data.toString());}
    private void sendText(){if(service==null||!service.ready())return;PortService.Session original=service.active;EditText input=new EditText(this);input.setMinLines(3);input.setHint(getString(R.string.port_text_hint));
        new AlertDialog.Builder(this).setTitle(getString(R.string.port_send_to_mac)).setView(input).setPositiveButton(getString(R.string.port_send),(d,w)->{String value=input.getText().toString();input.setText("");if(service!=null&&service.active==original&&service.ready())send(validUrl(value)?"url":"selection",value);}).setNegativeButton(getString(R.string.port_cancel),(d,w)->input.setText("")).show();}
    private void send(String kind,String value){try{Wire.need(Wire.bytes(value).length<=65536,getString(R.string.port_text_limit));if(service!=null&&service.ready()&&service.web!=null)service.web.command("send-text",Wire.obj("kind",kind,"text",value,"requestId",randomId()));}catch(Exception e){message(getString(R.string.port_text_failed));}}
    static String randomId(){return UUID.randomUUID().toString().replace("-","");}
    static boolean validUrl(String value){try{URI u=new URI(value);return ("https".equals(u.getScheme())||"http".equals(u.getScheme()))&&u.getHost()!=null&&u.getRawUserInfo()==null&&value.indexOf('\n')<0&&value.indexOf('\r')<0;}catch(Exception e){return false;}}
    void incomingText(Map<String,Object> value){if(service==null||!service.ready())return;String kind=Wire.string(value.get("kind"),16),text=Wire.string(value.get("text"),65536);
        if(kind.equals("clipboard")){if(service.clipboardConsent)getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Mouse",text));return;}
        if(kind.equals("url")){if(!validUrl(text))return;Runnable open=()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(text)));}catch(Exception e){message(getString(R.string.port_link_app_missing));}};
            if(service.automaticLinks){open.run();return;}showInbound(getString(R.string.port_link_from_mac),text,getString(R.string.port_open),open);return;}
        if(kind.equals("selection"))showInbound(getString(R.string.port_text_from_mac),text,getString(R.string.port_copy),()->getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Mouse",text)));
    }
    void showInbound(String title,String text,String action,Runnable accepted){if(isFinishing()||inboundDialog!=null){message(getString(R.string.port_finish_previous_action));return;}PortService.Session original=service==null?null:service.active;inboundDialog=new AlertDialog.Builder(this).setTitle(title).setMessage(text).setPositiveButton(action,(d,w)->{if(service!=null&&service.active==original&&service.ready())accepted.run();}).setNegativeButton(getString(R.string.port_cancel),null).create();inboundDialog.setOnDismissListener(d->inboundDialog=null);inboundDialog.show();}
    void fileOffer(Map<String,Object> offer){if(service==null||service.web==null)return;String transferId=Wire.id(offer.get("transferId"));long count=Wire.integer(offer.get("fileCount")),bytes=Wire.integer(offer.get("totalBytes"));final long generation=service.web.epoch;final PortService.Session original=service.active;
        new AlertDialog.Builder(this).setTitle(getString(R.string.port_files_from_mac)).setMessage(getString(R.string.port_file_offer_body,count,bytes))
            .setPositiveButton(getString(R.string.port_accept),(d,w)->{if(service!=null&&service.active==original&&service.ready()&&service.web.epoch==generation)service.web.command("file-answer",Wire.obj("transferId",transferId,"accepted",true));})
            .setNegativeButton(getString(R.string.port_decline),(d,w)->{if(service!=null&&service.active==original&&service.ready()&&service.web.epoch==generation)service.web.command("file-answer",Wire.obj("transferId",transferId,"accepted",false));}).setCancelable(false).show();}
    private void chooseFile(){if(service==null||!service.ready()||service.web==null)return;selectedFileEpoch=service.web.epoch;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(i,SEND_FILE);}
    void chooseDestination(java.util.function.Consumer<Uri> callback){if(destination!=null){callback.accept(null);return;}destination=callback;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);startActivityForResult(i,DESTINATION);}
    @Override public void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(request==SCAN){if(result==RESULT_OK&&data!=null)acceptQr(data.getStringExtra(QrScannerActivity.RESULT_QR));return;}
        if(request==SCREEN){PortService.Session owner=screenOwner;screenOwner=null;if(result==RESULT_OK&&data!=null&&service!=null&&service.ready()&&service.active==owner)service.startScreen(result,data);else if(result!=RESULT_OK)message(getString(R.string.port_screen_permission_cancelled));changed();return;}
        if(request==DESTINATION){java.util.function.Consumer<Uri> cb=destination;destination=null;if(cb!=null)cb.accept(uri);}
        if(request==SEND_FILE){long generation=selectedFileEpoch;selectedFileEpoch=-1;if(uri!=null&&service!=null&&service.ready()&&service.web!=null&&service.web.epoch==generation)service.web.selectFile(uri);}
    }
    @Override public void onDestroy(){if(inboundDialog!=null)inboundDialog.dismiss();if(controlDialog!=null)controlDialog.dismiss();if(endpointDialog!=null)endpointDialog.dismiss();if(diagnosticsDialog!=null)diagnosticsDialog.dismiss();if(destination!=null){destination.accept(null);destination=null;}if(service!=null){service.observe(null);if(service.web!=null&&service.web.activity==this)service.web.activity=null;}if(bound)unbindService(connection);super.onDestroy();}
}
