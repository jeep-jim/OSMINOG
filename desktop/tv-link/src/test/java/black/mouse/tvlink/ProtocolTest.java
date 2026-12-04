package black.mouse.tvlink;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/** Real TCP/JCA tests. Playback belongs to the separately installed TV tests. */
public final class ProtocolTest {
    private static int checks;
    interface Attempt {void run() throws Exception;}
    static void check(boolean value,String label){if(!value)throw new AssertionError(label);checks++;}
    static void rejects(Attempt action,String label)throws Exception{try{action.run();}catch(Exception expected){checks++;return;}throw new AssertionError(label);}
    public static void main(String[] args)throws Exception{jsonAndCipher();pointerCommands();endpoints();sockets();replacementNotifications();System.out.println("TV_LINK_PROTOCOL_PASS checks="+checks);}

    static void pointerCommands()throws Exception{
        Map<String,Object> move=Wire.obj("type","command","id",Wire.randomId(),"action","pointer","operation","move","dx",-250,"dy",125);
        Map<String,Object> decoded=Wire.parse(Wire.json(move),4096);TvProtocol.validateCommand(decoded);
        check(Wire.signedInteger(decoded.get("dx"))==-250,"Negative pointer motion survives the actual wire codec");
        rejects(()->Wire.integer(decoded.get("dx")),"Signed pointer extension never permits negative sequence or media time");
        rejects(()->Wire.parse("{\"x\":-0}",128),"Negative zero is noncanonical");
        rejects(()->Wire.parse("{\"x\":-9007199254740992}",128),"Unsafe negative JSON integer rejected");
        Map<String,Object> bad=Wire.copy(move);bad.put("dx",1025);rejects(()->TvProtocol.validateCommand(bad),"Excessive pointer movement refused");
        bad.put("dx",1.5);rejects(()->TvProtocol.validateCommand(bad),"Fractional pointer movement refused");
        bad.put("dx",0);bad.put("operation","scroll");bad.put("dy",21);rejects(()->TvProtocol.validateCommand(bad),"Excessive wheel movement refused");
        TvProtocol.validateCommand(Wire.obj("type","command","id",Wire.randomId(),"action","pointer","operation","click"));
        TvProtocol.validateCommand(Wire.obj("type","command","id",Wire.randomId(),"action","pointer","operation","show"));
        rejects(()->TvProtocol.validateCommand(Wire.obj("type","command","id",Wire.randomId(),"action","pointer","operation","click","target","system")),"Pointer cannot target another app or inject arbitrary keycodes");
        check(TvProtocol.CAPABILITIES.contains("pointer"),"Receiver advertises its own-app pointer capability");
    }

    static void jsonAndCipher()throws Exception{
        Map<String,Object> payload=Wire.obj("type","auth","label","Mouse Москва");ByteArrayOutputStream out=new ByteArrayOutputStream();Wire.write(out,payload);
        check(Wire.read(new ByteArrayInputStream(out.toByteArray())).equals(payload),"framed UTF-8 roundtrip");
        rejects(()->Wire.parse("{\"x\":1,\"x\":2}",128),"duplicate JSON rejected");
        rejects(()->Wire.parse("{\"x\":1}x",128),"trailing JSON rejected");
        rejects(()->Wire.parse("{\"x\":9007199254740992}",128),"unsafe JSON integer rejected");
        rejects(()->Wire.read(new ByteArrayInputStream(new byte[]{-1,-1,-1,-1})),"unsigned excessive frame rejected");
        rejects(()->Wire.read(new ByteArrayInputStream(new byte[]{0,0,0,0})),"empty frame rejected");
        rejects(()->Wire.read(new ByteArrayInputStream(new byte[]{0,0,0,2,123})),"partial frame rejected");
        rejects(()->Wire.utf8(new byte[]{(byte)0xc3,0x28}),"malformed UTF-8 rejected");
        rejects(()->Wire.un64("AA=",1,2),"padded base64 rejected");
        byte[] key=Wire.randomBytes(32),a=Wire.randomBytes(32),b=Wire.randomBytes(32);String id=Wire.randomId();
        try(SecureChannel client=new SecureChannel(true,id,key,a,b);SecureChannel server=new SecureChannel(false,id,key,a,b)){
            Map<String,Object> encrypted=client.seal(payload);check(server.open(encrypted).equals(payload),"authenticated ciphertext roundtrip");
            rejects(()->server.open(encrypted),"replay rejected");
            Map<String,Object> response=server.seal(Wire.obj("type","pong"));check(client.open(response).get("type").equals("pong"),"independent reverse direction");
            Map<String,Object> second=client.seal(payload);byte[] cipher=Wire.un64(second.get("data"),16,500);cipher[0]^=1;second.put("data",Wire.b64(cipher));
            rejects(()->server.open(second),"tampered ciphertext rejected");
        }
        try(SecureChannel source=new SecureChannel(true,id,key,a,b);SecureChannel reflected=new SecureChannel(true,id,key,a,b)){
            Map<String,Object> message=source.seal(payload);rejects(()->reflected.open(message),"reflected direction rejected");
        }
    }

