package black.mouse.home.port;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.UserManager;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;
import black.mouse.home.R;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Local, user-visible facts only. No hidden APIs, permission writes, peer codes or field contents. */
final class PortDiagnostics {
    static final class Accessibility {
        final ComponentName component;
        final Boolean installed, enabled;
        final boolean connected;
        final List<String> otherMouseServices;
        Accessibility(ComponentName component,Boolean installed,Boolean enabled,boolean connected,List<String> other){
            this.component=component;this.installed=installed;this.enabled=enabled;this.connected=connected;
            otherMouseServices=Collections.unmodifiableList(new ArrayList<>(other));
        }
    }
    static final class Snapshot {
        final Accessibility accessibility;
        final String packageName,versionName,installer,initiator;
        final long versionCode;
        final Integer packageSource;
        final Boolean managedProfile,appsControlRestricted,debuggingRestricted;
        Snapshot(Accessibility accessibility,String packageName,String versionName,long versionCode,
                 String installer,String initiator,Integer packageSource,Boolean managedProfile,
                 Boolean appsControlRestricted,Boolean debuggingRestricted){
            this.accessibility=accessibility;this.packageName=packageName;this.versionName=versionName;this.versionCode=versionCode;
            this.installer=installer;this.initiator=initiator;this.packageSource=packageSource;this.managedProfile=managedProfile;
            this.appsControlRestricted=appsControlRestricted;this.debuggingRestricted=debuggingRestricted;
        }
    }

