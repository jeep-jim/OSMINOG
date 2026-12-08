package black.mouse.tvlink;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/** Bounded receiver; owns authentication only, never stops media on disconnect. */
public final class TvServer implements AutoCloseable {
    public interface PairStore {
        String key(String pairId) throws Exception;
        void save(String pairId,String key,String label) throws Exception;
        void remove(String pairId) throws Exception;
        void clear() throws Exception;
    }
    public interface Listener {
        void onApproval(Approval request);
        default void onApprovalEnded(Approval request){}
        void onConnection(String label,boolean connected);
        default void onConnection(String pairId,String label,boolean connected){onConnection(label,connected);}
        void onCommand(Map<String,Object> command,java.util.function.BooleanSupplier stillAuthorized,Consumer<Map<String,Object>> reply);
    }
    public static final class Pairing {
        public final TvEndpoint endpoint;public final long expiresAtMillis;
        private Pairing(TvEndpoint endpoint,long expiry){this.endpoint=endpoint;this.expiresAtMillis=expiry;}
        @Override public String toString(){return "Mouse TV pairing (secret hidden)";}
    }
    public static final class Approval {
        public final String pairId,label;
        private final CompletableFuture<Boolean> decision=new CompletableFuture<>();
        private Approval(String id,String label){this.pairId=id;this.label=label;}
        public void approve(){decision.complete(true);}
        public void reject(){decision.complete(false);}
    }
    private final PairStore store;private final Listener listener;private final String deviceId,name;
    private final ServerSocket server=new ServerSocket();
    private final ThreadPoolExecutor workers=new ThreadPoolExecutor(4,4,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(4),r->{Thread t=new Thread(r,"mouse-tv-peer");t.setDaemon(true);return t;});
    private final Set<Session> sessions=Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final AtomicBoolean closed=new AtomicBoolean();
    private volatile Pairing pending;
    private volatile Session candidate,active;
    // Guarded by this. Connection callbacks must describe the last announced
    // controller, even when an older socket finishes closing after replacement.
    private Session announced;
    private volatile Map<String,Object> state=TvProtocol.idleState();