    static void endpoints()throws Exception{
        TvEndpoint value=new TvEndpoint("192.168.1.15",8765,Wire.randomId(),Wire.b64(Wire.randomBytes(32)));
        check(TvEndpoint.parseQr(value.toQr()).toQr().equals(value.toQr()),"pair URI roundtrip");
        check(TvEndpoint.parseQr(value.toQr()).withAddress("10.0.1.7",9000).pairId.equals(value.pairId),"address change retains identity");
        rejects(()->TvEndpoint.parseQr(value.toQr()+"&v=1"),"duplicate pair query rejected");
        rejects(()->TvEndpoint.parseQr(value.toQr().replace("192.168.1.15","8.8.8.8")),"public pairing endpoint rejected");
        rejects(()->TvEndpoint.parseQr(value.toQr()+"#secret"),"pair fragment rejected");
        rejects(()->TvEndpoint.parseQr(value.toQr().replace("mouse-tv:","mouse-port:")),"legacy phone Port refused");
        rejects(()->TvProtocol.webUrl("javascript:alert(1)"),"executable URL refused");
        rejects(()->TvProtocol.webUrl("https://user:pass@example.com"),"credential URL refused");
        check(TvProtocol.webUrl("https://example.com/movie?q=тест").contains("%D1"),"web URL preserves encoded query");
    }

