package black.mouse.port;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Production input parser and Unicode edit outcomes; all examples are synthetic. */
public final class InputTest {
    private static int count;
    private static final String ID="0123456789abcdef0123456789abcdef";
    interface Action{void run()throws Exception;}
    static void test(String name,Action test)throws Exception{test.run();count++;System.out.println("PORT_INPUT_PASS "+name);}
    static void check(boolean value){if(!value)throw new AssertionError("Input assertion failed");}
    static void rejects(Action action)throws Exception{try{action.run();}catch(IllegalArgumentException expected){return;}throw new AssertionError("Invalid input accepted");}
    static Map<String,Object> gesture(){return Wire.obj("type","input","id",ID,"kind","gesture","points",List.of(Wire.obj("x",0,"y",10000),Wire.obj("x",10000,"y",0)),"durationMs",1000,"width",720,"height",1080);}
    static Map<String,Object> touch(String action){return Wire.obj("type","input","id",ID,"kind","touch","action",action,"x",3333,"y",4444,"width",720,"height",1080);}
    static Map<String,Object> text(String value){return Wire.obj("type","input","id",ID,"kind","text","text",value);}
    static void edit(String before,int from,int to,String key,String insertion,String after,int first,int last){TextEdits.Edit e=TextEdits.create(before,from,to,key,insertion);check(e.text.equals(after)&&e.start==first&&e.end==last);}
    static final class Target implements FocusedInput.Target {
        boolean refreshed=true,protectedField=false,focused=true,editable=true,enabled=true,visible=true;int reads,writes;String text="ordinary";
        Runnable onRefresh=()->{};
        public boolean refresh(){reads++;onRefresh.run();return refreshed;}
        public boolean protectedField(){return protectedField;}public boolean focused(){return focused;}
        public boolean editable(){return editable;}public boolean enabled(){return enabled;}public boolean visible(){return visible;}
        String mutate(){writes++;text+="must-not-enter";return "ok";}
    }
    public static void main(String[] args)throws Exception{
        test("encrypted-unicode-input-roundtrip",()->{try(SecurePeer mac=new SecurePeer(false);SecurePeer phone=new SecurePeer(true)){mac.acceptHello(phone.hello());phone.acceptHello(mac.hello());String value="Проверка🙂漢字\nnext";InputProtocol.Request request=InputProtocol.parse(phone.open(mac.seal(text(value))));check(request.text.equals(value)&&request.id.equals(ID));Map<String,Object> result=mac.open(phone.seal(InputProtocol.result(request.id,"ok")));check(result.get("ok").equals(true)&&result.get("id").equals(ID));}});
        test("actual-swipe-coordinates-and-duration",()->{InputProtocol.Request r=InputProtocol.parse(gesture());check(r.points.size()==2&&r.points.get(1).x==10000&&r.durationMs==1000&&r.width==720&&r.height==1080);});
        test("live-touch-actions-roundtrip",()->{for(String action:List.of("down","move","up","cancel")){InputProtocol.Request r=InputProtocol.parse(Wire.parse(Wire.json(touch(action)),4096));check(r.action.equals(action)&&r.x==3333&&r.y==4444&&r.width==720);}});
        test("reject-command-injection-and-malformed-geometry",()->{Map<String,Object> m=gesture();m.put("command","input tap 1 2");rejects(()->InputProtocol.parse(m));for(int duration:new int[]{0,39,3001}){Map<String,Object> n=gesture();n.put("durationMs",duration);rejects(()->InputProtocol.parse(n));}for(Object coordinate:new Object[]{-1,10001,0.25,"123"}){Map<String,Object> n=gesture();n.put("points",List.of(Wire.obj("x",coordinate,"y",0)));rejects(()->InputProtocol.parse(n));}for(int size:new int[]{1,4097}){Map<String,Object> n=gesture();n.put("width",size);rejects(()->InputProtocol.parse(n));}});
        test("reject-unbounded-path-and-invalid-touch",()->{for(int n:new int[]{0,65}){Map<String,Object> m=gesture();List<Object> points=new ArrayList<>();for(int i=0;i<n;i++)points.add(Wire.obj("x",i,"y",i));m.put("points",points);rejects(()->InputProtocol.parse(m));}Map<String,Object> badAction=touch("hover");rejects(()->InputProtocol.parse(badAction));Map<String,Object> extra=touch("down");extra.put("button","secondary");rejects(()->InputProtocol.parse(extra));});
        test("utf8-boundary-nul-surrogates",()->{check(InputProtocol.parse(text("🙂".repeat(1024))).text.length()==2048);for(String s:new String[]{"","🙂".repeat(1025),"x\0y","\ud800"})rejects(()->InputProtocol.parse(text(s)));});
        test("only-implemented-navigation-keys",()->{for(String key:InputProtocol.KEYS)check(InputProtocol.parse(Wire.obj("type","input","id",ID,"kind","key","key",key)).key.equals(key));rejects(()->InputProtocol.parse(Wire.obj("type","input","id",ID,"kind","key","key","power")));rejects(()->InputProtocol.parse(Wire.obj("type","input","id",ID,"kind","shell","command","id")));});
        test("native-consent-lock-revocation-gates",()->{check(InputProtocol.gate(true,true,true,true,false,true).equals("ok"));check(InputProtocol.gate(false,true,true,true,false,true).equals("stale-session"));check(InputProtocol.gate(true,false,true,true,false,true).equals("not-ready"));check(InputProtocol.gate(true,true,false,true,false,true).equals("consent-required"));check(InputProtocol.gate(true,true,true,false,false,true).equals("accessibility-unavailable"));check(InputProtocol.gate(true,true,true,true,true,true).equals("locked"));check(InputProtocol.gate(true,true,true,true,false,false).equals("not-ready"));});
        test("stale-ordinary-focus-is-refreshed-before-input-effect",()->{
            Target target=new Target();target.onRefresh=()->target.focused=false;
            String denied=FocusedInput.perform(target,()->"ok",target::mutate);
            check(denied.equals("secure-field")&&target.reads==1&&target.writes==0&&target.text.equals("ordinary"));
        });
        test("fresh-protected-obsolete-disabled-hidden-and-noneditable-targets-have-no-effect",()->{
            for(int state=0;state<6;state++){
                final int selected=state;Target target=new Target();target.onRefresh=()->{switch(selected){
                    case 0:target.protectedField=true;break;case 1:target.refreshed=false;break;
                    case 2:target.focused=false;break;case 3:target.editable=false;break;
                    case 4:target.enabled=false;break;case 5:target.visible=false;break;default:throw new AssertionError();
                }};
                String denied=FocusedInput.perform(target,()->"ok",target::mutate);
                check(denied.equals(state<3?"secure-field":"unsupported")&&target.writes==0&&target.text.equals("ordinary"));
            }
        });
        test("permission-is-rechecked-after-target-refresh-before-mutation",()->{
            for(String reason:List.of("locked","consent-required","stale-session","cancelled")){
                Target target=new Target();String[] permission={"ok"};target.onRefresh=()->permission[0]=reason;
                check(FocusedInput.perform(target,()->permission[0],target::mutate).equals(reason));
                check(target.reads==1&&target.writes==0&&target.text.equals("ordinary"));
                Target initiallyDenied=new Target();
                check(FocusedInput.perform(initiallyDenied,()->reason,initiallyDenied::mutate).equals(reason));
                check(initiallyDenied.reads==0&&initiallyDenied.writes==0);
            }
        });
        test("allowed-edit-observes-refreshed-value-and-a-later-focus-loss-does-not-write-again",()->{
            Target target=new Target();target.onRefresh=()->target.text="latest🙂";
            String accepted=FocusedInput.perform(target,()->"ok",()->{
                TextEdits.Edit change=TextEdits.create(target.text,target.text.length(),target.text.length(),"","Я");
                target.writes++;target.text=change.text;return "ok";
            });
            check(accepted.equals("ok")&&target.text.equals("latest🙂Я")&&target.writes==1);
            target.onRefresh=()->target.focused=false;
            check(FocusedInput.perform(target,()->"ok",target::mutate).equals("secure-field"));
            check(target.text.equals("latest🙂Я")&&target.writes==1);
        });
        test("unicode-insert-selection-and-surrogate-delete",()->{edit("ab",1,1,"","🙂Я","a🙂Яb",4,4);edit("a🙂b",1,3,"","漢","a漢b",2,2);edit("a🙂b",3,3,"backspace",null,"ab",1,1);edit("a🙂b",1,1,"delete",null,"ab",1,1);rejects(()->TextEdits.create("a🙂b",2,2,"backspace",null));});
        test("cursor-keys-select-all-and-multiline",()->{edit("a🙂b",3,3,"left",null,"a🙂b",1,1);edit("a🙂b",1,1,"right",null,"a🙂b",3,3);edit("a🙂b",1,3,"right",null,"a🙂b",3,3);edit("a🙂b",1,3,"left",null,"a🙂b",1,1);edit("ab\n🙂cd",2,2,"down",null,"ab\n🙂cd",6,6);edit("ab\n🙂cd",6,6,"up",null,"ab\n🙂cd",2,2);edit("ab",1,1,"select-all",null,"ab",0,2);edit("ab",1,1,"enter",null,"a\nb",2,2);});
        test("field-bounds-and-unrepresentable-selection-refused",()->{rejects(()->TextEdits.create("abc",-1,-1,"","x"));rejects(()->TextEdits.create("abc",0,4,"delete",null));rejects(()->TextEdits.create("x".repeat(TextEdits.MAX_TEXT),0,0,"","x"));edit("",0,0,"backspace",null,"",0,0);edit("",0,0,"delete",null,"",0,0);});
        test("empty-accessibility-hint-is-not-field-content",()->{
            TextEdits.Value empty=TextEdits.accessibilityValue("Native Unicode text",true,-1,-1);check(empty.text.isEmpty()&&empty.start==0&&empty.end==0);
            TextEdits.Edit inserted=TextEdits.create(empty.text,empty.start,empty.end,"","Mouse49 Привет 🙂");check(inserted.text.equals("Mouse49 Привет 🙂")&&inserted.start==inserted.text.length());
            TextEdits.Value literal=TextEdits.accessibilityValue("Native Unicode text",false,0,0);check(literal.text.equals("Native Unicode text"));
            TextEdits.Value unknown=TextEdits.accessibilityValue("actual text",false,-1,-1);rejects(()->TextEdits.create(unknown.text,unknown.start,unknown.end,"","x"));
            TextEdits.Value partial=TextEdits.accessibilityValue("Hint",true,-1,0);rejects(()->TextEdits.create(partial.text,partial.start,partial.end,"","x"));
        });
        test("set-text-caret-readback-needs-no-redundant-selection",()->{
            TextEdits.Edit inserted=TextEdits.create("ab",2,2,"","🙂Я");
            check(TextEdits.accessibilityValue("ab🙂Я",false,5,5).matches(inserted));
            check(!TextEdits.accessibilityValue("ab🙂Я",false,0,0).matches(inserted));
            check(!TextEdits.accessibilityValue("ab🙂Z",false,5,5).matches(inserted));
            TextEdits.Edit middle=TextEdits.create("ab",1,1,"","Я");check(!TextEdits.accessibilityValue("aЯb",false,3,3).matches(middle));check(TextEdits.accessibilityValue("aЯb",false,2,2).matches(middle));
        });
        test("deleting-last-codepoint-restores-hint-and-empty-caret",()->{
            TextEdits.Edit removed=TextEdits.create("🙂",2,2,"backspace",null);check(removed.text.isEmpty()&&removed.start==0&&removed.end==0);
            check(TextEdits.accessibilityValue("Native Unicode text",true,-1,-1).matches(removed));
            check(TextEdits.accessibilityValue(null,false,-1,-1).matches(removed));
            check(!TextEdits.accessibilityValue("Native Unicode text",false,-1,-1).matches(removed));
            check(!TextEdits.accessibilityValue("",false,-1,0).matches(removed));
        });
        test("negative-result-is-correlated-and-reason-bounded",()->{for(String reason:InputProtocol.REASONS){Map<String,Object> result=InputProtocol.result(ID,reason);check(result.size()==4&&result.get("id").equals(ID)&&result.get("ok").equals(reason.equals("ok")));}rejects(()->InputProtocol.result(ID,"any-error-message"));rejects(()->InputProtocol.result("bad", "ok"));});
        test("observed-lock-invalidates-queued-frame-through-fast-wake",()->{
            for(int sentBeforeLock:new int[]{0,1}){
                ScreenEpoch epoch=new ScreenEpoch();long first=epoch.prepare(epoch.current(),()->{});
                List<Runnable> queued=new ArrayList<>();List<Map<String,Object>> written=new ArrayList<>();
                byte[] frame=new byte[ScreenFrames.CHUNK_BYTES+1];
                ScreenFrames.emit(frame,7,100,true,false,packet->queued.add(()->{if(epoch.valid(first))written.add(packet);}));
                for(int i=0;i<sentBeforeLock;i++)queued.get(i).run();
                long locked=epoch.observeLock(true);check(locked!=ScreenEpoch.NONE&&!epoch.active());
                check(epoch.observeLock(false)==ScreenEpoch.NONE&&!epoch.valid(first));
                for(int i=sentBeforeLock;i<queued.size();i++)queued.get(i).run();
                check(written.size()==sentBeforeLock);
                check(epoch.prepare(locked,()->{throw new AssertionError("Reset before main pause");})==ScreenEpoch.NONE);
                List<String> order=new ArrayList<>();long[] resume={ScreenEpoch.NONE};
                check(epoch.acknowledgePause(locked,()->{order.add("pause");resume[0]=epoch.current();}));
                long next=epoch.prepare(resume[0],()->order.add("reset"));
                check(next>first&&epoch.valid(next)&&!epoch.valid(first)&&order.equals(List.of("pause","reset")));
                for(Runnable old:queued)old.run();check(written.size()==sentBeforeLock);
                ScreenFrames.emit(frame,1,200,true,false,packet->{if(epoch.valid(next))written.add(packet);});
                check(written.size()==sentBeforeLock+2&&Wire.integer(written.get(sentBeforeLock).get("sequence"))==1);
            }
        });
        test("stale-lock-callback-and-explicit-pause-do-not-revive-a-stream",()->{
            ScreenEpoch epoch=new ScreenEpoch();long first=epoch.prepare(epoch.current(),()->{});
            long locked=epoch.observeLock(true);epoch.pause(()->{});
            long next=epoch.prepare(epoch.current(),()->{});check(epoch.valid(next));
            check(!epoch.acknowledgePause(locked,()->{throw new AssertionError("Stale main callback");}));
            check(epoch.prepare(first,()->{throw new AssertionError("Stale encoder callback");})==ScreenEpoch.NONE);
            epoch.pause(()->{});long manual=epoch.current();
            check(!epoch.active()&&epoch.observeLock(false)==ScreenEpoch.NONE);
            check(!epoch.acknowledgePause(manual,()->{throw new AssertionError("Manual pause treated as lock");}));
            epoch.pause(()->{});
            check(epoch.prepare(manual,()->{throw new AssertionError("Explicit pause did not cancel queued resume");})==ScreenEpoch.NONE);
            long resumed=epoch.prepare(epoch.current(),()->{});check(epoch.valid(resumed));
            epoch.close();check(!epoch.valid(resumed)&&epoch.observeLock(true)==ScreenEpoch.NONE);
            check(epoch.prepare(epoch.current(),()->{throw new AssertionError("Closed stream reset");})==ScreenEpoch.NONE);
        });
        test("encoder-reset-waits-for-main-pause-acknowledgement",()->{
            ScreenEpoch epoch=new ScreenEpoch();epoch.prepare(epoch.current(),()->{});long locked=epoch.observeLock(true);
            List<String> order=new ArrayList<>();java.util.concurrent.CountDownLatch started=new java.util.concurrent.CountDownLatch(1),finished=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.atomic.AtomicLong next=new java.util.concurrent.atomic.AtomicLong(ScreenEpoch.NONE);
            check(epoch.acknowledgePause(locked,()->{
                order.add("pause");long expected=epoch.current();
                Thread encoder=new Thread(()->{started.countDown();try{next.set(epoch.prepare(expected,()->order.add("reset")));}finally{finished.countDown();}});encoder.setDaemon(true);encoder.start();
                try{check(started.await(5,java.util.concurrent.TimeUnit.SECONDS));check(!finished.await(30,java.util.concurrent.TimeUnit.MILLISECONDS));}
                catch(InterruptedException error){Thread.currentThread().interrupt();throw new AssertionError(error);}
                order.add("pause-complete");
            }));
            check(finished.await(5,java.util.concurrent.TimeUnit.SECONDS));check(epoch.valid(next.get()));
            check(order.equals(List.of("pause","pause-complete","reset")));
        });
        System.out.println("PORT_INPUT_TESTS_PASS "+count);
    }
}
