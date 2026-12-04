package black.mouse.tvlink;


import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.EOFException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;

/** Strict, bounded JSON shared by the production peer and JVM rejection tests. */
public final class Wire {
    public static final int MAX_FRAME = 65536, MAX_PLAIN = 45000;
    public static final long MAX_INTEGER = 9007199254740991L;
    private Wire() {}
    public static void need(boolean ok, String why) { if (!ok) throw new IllegalArgumentException(why); }
    public static String utf8(byte[] bytes) {
        try { return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString(); }
        catch (CharacterCodingException e) { throw new IllegalArgumentException("Invalid UTF-8"); }
    }
    public static byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }
    public static Map<String,Object> read(InputStream input) throws IOException {
        int first=input.read(); if(first<0)return null;
        byte[] header=new byte[4]; header[0]=(byte)first; fully(input,header,1,3);
        long length=Integer.toUnsignedLong(ByteBuffer.wrap(header).getInt());
        need(length>0&&length<=MAX_FRAME,"Invalid frame length");
        byte[] data=new byte[(int)length]; fully(input,data,0,data.length);
        return parse(utf8(data),MAX_FRAME);
    }
    private static void fully(InputStream input,byte[] out,int offset,int length) throws IOException {
        int end=offset+length;
        while(offset<end){int n=input.read(out,offset,end-offset);if(n<0)throw new EOFException("Truncated frame");if(n==0)continue;offset+=n;}
    }
    public static void write(OutputStream output,Map<String,Object> value) throws IOException {
        byte[] data=bytes(json(value));need(data.length>0&&data.length<=MAX_FRAME,"Invalid frame length");
        output.write(ByteBuffer.allocate(4).putInt(data.length).array());output.write(data);output.flush();
    }
    public static String randomId(){byte[] data=new byte[16];new java.security.SecureRandom().nextBytes(data);StringBuilder s=new StringBuilder();for(byte b:data)s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return s.toString();}
    public static byte[] randomBytes(int count){byte[] data=new byte[count];new java.security.SecureRandom().nextBytes(data);return data;}
    public static String label(Object value,int max){String out=string(value,max);need(!out.isEmpty(),"Empty label");for(int i=0;i<out.length();i++)need(!Character.isISOControl(out.charAt(i)),"Invalid label");return out;}
    public static Map<String,Object> copy(Map<String,Object> value){return parse(json(value),MAX_PLAIN);}
    public static Map<String,Object> obj(Object... pairs) {
        need(pairs.length % 2 == 0, "Invalid object"); Map<String,Object> m = new LinkedHashMap<>();
        for (int i=0;i<pairs.length;i+=2) m.put((String)pairs[i], pairs[i+1]); return m;
    }
    @SuppressWarnings("unchecked") public static Map<String,Object> object(Object value) {
        need(value instanceof Map, "Expected object"); return (Map<String,Object>)value;
    }
    @SuppressWarnings("unchecked") public static List<Object> array(Object value) {
        need(value instanceof List, "Expected array"); return (List<Object>)value;
    }
    public static void keys(Map<String,Object> m, String... keys) {
        need(m.keySet().equals(new HashSet<>(Arrays.asList(keys))), "Unexpected protocol fields");
    }
    public static void allowed(Map<String,Object> m, String... keys) {
        need(new HashSet<>(Arrays.asList(keys)).containsAll(m.keySet()), "Unexpected protocol fields");
    }
    public static String string(Object value, int max) {
        need(value instanceof String && bytes((String)value).length <= max, "Invalid string"); return (String)value;
    }
    public static String id(Object value) {
        String v=string(value,32); need(v.matches("[a-f0-9]{32}"), "Invalid identity"); return v;
    }
    public static String hash(Object value) {
        String v=string(value,64); need(v.matches("[a-f0-9]{64}"), "Invalid checksum"); return v;
    }
    public static long integer(Object value) {
        long v=signedInteger(value); need(v>=0, "Expected nonnegative integer"); return v;
    }
    public static long signedInteger(Object value) {
        need(value instanceof Number && !(value instanceof Double) && !(value instanceof Float), "Expected integer");
        long v=((Number)value).longValue(); need(v>=-MAX_INTEGER && v<=MAX_INTEGER, "Integer outside protocol range"); return v;
    }
    public static boolean bool(Object value) { need(value instanceof Boolean,"Expected boolean"); return (Boolean)value; }
    public static String b64(byte[] bytes) { return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    public static byte[] un64(Object value, int min, int max) {
        String s=string(value, (max*4+2)/3); need(s.matches("[A-Za-z0-9_-]+"), "Invalid base64url");
        byte[] out; try { out=Base64.getUrlDecoder().decode(s); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("Invalid base64url"); }
        need(out.length>=min && out.length<=max && b64(out).equals(s), "Noncanonical base64url"); return out;
    }
    public static Map<String,Object> parse(String value, int max) {
        need(bytes(value).length<=max,"JSON too large"); Parser p=new Parser(value); Object result=p.value(0); p.space();
        need(p.at==value.length(),"Trailing JSON content"); return object(result);
    }
    public static String json(Object value) { StringBuilder b=new StringBuilder(); encode(value,b,0); return b.toString(); }
    private static void encode(Object v,StringBuilder b,int depth) {
        need(depth<=16,"JSON nesting limit");
        if(v==null){b.append("null");return;}
        if(v instanceof String){quote((String)v,b);return;}
        if(v instanceof Boolean){b.append(v);return;}
        if(v instanceof Number){b.append(signedInteger(v));return;}
        if(v instanceof Map){b.append('{');boolean first=true;for(Map.Entry<String,Object> e:object(v).entrySet()){if(!first)b.append(',');first=false;quote(e.getKey(),b);b.append(':');encode(e.getValue(),b,depth+1);}b.append('}');return;}
        if(v instanceof List){b.append('[');boolean first=true;for(Object e:array(v)){if(!first)b.append(',');first=false;encode(e,b,depth+1);}b.append(']');return;}
        throw new IllegalArgumentException("Unsupported JSON value");
    }
    private static void quote(String s,StringBuilder b) {
        b.append('"'); for(int i=0;i<s.length();i++){char c=s.charAt(i);
            if(c=='"'||c=='\\')b.append('\\').append(c);
            else if(c<32)b.append(String.format(java.util.Locale.ROOT,"\\u%04x",(int)c));
            else if(Character.isHighSurrogate(c)){need(i+1<s.length()&&Character.isLowSurrogate(s.charAt(i+1)),"Invalid surrogate");b.append(c).append(s.charAt(++i));}
            else {need(!Character.isLowSurrogate(c),"Invalid surrogate");b.append(c);}}
        b.append('"');
    }
    private static final class Parser {
        final String s; int at=0,items=0; Parser(String s){this.s=s;}
        void space(){while(at<s.length()&&" \r\n\t".indexOf(s.charAt(at))>=0)at++;}
        Object value(int d){need(d<=16&&++items<=20000,"JSON complexity limit");space();need(at<s.length(),"Truncated JSON");char c=s.charAt(at);
            if(c=='"')return text();
            if(c=='{'){at++;Map<String,Object> m=new LinkedHashMap<>();space();if(take('}'))return m;do{space();need(at<s.length()&&s.charAt(at)=='"',"Expected key");String k=text();need(!m.containsKey(k),"Duplicate key");space();need(take(':'),"Expected colon");m.put(k,value(d+1));space();if(take('}'))return m;need(take(','),"Expected comma");}while(true);}
            if(c=='['){at++;List<Object> a=new ArrayList<>();space();if(take(']'))return a;do{a.add(value(d+1));space();if(take(']'))return a;need(take(','),"Expected comma");}while(true);}
            if(s.startsWith("true",at)){at+=4;return true;}if(s.startsWith("false",at)){at+=5;return false;}if(s.startsWith("null",at)){at+=4;return null;}
            int from=at;if(c=='-')at++;while(at<s.length()&&Character.isDigit(s.charAt(at)))at++;
            String n=s.substring(from,at);need(n.matches("0|-?[1-9][0-9]{0,15}"),"Expected canonical safe integer");
            try{long out=Long.parseLong(n);need(out>=-MAX_INTEGER&&out<=MAX_INTEGER,"Unsafe integer");return out;}catch(NumberFormatException e){throw new IllegalArgumentException("Invalid number");}
        }
        boolean take(char c){if(at<s.length()&&s.charAt(at)==c){at++;return true;}return false;}
        String text(){need(take('"'),"Expected string");StringBuilder b=new StringBuilder();boolean end=false;
            while(at<s.length()){char c=s.charAt(at++);if(c=='"'){end=true;break;}need(c>=32,"Control character in JSON");if(c=='\\'){need(at<s.length(),"Truncated escape");char e=s.charAt(at++);switch(e){case '"':case '\\':case '/':c=e;break;case 'b':c='\b';break;case 'f':c='\f';break;case 'n':c='\n';break;case 'r':c='\r';break;case 't':c='\t';break;case 'u':need(at+4<=s.length(),"Truncated Unicode");String h=s.substring(at,at+4);need(h.matches("[0-9A-Fa-f]{4}"),"Invalid Unicode");c=(char)Integer.parseInt(h,16);at+=4;break;default:throw new IllegalArgumentException("Invalid escape");}}b.append(c);}
            need(end,"Unterminated string");String out=b.toString();StringBuilder checked=new StringBuilder();quote(out,checked);return out;
        }
    }
}