    static ComponentName component(Context context){return new ComponentName(context,PortAccessibility.class);}
    static Intent appInfoIntent(Context context){return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.getPackageName()));}

    static Accessibility accessibility(Context context){
        ComponentName own=component(context);Boolean installed=null,enabled=null;List<String> other=new ArrayList<>();
        AccessibilityManager manager=context.getSystemService(AccessibilityManager.class);
        if(manager!=null){
            try{
                installed=false;
                for(AccessibilityServiceInfo entry:manager.getInstalledAccessibilityServiceList()){
                    ServiceInfo info=entry.getResolveInfo()==null?null:entry.getResolveInfo().serviceInfo;
                    if(info==null)continue;
                    ComponentName candidate=new ComponentName(info.packageName,info.name);
                    if(own.equals(candidate))installed=true;
                    else if(info.packageName.equals("black.mouse.home")||info.packageName.equals("black.mouse.home.debug")||info.packageName.equals("black.mouse.port"))other.add(candidate.flattenToString());
                }
            }catch(RuntimeException ignored){installed=null;other.clear();}
            try{
                enabled=false;
                for(AccessibilityServiceInfo entry:manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)){
                    ServiceInfo info=entry.getResolveInfo()==null?null:entry.getResolveInfo().serviceInfo;
                    if(info!=null&&own.equals(new ComponentName(info.packageName,info.name))){enabled=true;break;}
                }
            }catch(RuntimeException ignored){enabled=null;}
        }
        return new Accessibility(own,installed,enabled,PortAccessibility.current()!=null,other);
    }

    @SuppressWarnings("deprecation") static Snapshot read(Context context){
        PackageManager packages=context.getPackageManager();String name=context.getPackageName(),version="",installer=null,initiator=null;
        long code=-1;Integer source=null;Boolean managed=null,apps=null,debugging=null;
        try{PackageInfo info=packages.getPackageInfo(name,0);version=info.versionName;code=Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;}
        catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
        try{
            if(Build.VERSION.SDK_INT>=30){InstallSourceInfo info=packages.getInstallSourceInfo(name);installer=info.getInstallingPackageName();initiator=info.getInitiatingPackageName();if(Build.VERSION.SDK_INT>=33)source=info.getPackageSource();}
            else installer=packages.getInstallerPackageName(name);
        }catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
        UserManager users=context.getSystemService(UserManager.class);
        if(users!=null){
            if(Build.VERSION.SDK_INT>=30){try{managed=users.isManagedProfile();}catch(RuntimeException ignored){}}
            try{apps=users.hasUserRestriction(UserManager.DISALLOW_APPS_CONTROL);}catch(RuntimeException ignored){}
            try{debugging=users.hasUserRestriction(UserManager.DISALLOW_DEBUGGING_FEATURES);}catch(RuntimeException ignored){}
        }
        return new Snapshot(accessibility(context),name,version,code,installer,initiator,source,managed,apps,debugging);
    }

    static String yesNo(Context context,Boolean value){return context.getString(value==null?R.string.port_diagnostic_unknown:value?R.string.port_diagnostic_yes:R.string.port_diagnostic_no);}
    private static String known(Context context,String value){return value==null||value.isEmpty()?context.getString(R.string.port_diagnostic_unknown):value;}
    private static String source(Context context,Integer value){
        if(value==null)return context.getString(R.string.port_diagnostic_unknown);
        int resource;
        switch(value){
            case PackageInstaller.PACKAGE_SOURCE_STORE:resource=R.string.port_source_store;break;
            case PackageInstaller.PACKAGE_SOURCE_LOCAL_FILE:resource=R.string.port_source_local_file;break;
            case PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE:resource=R.string.port_source_downloaded_file;break;
            case PackageInstaller.PACKAGE_SOURCE_OTHER:resource=R.string.port_source_other;break;
            default:resource=R.string.port_diagnostic_unknown;
        }
        return context.getString(resource);
    }
    static String identity(Context context,Snapshot value){return context.getString(R.string.port_service_identity,
            context.getString(R.string.port_accessibility_name),known(context,value.versionName),value.packageName);}
    static String text(Context context,Snapshot value,String screenStage,String controlStage){
        StringBuilder text=new StringBuilder(identity(context,value)).append('\n')
                .append(context.getString(R.string.port_diagnostic_component,value.accessibility.component.flattenToString())).append('\n')
                .append(context.getString(R.string.port_diagnostic_version_code,value.versionCode)).append("\n\n")
                .append(context.getString(R.string.port_diagnostic_android,Build.VERSION.RELEASE,Build.VERSION.SDK_INT)).append('\n')
                .append(context.getString(R.string.port_diagnostic_device,Build.MANUFACTURER,Build.MODEL)).append('\n')
                .append(context.getString(R.string.port_diagnostic_build,Build.DISPLAY)).append("\n\n")
                .append(screenStage).append('\n').append(controlStage).append('\n')
                .append(context.getString(R.string.port_diagnostic_installed,yesNo(context,value.accessibility.installed))).append('\n')
                .append(context.getString(R.string.port_diagnostic_enabled,yesNo(context,value.accessibility.enabled))).append('\n')
                .append(context.getString(R.string.port_diagnostic_connected,yesNo(context,value.accessibility.connected))).append("\n\n")
                .append(context.getString(R.string.port_diagnostic_installer,known(context,value.installer))).append('\n')
                .append(context.getString(R.string.port_diagnostic_initiator,known(context,value.initiator))).append('\n')
                .append(context.getString(R.string.port_diagnostic_source,source(context,value.packageSource))).append('\n')
                .append(context.getString(R.string.port_diagnostic_source_note)).append("\n\n")
                .append(context.getString(R.string.port_diagnostic_managed,yesNo(context,value.managedProfile))).append('\n')
                .append(context.getString(R.string.port_diagnostic_apps_restricted,yesNo(context,value.appsControlRestricted))).append('\n')
                .append(context.getString(R.string.port_diagnostic_debugging_restricted,yesNo(context,value.debuggingRestricted))).append('\n')
                .append(context.getString(R.string.port_diagnostic_restriction_unknown));
        if(!value.accessibility.otherMouseServices.isEmpty())text.append("\n\n").append(context.getString(R.string.port_diagnostic_other_services))
                .append('\n').append(String.join("\n",value.accessibility.otherMouseServices));
        return text.toString();
    }
    private PortDiagnostics(){}
}
