package black.mouse.tvlink;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;

/** Native phone/desktop-test client. No playback lifecycle is owned by this class. */
public final class TvClient implements AutoCloseable {
    public interface Listener {
        void onEvent(Map<String,Object> event);
        default void onConnecting(TvClient client){}
    }
    private final Socket socket=new Socket();
    private final Listener listener;
    private final AtomicBoolean closed=new AtomicBoolean();
    private final Object outputLock=new Object();
    private final ConcurrentHashMap<String,CompletableFuture<Map<String,Object>>> requests=new ConcurrentHashMap<>();
    private final CompletableFuture<Boolean> revoked=new CompletableFuture<>();
    private volatile SecureChannel channel;
    private volatile boolean ready;
    private volatile Map<String,Object> currentState=TvProtocol.idleState(),device=Wire.obj();
    private TvClient(Listener listener){this.listener=listener;}

    public static TvClient connect(TvEndpoint endpoint,String label,Listener listener) throws Exception {
        return connect(endpoint,label,listener,()->false);
    }
    public static TvClient connect(TvEndpoint endpoint,String label,Listener listener,BooleanSupplier cancelled) throws Exception {
        Wire.label(label,128);TvClient client=new TvClient(listener);
        if(listener!=null)listener.onConnecting(client);
        AtomicBoolean connecting=new AtomicBoolean(true);
        Thread cancellation=new Thread(()->{
            while(connecting.get()&&!client.closed.get()){
                if(cancelled.getAsBoolean()){client.close();return;}
                try{Thread.sleep(100);}catch(InterruptedException done){return;}
            }
        },"mouse-tv-connect-cancel");cancellation.setDaemon(true);cancellation.start();
        try {
            Wire.need(!client.closed.get()&&!cancelled.getAsBoolean(),"Connection cancelled");
            client.socket.connect(new InetSocketAddress(endpoint.host,endpoint.port),10000);
            client.socket.setTcpNoDelay(true);client.socket.setSoTimeout(10000);
            byte[] nonce=Wire.randomBytes(32);
            Wire.write(client.socket.getOutputStream(),Wire.obj("v",1,"type","hello","pairId",endpoint.pairId,"nonce",Wire.b64(nonce)));
            Map<String,Object> hello=Wire.read(client.socket.getInputStream());Wire.need(hello!=null,"TV closed connection");
            Wire.keys(hello,"v","type","nonce");Wire.need(Wire.integer(hello.get("v"))==1&&"hello".equals(hello.get("type")),"Wrong TV protocol");
            byte[] key=Wire.un64(endpoint.key,32,32);
            try{client.channel=new SecureChannel(true,endpoint.pairId,key,nonce,Wire.un64(hello.get("nonce"),32,32));}
            finally{java.util.Arrays.fill(key,(byte)0);java.util.Arrays.fill(nonce,(byte)0);}
            client.send(Wire.obj("type","auth","label",label));client.socket.setSoTimeout(305000);
            while(!client.closed.get()){
                Map<String,Object> envelope=Wire.read(client.socket.getInputStream());Wire.need(envelope!=null,"TV closed pairing");
                Map<String,Object> event=client.channel.open(envelope);String type=Wire.string(event.get("type"),24);
                if(type.equals("pairing")){Wire.keys(event,"type","device");client.setDevice(Wire.object(event.get("device")));client.emit(event);continue;}
                if(type.equals("error")){Wire.keys(event,"type","code");String code=Wire.label(event.get("code"),64);client.emit(event);throw new IOException(code);}
                Wire.need(type.equals("ready"),"TV approval required");Wire.keys(event,"type","device","capabilities","state");
                client.setDevice(Wire.object(event.get("device")));for(Object capability:Wire.array(event.get("capabilities")))Wire.label(capability,32);
                client.setState(Wire.object(event.get("state")));client.ready=true;client.socket.setSoTimeout(0);client.emit(event);
                Thread reader=new Thread(client::readLoop,"mouse-tv-control");reader.setDaemon(true);reader.start();return client;
            }
            throw new IOException("Connection cancelled");
        }catch(Exception error){client.close();throw error;}
        finally{connecting.set(false);cancellation.interrupt();}
    }

