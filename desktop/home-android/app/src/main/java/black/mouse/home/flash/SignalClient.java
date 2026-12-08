package black.mouse.home.flash;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Exact Flash v1 rendezvous contract. Bearers stay native; no payload relay. */
final class SignalClient implements AutoCloseable {
    static final String ORIGIN="https://mouse.black";
    private static final int MAX_RESPONSE=320*1024,MAX_REQUEST=160*1024;
    private static final long TTL=30*60*1000L;
    private final String origin;
    private final Map<String,Entry> entries=Collections.synchronizedMap(new HashMap<>());
    private final Set<HttpURLConnection> pending=Collections.synchronizedSet(new HashSet<>());
    private volatile boolean closed=false;
    private static final class Entry {String room,role,token,attempt;long expires;}
    SignalClient(){this(ORIGIN,false);}
    SignalClient(String origin,boolean localTest){
        URI uri=URI.create(origin);
        Wire.need(ORIGIN.equals(origin)||localTest&&"http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())&&(uri.getPath().isEmpty()||uri.getPath().equals("/"))&&uri.getQuery()==null&&uri.getFragment()==null&&uri.getUserInfo()==null,"Invalid Flash service");
        this.origin=origin.endsWith("/")?origin.substring(0,origin.length()-1):origin;
    }
    String origin(){return origin;}
    private static String encoded(Object value,int size){byte[] bytes=Wire.un64(value,size,size);return Wire.b64(bytes);}
    private void live(){Wire.need(!closed,"Соединение Флэш закрыто.");}
    private static long expiry(Object value){long date=Wire.integer(value),now=System.currentTimeMillis();Wire.need(date>now&&date<=now+TTL+60000,"Приглашение истекло. Создайте новое.");return date;}
    private Entry entry(Object handle){String id=encoded(handle,16);Entry e=entries.get(id);Wire.need(e!=null,"Сессия Флэш недоступна.");expiry(e.expires);return e;}
    private String remember(Map<String,Object> result,String role,String token){
        Wire.need(entries.size()<4,"Закройте предыдущее соединение.");Entry e=new Entry();e.room=encoded(result.get("roomId"),16);e.role=role;e.token=encoded(result.get(token),32);e.expires=expiry(result.get("expiresAt"));String handle=FileCrypto.capability();entries.put(handle,e);return handle;
    }
    private Map<String,Object> request(String method,String path,String token,Map<String,Object> body)throws Exception{
        live();Wire.need(pending.size()<12,"Слишком много запросов Флэш.");HttpURLConnection connection=(HttpURLConnection)new URL(origin+path).openConnection();pending.add(connection);
        try{
            connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(10000);connection.setReadTimeout(10000);connection.setRequestMethod(method);connection.setUseCaches(false);
            connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Cache-Control","no-store");
            if(token!=null)connection.setRequestProperty("Authorization","Bearer "+token);
            if(body!=null){byte[] bytes=Wire.bytes(Wire.json(body));Wire.need(bytes.length<=MAX_REQUEST,"Запрос Флэш слишком большой.");connection.setDoOutput(true);connection.setFixedLengthStreamingMode(bytes.length);connection.setRequestProperty("Content-Type","application/json");try(OutputStream out=connection.getOutputStream()){out.write(bytes);}}
            int status=connection.getResponseCode();Wire.need(status>=200&&status<300,"Не удалось связаться с сервисом приглашений. Проверьте сеть или создайте новое приглашение.");
            String type=connection.getContentType();Wire.need(type!=null&&type.toLowerCase(java.util.Locale.ROOT).matches("application/json(?:\\s*;\\s*charset=utf-8)?"),"Некорректный ответ сервиса приглашений.");
            Wire.need(connection.getContentLengthLong()<=MAX_RESPONSE,"Ответ сервиса слишком большой.");
            try(InputStream input=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] block=new byte[8192];for(int n;(n=input.read(block))!=-1;){live();Wire.need(out.size()+n<=MAX_RESPONSE,"Ответ сервиса слишком большой.");out.write(block,0,n);}return Wire.parse(Wire.utf8(out.toByteArray()),MAX_RESPONSE);
            }
        }finally{pending.remove(connection);connection.disconnect();}
    }
    Map<String,Object> call(Map<String,Object> input)throws Exception{
        live();String op=Wire.string(input.get("operation"),12);
        if(op.equals("create")){
            Wire.allowed(input,"operation","broker");if(input.get("broker")!=null)Wire.need(origin.equals(input.get("broker")),"Другой сервис приглашений.");Wire.need(entries.isEmpty(),"Закройте прежнее соединение.");
            Map<String,Object> result=request("POST","/v1/rooms",null,Wire.obj());Wire.keys(result,"v","roomId","hostToken","joinToken","expiresAt");Wire.need(Wire.integer(result.get("v"))==1,"Версия сервиса не поддерживается.");
            String join=encoded(result.get("joinToken"),32);Wire.need(!join.equals(result.get("hostToken")),"Некорректное приглашение.");String id=remember(result,"host","hostToken");
            return Wire.obj("signalId",id,"broker",origin,"roomId",result.get("roomId"),"joinToken",join,"expiresAt",result.get("expiresAt"),"role","host");
        }
        if(op.equals("join")){
            Wire.keys(input,"operation","broker","roomId","joinToken");Wire.need(origin.equals(input.get("broker"))&&entries.isEmpty(),"Проверьте сервис приглашения и закройте прежнее соединение.");String room=encoded(input.get("roomId"),16),join=encoded(input.get("joinToken"),32);
            Map<String,Object> result=request("POST","/v1/rooms/"+room+"/join",join,Wire.obj());Wire.keys(result,"v","roomId","role","peerToken","expiresAt");
            Wire.need(Wire.integer(result.get("v"))==1&&room.equals(result.get("roomId"))&&"join".equals(result.get("role"))&&!join.equals(result.get("peerToken")),"Некорректное приглашение.");String id=remember(result,"join","peerToken");
            return Wire.obj("signalId",id,"broker",origin,"roomId",room,"expiresAt",result.get("expiresAt"),"role","join");
        }
        if(op.equals("close")){
            Wire.keys(input,"operation","signalId");String id=encoded(input.get("signalId"),16);Entry e=entries.remove(id);if(e!=null)try{request("DELETE","/v1/rooms/"+e.room,e.token,null);}catch(Exception ignored){}return Wire.obj("closed",true);
        }
        Entry e=entry(input.get("signalId"));String id=(String)input.get("signalId");
        if(op.equals("send")){
            Wire.keys(input,"operation","signalId","envelope");Map<String,Object> envelope=Wire.object(input.get("envelope"));inspect(envelope,e,true);
            Map<String,Object> result=request("POST","/v1/rooms/"+e.room+"/messages",e.token,Wire.obj("envelope",envelope));Wire.keys(result,"v","cursor");Wire.need(Wire.integer(result.get("v"))==1&&Wire.integer(result.get("cursor"))>=1&&entries.get(id)==e,"Некорректный ответ сервиса.");e.attempt=(String)envelope.get("attemptId");return result;
        }
        if(op.equals("poll")){
            Wire.allowed(input,"operation","signalId","after");long after=input.containsKey("after")?Wire.integer(input.get("after")):0;
            Map<String,Object> result=request("GET","/v1/rooms/"+e.room+"/messages?after="+after,e.token,null);Wire.keys(result,"v","messages","cursor","peerJoined","expiresAt");
            List<Object> messages=Wire.array(result.get("messages"));long cursor=Wire.integer(result.get("cursor"));Wire.need(Wire.integer(result.get("v"))==1&&messages.size()<=128&&cursor>=after&&result.get("peerJoined") instanceof Boolean&&expiry(result.get("expiresAt"))==e.expires,"Некорректный ответ сервиса.");
            long last=after;for(Object item:messages){Map<String,Object> message=Wire.object(item);Wire.keys(message,"cursor","envelope");long n=Wire.integer(message.get("cursor"));Wire.need(n>last&&n<=cursor,"Нарушен порядок приглашения.");inspect(Wire.object(message.get("envelope")),e,false);last=n;}
            Wire.need(last==cursor&&entries.get(id)==e,"Сессия изменилась.");return result;
        }
        throw new IllegalArgumentException("Неизвестная операция Флэш.");
    }
    private static void inspect(Map<String,Object> envelope,Entry e,boolean outgoing){
        Wire.keys(envelope,"v","roomId","attemptId","fromRole","seq","iv","ciphertext");Wire.need(Wire.integer(envelope.get("v"))==1&&e.room.equals(encoded(envelope.get("roomId"),16)),"Некорректный конверт приглашения.");
        String role=Wire.string(envelope.get("fromRole"),4);Wire.need((role.equals("host")||role.equals("join"))&&(outgoing?role.equals(e.role):!role.equals(e.role)),"Неверная сторона приглашения.");
        String attempt=encoded(envelope.get("attemptId"),16);Wire.need(e.attempt==null||e.attempt.equals(attempt),"Изменилась попытка подключения.");long sequence=Wire.integer(envelope.get("seq"));Wire.need(sequence>0&&sequence<=0xffffffffL,"Неверная последовательность.");encoded(envelope.get("iv"),12);Wire.un64(envelope.get("ciphertext"),16,65552);
    }
    String hostRoom(){synchronized(entries){for(Entry e:entries.values())if("host".equals(e.role))return e.room;}return null;}
    @Override public void close(){closed=true;for(HttpURLConnection connection:new ArrayList<>(pending))connection.disconnect();pending.clear();entries.clear();}
}