    static final class MemoryPairs implements TvServer.PairStore {
        final ConcurrentHashMap<String,String> pairs=new ConcurrentHashMap<>();
        public String key(String id){return pairs.get(id);}public void save(String id,String key,String label){pairs.put(id,key);}public void remove(String id){pairs.remove(id);}public void clear(){pairs.clear();}
    }
    static String localHost()throws Exception{
        for(NetworkInterface network:Collections.list(NetworkInterface.getNetworkInterfaces()))for(InetAddress address:Collections.list(network.getInetAddresses()))
            if(address instanceof Inet4Address&&TvEndpoint.privateIPv4(address.getHostAddress()))return address.getHostAddress();
        return "192.168.1.15";
    }
    static TvEndpoint fixtureAddress(TvEndpoint endpoint)throws Exception{
        boolean present=false;for(NetworkInterface network:Collections.list(NetworkInterface.getNetworkInterfaces()))for(InetAddress address:Collections.list(network.getInetAddresses()))if(endpoint.host.equals(address.getHostAddress()))present=true;
        if(!present){
            // Some isolated CI executors expose only loopback. Redirect this
            // test fixture's already-validated address, without weakening the
            // production QR parser or endpoint constructor. Native installed
            // tests exercise the actual private TV address separately.
            java.lang.reflect.Field field=TvEndpoint.class.getDeclaredField("host");field.setAccessible(true);field.set(endpoint,"127.0.0.1");
        }return endpoint;
    }
    static void sockets()throws Exception{
        MemoryPairs store=new MemoryPairs();LinkedBlockingQueue<TvServer.Approval> approvals=new LinkedBlockingQueue<>(),ended=new LinkedBlockingQueue<>();AtomicInteger actions=new AtomicInteger();
        final TvServer[] receiver=new TvServer[1];
        try(TvServer server=new TvServer(Wire.randomId(),"Mouse TV fixture",store,new TvServer.Listener(){
            public void onApproval(TvServer.Approval request){approvals.add(request);}public void onApprovalEnded(TvServer.Approval request){ended.add(request);}public void onConnection(String label,boolean connected){}
            public void onCommand(Map<String,Object> command,java.util.function.BooleanSupplier valid,java.util.function.Consumer<Map<String,Object>> reply){
                if(!valid.getAsBoolean()){reply.accept(Wire.obj("status","error","code","disconnected"));return;}actions.incrementAndGet();
                Map<String,Object> state=TvProtocol.idleState();state.put("view","page");state.put("status","opened");state.put("url",command.getOrDefault("url","https://example.com/"));receiver[0].publishState(state);reply.accept(Wire.obj("status","accepted","state",state));
            }
        })){
            receiver[0]=server;TvEndpoint endpoint=fixtureAddress(server.createPairing(localHost()).endpoint);
            CompletableFuture<TvClient> future=connectAsync(endpoint,()->false);TvServer.Approval approval=approvals.poll(3,TimeUnit.SECONDS);check(approval!=null,"real TCP asks local approval");
            check(!future.isDone()&&store.pairs.isEmpty(),"no ready or persisted pair before approval");approval.approve();TvClient client=future.get(3,TimeUnit.SECONDS);
            check(client.isConnected()&&store.pairs.containsKey(endpoint.pairId),"approved pair ready and stored");String commandId=Wire.randomId();
            Map<String,Object> fields=Wire.obj("url","https://example.com/movie","fullscreen",true);
            check("accepted".equals(client.command(commandId,"openUrl",fields).get("status")),"real TCP command accepted");
            client.command(commandId,"openUrl",fields);check(actions.get()==1,"duplicate command ID executes once");
            client.close();check(server.state().get("url").equals("https://example.com/movie"),"disconnect leaves playback state intact");
            try(TvClient resumed=TvClient.connect(endpoint,"Mouse fixture",event->{})){
                check(resumed.isConnected()&&approvals.poll(200,TimeUnit.MILLISECONDS)==null,"remembered reconnect needs no new QR");
                check(resumed.command(Wire.randomId(),"state",Wire.obj()).get("status").equals("executed"),"state command works after reconnect");
            }
            TvEndpoint badKey=fixtureAddress(new TvEndpoint(localHost(),endpoint.port,endpoint.pairId,Wire.b64(Wire.randomBytes(32))));
            rejects(()->TvClient.connect(badKey,"Wrong key",event->{}),"wrong key cannot authenticate");
            try(RawPeer raw=new RawPeer(endpoint)){
                raw.auth();Map<String,Object> request=raw.cipher.seal(Wire.obj("type","command","id",Wire.randomId(),"action","state"));
                Wire.write(raw.socket.getOutputStream(),request);Map<String,Object> response=raw.read();check(response.get("type").equals("result"),"authenticated raw command works");
                Wire.write(raw.socket.getOutputStream(),request);check(Wire.read(raw.socket.getInputStream())==null,"replayed encrypted frame closes session");
            }
            try(RawPeer raw=new RawPeer(endpoint)){
                raw.send(Wire.obj("type","command","id",Wire.randomId(),"action","state"));check(Wire.read(raw.socket.getInputStream())==null,"command before authentication refused");
            }
            try(TvClient resumed=TvClient.connect(endpoint,"Mouse fixture",event->{})){resumed.revoke();}
            check(!store.pairs.containsKey(endpoint.pairId),"revoke removes remembered permission");
            rejects(()->TvClient.connect(endpoint,"Revoked",event->{}),"revoked secret cannot reconnect");
            TvEndpoint cancellable=fixtureAddress(server.createPairing(localHost()).endpoint);AtomicBoolean cancel=new AtomicBoolean();CompletableFuture<TvClient> cancelled=connectAsync(cancellable,cancel::get);
            check(approvals.poll(3,TimeUnit.SECONDS)!=null,"cancel test reaches real pending approval");cancel.set(true);
            rejects(()->cancelled.get(2,TimeUnit.SECONDS),"pending cancellation closes blocked socket promptly");
            long deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(2);while(ended.isEmpty()&&System.nanoTime()<deadline)Thread.sleep(10);
            // A fresh QR also explicitly cancels any pending disconnected candidate.
            TvEndpoint rejected=fixtureAddress(server.createPairing(localHost()).endpoint);CompletableFuture<TvClient> rejectFuture=connectAsync(rejected,()->false);
            TvServer.Approval toReject=approvals.poll(3,TimeUnit.SECONDS);check(toReject!=null,"new pairing available after cancellation");toReject.reject();
            rejects(()->rejectFuture.get(3,TimeUnit.SECONDS),"local rejection prevents readiness");check(store.pairs.isEmpty(),"rejected pair not persisted");
        }
    }
    static CompletableFuture<TvClient> connectAsync(TvEndpoint endpoint,java.util.function.BooleanSupplier cancelled){return CompletableFuture.supplyAsync(()->{try{return TvClient.connect(endpoint,"Mouse fixture",event->{},cancelled);}catch(Exception error){throw new java.util.concurrent.CompletionException(error);}});}
    static void replacementNotifications()throws Exception{
        MemoryPairs store=new MemoryPairs();LinkedBlockingQueue<String> notices=new LinkedBlockingQueue<>();
        try(TvServer server=new TvServer(Wire.randomId(),"Replacement fixture",store,new TvServer.Listener(){
            public void onApproval(TvServer.Approval request){throw new AssertionError("Remembered fixture needs no approval");}
            public void onConnection(String label,boolean connected){notices.add(label+":"+connected);}
            public void onCommand(Map<String,Object> command,java.util.function.BooleanSupplier valid,java.util.function.Consumer<Map<String,Object>> reply){reply.accept(Wire.obj("status","executed"));}
        })){
            TvEndpoint endpoint=fixtureAddress(server.createPairing(localHost()).endpoint);store.save(endpoint.pairId,endpoint.key,"fixture");server.cancelPairing();
            try(TvClient first=TvClient.connect(endpoint,"A",event->{})){
                check("A:true".equals(notices.poll(3,TimeUnit.SECONDS)),"first controller readiness announced");
                java.lang.reflect.Field active=TvServer.class.getDeclaredField("active");active.setAccessible(true);Object old=active.get(server);
                java.lang.reflect.Field cipher=old.getClass().getDeclaredField("cipher");cipher.setAccessible(true);
                java.lang.reflect.Field ended=old.getClass().getDeclaredField("ended");ended.setAccessible(true);
                CompletableFuture<Void> closing;TvClient second;
                // Hold the old cipher's final cleanup, not the receiver lock.
                // The replacement is ready before this old socket finishes close.
                synchronized(cipher.get(old)){
                    closing=CompletableFuture.runAsync(server::disconnect);
                    long until=System.nanoTime()+TimeUnit.SECONDS.toNanos(3);while(!((AtomicBoolean)ended.get(old)).get()&&System.nanoTime()<until)Thread.sleep(5);
                    check(((AtomicBoolean)ended.get(old)).get(),"old controller close has begun");
                    second=TvClient.connect(endpoint,"B",event->{});
                    String notice;do{notice=notices.poll(3,TimeUnit.SECONDS);check(notice!=null,"replacement emits readiness");}while(!notice.equals("B:true"));
                }
                try(TvClient replacement=second){
                    closing.get(3,TimeUnit.SECONDS);
                    check(notices.poll(150,TimeUnit.MILLISECONDS)==null,"old delayed cleanup emits no stale disconnect after new readiness");
                    check(replacement.command(Wire.randomId(),"state",Wire.obj()).get("status").equals("executed"),"replacement remains authorized");
                }
                check("B:false".equals(notices.poll(3,TimeUnit.SECONDS)),"current controller disconnect announced once");
            }
        }
    }
    static final class RawPeer implements AutoCloseable {
        final Socket socket;final SecureChannel cipher;
        RawPeer(TvEndpoint endpoint)throws Exception{socket=new Socket(endpoint.host,endpoint.port);socket.setSoTimeout(3000);byte[] nonce=Wire.randomBytes(32);Wire.write(socket.getOutputStream(),Wire.obj("v",1,"type","hello","pairId",endpoint.pairId,"nonce",Wire.b64(nonce)));Map<String,Object> hello=Wire.read(socket.getInputStream());cipher=new SecureChannel(true,endpoint.pairId,Wire.un64(endpoint.key,32,32),nonce,Wire.un64(hello.get("nonce"),32,32));}
        void send(Map<String,Object> message)throws Exception{Wire.write(socket.getOutputStream(),cipher.seal(message));}Map<String,Object> read()throws Exception{Map<String,Object> value;do{value=cipher.open(Wire.read(socket.getInputStream()));}while("state".equals(value.get("type")));return value;}
        void auth()throws Exception{send(Wire.obj("type","auth","label","Raw fixture"));check("ready".equals(read().get("type")),"raw peer authenticated");}
        public void close()throws Exception{socket.close();cipher.close();}
    }
}
