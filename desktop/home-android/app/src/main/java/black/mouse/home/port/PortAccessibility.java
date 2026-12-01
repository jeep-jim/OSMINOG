package black.mouse.home.port;

import black.mouse.home.R;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.text.InputType;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Only a visible phone opt-in and an authenticated, live screen can use this service. */
public final class PortAccessibility extends AccessibilityService {
    private static volatile PortAccessibility current;
    private GestureRun gesture;
    private LiveTouch live;
    private PendingEdit edit;
    public static PortAccessibility current(){return current;}
    @Override protected void onServiceConnected(){super.onServiceConnected();current=this;PortService owner=PortService.current;if(owner!=null)owner.accessibilityChanged(true);}
    @Override public void onAccessibilityEvent(AccessibilityEvent event){
        PortService owner=PortService.current;
        if(event!=null&&event.getEventType()==AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED){if(owner!=null)owner.cancelInput("screen-changed");else cancelInput("screen-changed");}
        else if(event!=null&&event.getEventType()==AccessibilityEvent.TYPE_VIEW_FOCUSED&&sensitiveFocus()){if(owner!=null)owner.cancelInput("secure-field");else cancelInput("secure-field");}
        if(owner!=null)owner.refreshControl();
    }
    @Override public void onInterrupt(){cancelInput("cancelled");}
    @Override public boolean onUnbind(Intent intent){unavailable();return super.onUnbind(intent);}
    @Override public void onDestroy(){unavailable();super.onDestroy();}
    private void unavailable(){if(current==this)current=null;cancelInput("accessibility-unavailable");PortService owner=PortService.current;if(owner!=null)owner.accessibilityChanged(false);}
    void cancelInput(String reason){if(gesture!=null)gesture.cancel(reason);if(live!=null)live.cancel(reason);if(edit!=null)edit.finish(reason);}
    void execute(PortService.InputTicket ticket,InputProtocol.Request input,Consumer<String> result){
        String denied=ticket.reason();if(!denied.equals("ok")){result.accept(denied);return;}
        if(current!=this){result.accept("accessibility-unavailable");return;}
        if(gesture!=null||edit!=null||live!=null&&!input.kind.equals("touch")){result.accept("busy");return;}
        try{
            if(input.kind.equals("touch")){touch(ticket,input,result);return;}
            if(input.kind.equals("gesture")){gesture(ticket,input,result);return;}
            if(input.kind.equals("key")){
                int global=input.key.equals("back")?GLOBAL_ACTION_BACK:input.key.equals("home")?GLOBAL_ACTION_HOME:input.key.equals("recents")?GLOBAL_ACTION_RECENTS:0;
                if(global!=0){result.accept(performGlobalAction(global)?"ok":"unsupported");return;}
            }
            text(ticket,input,result);
        }catch(Exception error){result.accept("unsupported");}
    }
    private boolean protectedPackage(CharSequence value){String name=value==null?"":value.toString();return name.equals(getPackageName())||name.equals("black.mouse.port")||name.equals("com.android.settings")||name.equals("com.android.systemui")||name.equals("com.android.permissioncontroller")||name.equals("com.google.android.permissioncontroller")||name.equals("com.android.packageinstaller")||name.equals("com.google.android.packageinstaller");}
    private boolean ownPackage(CharSequence value){return value!=null&&getPackageName().contentEquals(value);}
    static boolean secure(AccessibilityNodeInfo node){
        if(node.isPassword()||Build.VERSION.SDK_INT>=34&&node.isAccessibilityDataSensitive())return true;
        int type=node.getInputType(),kind=type&InputType.TYPE_MASK_CLASS,variation=type&InputType.TYPE_MASK_VARIATION;
        return kind==InputType.TYPE_CLASS_TEXT&&(variation==InputType.TYPE_TEXT_VARIATION_PASSWORD||variation==InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD||variation==InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)||kind==InputType.TYPE_CLASS_NUMBER&&variation==InputType.TYPE_NUMBER_VARIATION_PASSWORD;
    }
    private boolean sensitiveFocus(){AccessibilityNodeInfo focused=findFocus(AccessibilityNodeInfo.FOCUS_INPUT);if(focused==null)return false;try{
        if(secure(focused))return true;
        if(ownPackage(focused.getPackageName())){PortBrowserAccess.Snapshot grant=PortBrowserAccess.snapshot();return grant==null||!browserTextAllowed(focused,grant.generation);}
        return protectedPackage(focused.getPackageName());
    }finally{focused.recycle();}}
    private boolean browserTextAllowed(AccessibilityNodeInfo node,long generation){
        AccessibilityNodeInfo root=getRootInActiveWindow();if(root==null)return false;
        try{return PortBrowserAccess.allowsTextNode(node,generation,root);}finally{root.recycle();}
    }
    private List<Rect> protectedAreas(AccessibilityNodeInfo root,PortBrowserAccess.Scope browser){
        List<Rect> areas=new ArrayList<>();if(browser!=null)areas.addAll(browser.nativeAreas);
        List<AccessibilityNodeInfo> queue=new ArrayList<>();queue.add(root);int at=0;
        try{while(at<queue.size()&&at<512){AccessibilityNodeInfo node=queue.get(at++);
            boolean ownWeb=browser!=null&&browser.grant.owns(node);
            if(secure(node)||!ownWeb&&protectedPackage(node.getPackageName())||browser!=null&&!ownWeb){Rect rect=new Rect();node.getBoundsInScreen(rect);if(!rect.isEmpty())areas.add(rect);}
            int count=Math.min(node.getChildCount(),512-queue.size());if(count<node.getChildCount()){Rect unknown=new Rect();node.getBoundsInScreen(unknown);if(!unknown.isEmpty())areas.add(unknown);}for(int i=0;i<count;i++){AccessibilityNodeInfo child=node.getChild(i);if(child!=null)queue.add(child);}
        }}finally{for(AccessibilityNodeInfo node:queue)if(node!=root)node.recycle();}
        return areas;
    }
    @SuppressWarnings("deprecation") private void gesture(PortService.InputTicket ticket,InputProtocol.Request input,Consumer<String> result){
        if(sensitiveFocus()){result.accept("secure-field");return;}
        DisplayMetrics display=new DisplayMetrics();getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(display);
        if(!ticket.capture.matches(input.width,input.height,display.widthPixels,display.heightPixels)){result.accept("screen-changed");return;}
        AccessibilityNodeInfo root=getRootInActiveWindow();if(root==null){result.accept("unsupported");return;}
        float[][] points=new float[input.points.size()][2];for(int i=0;i<input.points.size();i++){InputProtocol.Point point=input.points.get(i);points[i][0]=(float)((display.widthPixels-1)*(point.x/10000.0));points[i][1]=(float)((display.heightPixels-1)*(point.y/10000.0));}
        PortBrowserAccess.Scope browser=null;long browserGeneration=0;
        try{
            if(ownPackage(root.getPackageName())){browser=PortBrowserAccess.forRoot(root);if(browser==null){result.accept("secure-field");return;}browserGeneration=browser.grant.generation;}
            else if(protectedPackage(root.getPackageName())){result.accept("secure-field");return;}
            List<Rect> areas=protectedAreas(browser==null?root:browser.webRoot,browser);
            for(int i=0;i<points.length;i++){
                float[] p=points[i],before=points[Math.max(0,i-1)];Rect span=new Rect((int)Math.floor(Math.min(p[0],before[0])),(int)Math.floor(Math.min(p[1],before[1])),(int)Math.ceil(Math.max(p[0],before[0]))+1,(int)Math.ceil(Math.max(p[1],before[1]))+1);
                if(browser!=null&&!browser.contains(span)){result.accept("secure-field");return;}
                for(Rect area:areas)if(Rect.intersects(area,span)){result.accept("secure-field");return;}
            }
        }finally{if(browser!=null)browser.close();root.recycle();}
        gesture=new GestureRun(ticket,points,input.durationMs,result,browserGeneration);gesture.next();
    }
    private static TextEdits.Value textValue(AccessibilityNodeInfo node){return TextEdits.accessibilityValue(node.getText(),node.isShowingHintText(),node.getTextSelectionStart(),node.getTextSelectionEnd());}
    private final class TextTarget implements FocusedInput.Target {
        final AccessibilityNodeInfo node;final long browserGeneration;
        TextTarget(AccessibilityNodeInfo node){this.node=node;PortBrowserAccess.Snapshot grant=PortBrowserAccess.snapshot();browserGeneration=ownPackage(node.getPackageName())?(grant==null?-1:grant.generation):0;}
        @Override public boolean refresh(){
            AccessibilityNodeInfo focused=findFocus(AccessibilityNodeInfo.FOCUS_INPUT),root=null;
            if(focused==null)return false;
            try{
                // findFocus may return a cached previous focus. Refresh it
                // before comparing identity, then refresh the retained target.
                if(!focused.refresh()||!focused.isFocused()||!focused.equals(node))return false;
                root=getRootInActiveWindow();
                return root!=null&&root.getWindowId()==node.getWindowId()&&node.refresh();
            }finally{focused.recycle();if(root!=null)root.recycle();}
        }
        @Override public boolean protectedField(){return secure(node)||(ownPackage(node.getPackageName())?!browserTextAllowed(node,browserGeneration):protectedPackage(node.getPackageName()));}
        @Override public boolean focused(){return node.isFocused();}
        @Override public boolean editable(){return node.isEditable();}
        @Override public boolean enabled(){return node.isEnabled();}
        @Override public boolean visible(){return node.isVisibleToUser();}
    }
    private void text(PortService.InputTicket ticket,InputProtocol.Request input,Consumer<String> result){
        AccessibilityNodeInfo node=findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if(node==null){result.accept("unsupported");return;}
        try{
            TextTarget target=new TextTarget(node);String denied=FocusedInput.check(target,ticket::reason);
            if(!denied.equals("ok")){result.accept(denied);return;}
            if(input.kind.equals("key")&&input.key.equals("enter")&&Build.VERSION.SDK_INT>=30&&node.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER)){
                result.accept(FocusedInput.perform(target,ticket::reason,()->target.node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId())?"ok":"unsupported"));return;
            }
            if(input.kind.equals("key")&&input.key.equals("enter")&&!node.isMultiLine()){result.accept("unsupported");return;}
            PendingEdit pending=new PendingEdit(ticket,target,input,result);edit=pending;node=null;pending.start();
        }finally{if(node!=null)node.recycle();}
    }
    @SuppressWarnings("deprecation") private void touch(PortService.InputTicket ticket,InputProtocol.Request input,Consumer<String> result){
        if(input.action.equals("cancel")){if(live==null){result.accept("ok");return;}live.commandCancel(result);return;}
        if(input.action.equals("down")&&live!=null){result.accept("busy");return;}if(!input.action.equals("down")&&live==null){result.accept("cancelled");return;}
        if(live!=null&&live.dispatching){result.accept("busy");return;}
        if(sensitiveFocus()){if(live!=null)live.cancel("secure-field");result.accept("secure-field");return;}
        DisplayMetrics display=new DisplayMetrics();getSystemService(WindowManager.class).getDefaultDisplay().getRealMetrics(display);
        if(!ticket.capture.matches(input.width,input.height,display.widthPixels,display.heightPixels)){if(live!=null)live.cancel("screen-changed");result.accept("screen-changed");return;}
        float x=(float)((display.widthPixels-1)*(input.x/10000.0)),y=(float)((display.heightPixels-1)*(input.y/10000.0));
        AccessibilityNodeInfo root=getRootInActiveWindow();if(root==null){if(live!=null)live.cancel("unsupported");result.accept("unsupported");return;}
        PortBrowserAccess.Scope browser=null;long browserGeneration=0;
        try{float priorX=live==null?x:live.x,priorY=live==null?y:live.y;Rect span=new Rect((int)Math.floor(Math.min(priorX,x)),(int)Math.floor(Math.min(priorY,y)),(int)Math.ceil(Math.max(priorX,x))+1,(int)Math.ceil(Math.max(priorY,y))+1);
            boolean own=ownPackage(root.getPackageName());if(own){browser=PortBrowserAccess.forRoot(root);if(browser!=null)browserGeneration=browser.grant.generation;}
            boolean prohibited=own?browser==null||!browser.contains(span):protectedPackage(root.getPackageName());
            if(live!=null&&live.browserGeneration!=browserGeneration)prohibited=true;
            if(!prohibited)for(Rect area:protectedAreas(browser==null?root:browser.webRoot,browser))if(Rect.intersects(area,span)){prohibited=true;break;}
            if(prohibited){if(live!=null)live.cancel("secure-field");result.accept("secure-field");return;}
        }finally{if(browser!=null)browser.close();root.recycle();}
        if(live==null)live=new LiveTouch(ticket,x,y,browserGeneration);live.command(ticket,input.action,x,y,result);
    }
    private final class PendingEdit {
        final PortService.InputTicket ticket;final TextTarget target;final AccessibilityNodeInfo node;final InputProtocol.Request input;final Consumer<String> result;TextEdits.Edit change;boolean done=false,selectionSent=false;int attempts;
        PendingEdit(PortService.InputTicket ticket,TextTarget target,InputProtocol.Request input,Consumer<String> result){this.ticket=ticket;this.target=target;this.node=target.node;this.input=input;this.result=result;}
        void start(){try{
            String applied=FocusedInput.perform(target,ticket::reason,()->{
                // Calculate from the fresh value and caret inside the guarded
                // action, never from the earlier findFocus snapshot.
                TextEdits.Value value=textValue(node);
                change=TextEdits.create(value.text,value.start,value.end,input.key,input.kind.equals("text")?input.text:null);
                if(!change.changed)return "ok";
                Bundle args=new Bundle();args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,change.text);
                return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,args)?"ok":"unsupported";
            });
            if(!applied.equals("ok")){finish(applied);return;}verify();
        }catch(Exception error){finish("unsupported");}
        }
        void verify(){if(done)return;String denied=FocusedInput.check(target,ticket::reason);if(!denied.equals("ok")){finish(denied);return;}
            TextEdits.Value observed=textValue(node);
            // ACTION_SET_TEXT already moves the caret to the end. TextView
            // returns false for a redundant ACTION_SET_SELECTION; only the
            // independently refreshed value/caret determine success.
            if(observed.matches(change)){finish("ok");return;}
            if(observed.text.equals(change.text)&&!selectionSent){
                String applied=FocusedInput.perform(target,ticket::reason,()->{
                    if(!textValue(node).text.equals(change.text))return "cancelled";
                    Bundle args=new Bundle();args.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT,change.start);args.putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT,change.end);selectionSent=true;
                    return node.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION,args)?"ok":"unsupported";
                });
                if(!applied.equals("ok")&&!applied.equals("unsupported")){finish(applied);return;}
                denied=FocusedInput.check(target,ticket::reason);if(!denied.equals("ok")){finish(denied);return;}
                if(textValue(node).matches(change)){finish("ok");return;}
                if(!applied.equals("ok")){finish(applied);return;}
            }
            if(++attempts>=8){finish("unsupported");return;}ticket.service.main.postDelayed(this::verify,40);
        }
        void finish(String reason){if(done)return;done=true;if(edit==this)edit=null;node.recycle();result.accept(reason);}
    }
    /** One real pointer remains down between acknowledged, short Android strokes. */
    private final class LiveTouch {
        final PortService.InputTicket ticket;final long created=SystemClock.elapsedRealtime(),browserGeneration;
        GestureDescription.StrokeDescription previous;float x,y;boolean dispatching=false,done=false,releasePending=false;String cancellation;
        Consumer<String> pending,cancelReply;long idleAt;
        final Runnable deadline=()->{if(done)return;long now=SystemClock.elapsedRealtime();if(now>=idleAt||now-created>=30000)cancel("cancelled");else arm();};
        LiveTouch(PortService.InputTicket ticket,float x,float y,long browserGeneration){this.ticket=ticket;this.x=x;this.y=y;this.browserGeneration=browserGeneration;}
        void arm(){ticket.service.main.removeCallbacks(deadline);if(done)return;long delay=Math.min(idleAt-SystemClock.elapsedRealtime(),30000-(SystemClock.elapsedRealtime()-created));ticket.service.main.postDelayed(deadline,Math.max(1,delay));}
        void command(PortService.InputTicket request,String action,float nextX,float nextY,Consumer<String> reply){
            String reason=ticket.reason();if(!reason.equals("ok")||!request.reason().equals("ok")||request.owner!=ticket.owner||request.capture!=ticket.capture||request.epoch!=ticket.epoch){reply.accept(reason.equals("ok")?"cancelled":reason);cancel("cancelled");return;}
            if(browserGeneration!=0&&!PortBrowserAccess.isCurrent(browserGeneration)){reply.accept("screen-changed");cancel("screen-changed");return;}
            if(done||cancellation!=null){reply.accept("cancelled");return;}if(dispatching){reply.accept("busy");return;}pending=reply;idleAt=SystemClock.elapsedRealtime()+5000;arm();boolean up=action.equals("up");
            Path path=new Path();path.moveTo(x,y);if(nextX!=x||nextY!=y)path.lineTo(nextX,nextY);x=nextX;y=nextY;
            try{previous=previous==null?new GestureDescription.StrokeDescription(path,0,50,!up):previous.continueStroke(path,0,50,!up);dispatch(previous,up,false);}catch(Exception error){respond("unsupported");cancel("unsupported");}
        }
        void dispatch(GestureDescription.StrokeDescription stroke,boolean up,boolean release){dispatching=true;
            boolean accepted=dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(),new GestureResultCallback(){
                @Override public void onCompleted(GestureDescription description){dispatching=false;if(done)return;
                    if(release){finish(cancellation==null?"cancelled":cancellation);return;}
                    String reason=ticket.reason();if(browserGeneration!=0&&!PortBrowserAccess.isCurrent(browserGeneration))reason="screen-changed";if(!reason.equals("ok")&&cancellation==null)cancellation=reason;
                    respond(cancellation==null?"ok":cancellation);if(up){finish(cancellation==null?"ok":cancellation);return;}if(cancellation!=null)release();
                }
                @Override public void onCancelled(GestureDescription description){dispatching=false;finish(cancellation==null?"cancelled":cancellation);}
            },ticket.service.main);if(!accepted){dispatching=false;finish(cancellation==null?"unsupported":cancellation);}
        }
        void commandCancel(Consumer<String> reply){if(cancelReply!=null){reply.accept("busy");return;}cancelReply=reply;cancel("cancelled");}
        void cancel(String reason){if(done)return;cancellation=reason;ticket.service.main.removeCallbacks(deadline);if(!dispatching)release();}
        void release(){if(done||releasePending)return;releasePending=true;
            if(previous==null||current!=PortAccessibility.this){finish(cancellation==null?"cancelled":cancellation);return;}
            try{Path lift=new Path();lift.moveTo(x,y);dispatch(previous.continueStroke(lift,0,1,false),true,true);}catch(Exception error){finish(cancellation==null?"cancelled":cancellation);}
        }
        void respond(String reason){Consumer<String> reply=pending;pending=null;if(reply!=null)reply.accept(reason);}
        void finish(String reason){if(done)return;done=true;ticket.service.main.removeCallbacks(deadline);if(live==this)live=null;respond(reason);Consumer<String> reply=cancelReply;cancelReply=null;if(reply!=null)reply.accept("ok");}
    }
    /** Continued ≤50ms strokes let opt-out lift the existing pointer promptly. */
    private final class GestureRun {
        final PortService.InputTicket ticket;final float[][] points;final double[] distances;final double distance;final int duration;final Consumer<String> result;final long browserGeneration;
        GestureDescription.StrokeDescription previous;float[] end;int elapsed;boolean done=false,dispatching=false,releasing=false;String cancellation;
        GestureRun(PortService.InputTicket ticket,float[][] points,int duration,Consumer<String> result,long browserGeneration){this.ticket=ticket;this.points=points;this.duration=duration;this.result=result;this.browserGeneration=browserGeneration;distances=new double[points.length];for(int i=1;i<points.length;i++)distances[i]=distances[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);distance=distances[distances.length-1];end=points[0];}
        float[] at(int time){if(distance==0||points.length==1)return points[0];double position=distance*time/duration;int i=1;while(i<distances.length-1&&distances[i]<position)i++;double fraction=(position-distances[i-1])/Math.max(.00001,distances[i]-distances[i-1]);return new float[]{(float)(points[i-1][0]+(points[i][0]-points[i-1][0])*fraction),(float)(points[i-1][1]+(points[i][1]-points[i-1][1])*fraction)};}
        void next(){if(done)return;String denied=ticket.reason();if(browserGeneration!=0&&!PortBrowserAccess.isCurrent(browserGeneration))denied="screen-changed";if(!denied.equals("ok"))cancellation=denied;if(cancellation!=null){release();return;}
            int length=Math.min(50,duration-elapsed);Path path=new Path();path.moveTo(end[0],end[1]);float[] next=at(elapsed+length);if(next[0]!=end[0]||next[1]!=end[1])path.lineTo(next[0],next[1]);end=next;elapsed+=length;
            try{previous=previous==null?new GestureDescription.StrokeDescription(path,0,length,elapsed<duration):previous.continueStroke(path,0,length,elapsed<duration);dispatch(previous,false);}catch(Exception error){finish("unsupported");}
        }
        void dispatch(GestureDescription.StrokeDescription stroke,boolean release){dispatching=true;boolean accepted=dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(),new GestureResultCallback(){
            @Override public void onCompleted(GestureDescription description){dispatching=false;if(done)return;if(release){finish(cancellation==null?"cancelled":cancellation);return;}if(browserGeneration!=0&&!PortBrowserAccess.isCurrent(browserGeneration))cancellation="screen-changed";if(elapsed>=duration){finish(cancellation==null?ticket.reason():cancellation);return;}next();}
            @Override public void onCancelled(GestureDescription description){dispatching=false;finish(cancellation==null?"cancelled":cancellation);}
        },ticket.service.main);if(!accepted){dispatching=false;finish(release?cancellation==null?"cancelled":cancellation:"unsupported");}}
        void cancel(String reason){if(done)return;cancellation=reason;if(!dispatching)release();}
        void release(){if(done||releasing)return;if(previous==null||elapsed>=duration||current!=PortAccessibility.this){finish(cancellation==null?"cancelled":cancellation);return;}releasing=true;
            try{Path up=new Path();up.moveTo(end[0],end[1]);dispatch(previous.continueStroke(up,0,1,false),true);}catch(Exception error){finish(cancellation==null?"cancelled":cancellation);}
        }
        void finish(String reason){if(done)return;done=true;if(gesture==this)gesture=null;result.accept(reason);}
    }
}