    public TvServer(String deviceId,String name,PairStore store,Listener listener) throws IOException {
        Wire.id(deviceId);Wire.label(name,128);this.deviceId=deviceId;this.name=name;this.store=store;this.listener=listener;
        server.setReuseAddress(true);server.bind(new InetSocketAddress(0),8);
        Thread accept=new Thread(this::listen,"mouse-tv-listener");accept.setDaemon(true);accept.start();
    }
    public int port(){return server.getLocalPort();}
    public String deviceId(){return deviceId;}
    public synchronized Pairing createPairing(String host){
        Wire.need(!closed.get(),"Receiver closed");cancelPairing();
        pending=new Pairing(new TvEndpoint(host,port(),Wire.randomId(),Wire.b64(Wire.randomBytes(32))),System.currentTimeMillis()+300000);return pending;
    }
    public synchronized void cancelPairing(){pending=null;Session old=candidate;candidate=null;if(old!=null)old.close();}
    public void disconnect(){Session current=active;if(current!=null)current.close();}
    public synchronized void revokeAll() throws Exception {
        store.clear();cancelPairing();for(Session s:sessions)s.close();
    }
    public void revoke(String pairId) throws Exception {
        Wire.id(pairId);store.remove(pairId);for(Session session:sessions)if(pairId.equals(session.pairId))session.close();
    }
    public void publishState(Map<String,Object> value){
        TvProtocol.validateState(value);state=Wire.copy(value);Session current=active;
        if(current!=null&&current.ready&&current.readyPublished)current.send(Wire.obj("type","state","state",state));
    }
    public Map<String,Object> state(){return Wire.copy(state);}
    private Map<String,Object> device(){return Wire.obj("id",deviceId,"name",name);}
    private void listen(){
        while(!closed.get())try{Socket socket=server.accept();socket.setTcpNoDelay(true);socket.setSoTimeout(10000);Session session=new Session(socket);sessions.add(session);try{workers.execute(session);}catch(RuntimeException full){session.close();}}
        catch(IOException error){if(!closed.get())close();}
    }
    @Override public synchronized void close(){
        if(!closed.compareAndSet(false,true))return;pending=null;candidate=null;
        try{server.close();}catch(IOException ignored){}for(Session s:sessions)s.close();workers.shutdownNow();
    }
    private final class Session implements Runnable,AutoCloseable {
        final Socket socket;final AtomicBoolean ended=new AtomicBoolean();final Object outputLock=new Object();
        final ThreadPoolExecutor outbound=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(64),r->{Thread t=new Thread(r,"mouse-tv-write");t.setDaemon(true);return t;});
        final LinkedHashMap<String,Map<String,Object>> results=new LinkedHashMap<>();
        volatile String pairId,label;volatile SecureChannel cipher;volatile boolean ready,readyPublished;
        volatile Approval approval;
        Session(Socket socket){this.socket=socket;}
        @Override public void run(){
            try {
                Map<String,Object> hello=Wire.read(socket.getInputStream());Wire.need(hello!=null,"Missing hello");
                Wire.keys(hello,"v","type","pairId","nonce");Wire.need(Wire.integer(hello.get("v"))==1&&"hello".equals(hello.get("type")),"Wrong protocol");
                pairId=Wire.id(hello.get("pairId"));byte[] clientNonce=Wire.un64(hello.get("nonce"),32,32),serverNonce=Wire.randomBytes(32);
                String key=store.key(pairId);Pairing pairing=null;
                if(key==null){synchronized(TvServer.this){pairing=pending;Wire.need(pairing!=null&&pairing.endpoint.pairId.equals(pairId)&&System.currentTimeMillis()<pairing.expiresAtMillis,"Expired pairing");Wire.need(candidate==null,"Pairing already pending");candidate=this;key=pairing.endpoint.key;}}
                byte[] secret=Wire.un64(key,32,32);try{cipher=new SecureChannel(false,pairId,secret,clientNonce,serverNonce);}finally{Arrays.fill(secret,(byte)0);}
                Wire.write(socket.getOutputStream(),Wire.obj("v",1,"type","hello","nonce",Wire.b64(serverNonce)));
                Map<String,Object> authEnvelope=Wire.read(socket.getInputStream());Wire.need(authEnvelope!=null,"Missing authentication");
                Map<String,Object> auth=cipher.open(authEnvelope);Wire.keys(auth,"type","label");Wire.need("auth".equals(auth.get("type")),"Authentication required");label=Wire.label(auth.get("label"),128);
                CompletableFuture<Map<String,Object>> firstAfterApproval=null;
                if(pairing!=null){
                    sendNow(Wire.obj("type","pairing","device",device()));approval=new Approval(pairId,label);listener.onApproval(approval);
                    // Read once while the local user considers approval. EOF or an
                    // early command cancels the prompt; never keep a dead peer's
                    // five-minute approval blocking a fresh pairing attempt.
                    socket.setSoTimeout(0);firstAfterApproval=new CompletableFuture<>();
                    final CompletableFuture<Map<String,Object>> first=firstAfterApproval;
                    Thread waiting=new Thread(()->{try{Map<String,Object> value=Wire.read(socket.getInputStream());
                        if(value==null||!ready){close();first.completeExceptionally(new IOException("Pairing ended"));}
                        else first.complete(value);
                    }catch(Exception error){close();first.completeExceptionally(error);}},"mouse-tv-approval-read");waiting.setDaemon(true);waiting.start();
                    long remaining=pairing.expiresAtMillis-System.currentTimeMillis();Wire.need(remaining>0,"Pairing expired");
                    if(!approval.decision.get(remaining,TimeUnit.MILLISECONDS)){sendNow(Wire.obj("type","error","code","pairing-rejected"));return;}
                    synchronized(TvServer.this){Wire.need(!ended.get()&&pending==pairing&&candidate==this&&System.currentTimeMillis()<pairing.expiresAtMillis,"Pairing expired");store.save(pairId,key,label);pending=null;candidate=null;}
                }
                synchronized(TvServer.this){Wire.need(!closed.get()&&!ended.get(),"Receiver closed");Session old=active;active=this;ready=true;if(old!=null&&old!=this)old.close();}
                socket.setSoTimeout(0);sendNow(Wire.obj("type","ready","device",device(),"capabilities",TvProtocol.CAPABILITIES,"state",state));
                // Never let an asynchronous UI state frame precede READY.
                synchronized(TvServer.this){
                    Wire.need(!closed.get()&&!ended.get()&&active==this,"Controller replaced before readiness");
                    readyPublished=true;announced=this;listener.onConnection(pairId,label,true);send(Wire.obj("type","state","state",state));
                }
                Map<String,Object> envelope=firstAfterApproval==null?Wire.read(socket.getInputStream()):firstAfterApproval.get();
                while(!ended.get()&&envelope!=null){
                    Map<String,Object> message=cipher.open(envelope);String type=Wire.string(message.get("type"),24);
                    if(type.equals("disconnect")){Wire.keys(message,"type");return;}
                    if(type.equals("revoke")){Wire.keys(message,"type");store.remove(pairId);sendOrdered(Wire.obj("type","revoked"));return;}
                    if(type.equals("ping")){Wire.keys(message,"type");sendOrdered(Wire.obj("type","pong"));envelope=Wire.read(socket.getInputStream());continue;}
                    Wire.need(type.equals("command")&&ready&&active==this,"Authorized command required");
                    String id=Wire.id(message.get("id"));Map<String,Object> cached=results.get(id);if(cached!=null){sendOrdered(cached);envelope=Wire.read(socket.getInputStream());continue;}
                    Map<String,Object> result;
                    try {TvProtocol.validateCommand(message);
                        if("state".equals(message.get("action")))result=Wire.obj("status","executed","state",state);
                        else {CompletableFuture<Map<String,Object>> done=new CompletableFuture<>();
                            listener.onCommand(Wire.copy(message),()->!ended.get()&&ready&&active==this&&!done.isDone(),done::complete);
                            try{result=done.get(9,TimeUnit.SECONDS);}finally{if(!done.isDone())done.completeExceptionally(new IOException("Command expired"));}
                        }
                        Wire.allowed(result,"status","state","code");Wire.need(Arrays.asList("accepted","executed","error").contains(result.get("status")),"Invalid command result");
                        Map<String,Object> snapshot=result.containsKey("state")?Wire.object(result.get("state")):state;TvProtocol.validateState(snapshot);
                        result=Wire.obj("type","result","id",id,"status",result.get("status"),"state",snapshot,"code",result.get("code"));if(result.get("code")==null)result.remove("code");else Wire.label(result.get("code"),64);
                    }catch(Exception invalid){result=Wire.obj("type","result","id",id,"status","error","code","command-failed","state",state);}
                    results.put(id,Wire.copy(result));if(results.size()>256)results.remove(results.keySet().iterator().next());sendOrdered(result);envelope=Wire.read(socket.getInputStream());
                }
            }catch(Exception error){/* A protocol/network failure closes only this controller. Never log secrets/URLs. */}
            finally{close();}
        }
        void sendNow(Map<String,Object> payload) throws Exception {synchronized(outputLock){Wire.need(!ended.get()&&cipher!=null,"Closed session");Wire.write(socket.getOutputStream(),cipher.seal(payload));}}
        void sendOrdered(Map<String,Object> payload) throws Exception {
            outbound.submit(()->{sendNow(payload);return Boolean.TRUE;}).get(8,TimeUnit.SECONDS);
        }
        void send(Map<String,Object> payload){if(ended.get())return;try{outbound.execute(()->{try{sendNow(payload);}catch(Exception error){close();}});}catch(RuntimeException full){close();}}
        @Override public void close(){
            if(!ended.compareAndSet(false,true))return;
            synchronized(TvServer.this){
                ready=false;readyPublished=false;
                if(candidate==this)candidate=null;if(active==this)active=null;
                if(announced==this){announced=null;listener.onConnection(pairId,label,false);}
            }
            Approval waiting=approval;if(waiting!=null){waiting.reject();listener.onApprovalEnded(waiting);}try{socket.close();}catch(IOException ignored){}outbound.shutdownNow();if(cipher!=null)cipher.close();sessions.remove(this);
        }
    }
}