    public Map<String,Object> command(String id,String action,Map<String,Object> fields) throws Exception {
        Wire.need(ready&&!closed.get(),"TV is not connected");Map<String,Object> request=Wire.obj("type","command","id",id,"action",action);
        for(Map.Entry<String,Object> entry:fields.entrySet()){Wire.need(!request.containsKey(entry.getKey()),"Reserved command field");request.put(entry.getKey(),entry.getValue());}
        TvProtocol.validateCommand(request);CompletableFuture<Map<String,Object>> future=new CompletableFuture<>();
        Wire.need(requests.size()<16&&requests.putIfAbsent(id,future)==null,"Too many or duplicate commands");
        try{send(request);return future.get(10,TimeUnit.SECONDS);}finally{requests.remove(id);}
    }
    public Map<String,Object> state(){return Wire.copy(currentState);}
    public Map<String,Object> device(){return Wire.copy(device);}
    public boolean isConnected(){return ready&&!closed.get();}
    public void revoke() throws Exception {
        Wire.need(isConnected(),"TV is not connected");
        try{send(Wire.obj("type","revoke"));revoked.get(5,TimeUnit.SECONDS);}finally{close();}
    }
    private void send(Map<String,Object> payload) throws Exception {
        synchronized(outputLock){Wire.need(!closed.get()&&channel!=null,"TV connection closed");Wire.write(socket.getOutputStream(),channel.seal(payload));}
    }
    private void readLoop(){
        try {
            Map<String,Object> envelope;
            while(!closed.get()&&(envelope=Wire.read(socket.getInputStream()))!=null){
                Map<String,Object> event=channel.open(envelope);String type=Wire.string(event.get("type"),24);
                if(type.equals("state")){Wire.keys(event,"type","state");setState(Wire.object(event.get("state")));}
                else if(type.equals("result")){
                    Wire.allowed(event,"type","id","status","state","code");String id=Wire.id(event.get("id"));
                    Wire.need(java.util.Arrays.asList("accepted","executed","error").contains(event.get("status")),"Invalid command result");
                    setState(Wire.object(event.get("state")));if(event.containsKey("code"))Wire.label(event.get("code"),64);
                    CompletableFuture<Map<String,Object>> future=requests.get(id);if(future!=null)future.complete(Wire.copy(event));
                }else if(type.equals("revoked")){Wire.keys(event,"type");revoked.complete(true);}
                else if(type.equals("pong")){Wire.keys(event,"type");}
                else if(type.equals("error")){Wire.keys(event,"type","code");Wire.label(event.get("code"),64);emit(event);break;}
                else throw new IllegalArgumentException("Unknown TV message");
                emit(event);
            }
        }catch(Exception error){if(!closed.get())emit(Wire.obj("type","error","code","connection-interrupted"));}
        finally{close();}
    }
    private void setDevice(Map<String,Object> value){Wire.keys(value,"id","name");Wire.id(value.get("id"));Wire.label(value.get("name"),128);device=Wire.copy(value);}
    private void setState(Map<String,Object> value){TvProtocol.validateState(value);currentState=Wire.copy(value);}
    private void emit(Map<String,Object> event){if(listener!=null)try{listener.onEvent(Wire.copy(event));}catch(RuntimeException ignored){/* UI observer cannot own the transport. */}}
    @Override public void close(){
        if(!closed.compareAndSet(false,true))return;ready=false;
        // Close immediately, including pending connect/read. Receiver disconnect
        // is deliberately independent of its browser/player state.
        try{socket.close();}catch(IOException ignored){}
        SecureChannel cipher=channel;if(cipher!=null)cipher.close();
        for(CompletableFuture<Map<String,Object>> future:requests.values())future.completeExceptionally(new IOException("TV disconnected"));requests.clear();
        if(!revoked.isDone())revoked.completeExceptionally(new IOException("TV disconnected"));
        emit(Wire.obj("type","disconnected"));
    }
}
