package black.mouse.home.port;

import black.mouse.home.R;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Session-scoped SAF capabilities. Peer paths are names, never phone paths. */
final class PortFiles implements AutoCloseable {
    static final int BLOCK=1048576;
    static final long LIMIT=100000000000L;
    final Context context;final ContentResolver resolver;final File root;
    volatile boolean closed=false;String peer="";
    Source source;Receive receive;
    static final class Source {String id,fileId,transferId,name,hash,manifestHash;File file;long size;boolean bound;Map<String,Object> manifest;}
    static final class Piece {String id,name;long size,offset;File file;String complete;Uri published;}
    static final class Receive {String id,manifestHash;Uri tree;Map<String,Object> manifest;Map<String,Piece> pieces=new LinkedHashMap<>();List<String> directories=new ArrayList<>();boolean finished=false;}
    PortFiles(Context context,String peer)throws Exception{this.context=context;this.resolver=context.getContentResolver();this.peer=Wire.id(peer);root=new File(context.getCacheDir(),"port-"+PortActivity.randomId());Wire.need(root.mkdir(),"Unable to create private transfer directory");}
    void live(){Wire.need(!closed,"File session closed");}
    Map<String,Object> select(Uri uri)throws Exception{live();Wire.need(source==null&&receive==null,"A transfer is already active");Wire.need("content".equals(uri.getScheme()),"Expected a selected document");
        String name="file";try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst())name=c.getString(0);}name=relative(name);Wire.need(!name.contains("/"),"Select one file");
        Source s=new Source();s.id=PortActivity.randomId();s.fileId=PortActivity.randomId();s.transferId=PortActivity.randomId();s.name=name;s.file=new File(root,s.fileId+".source");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");try(InputStream in=resolver.openInputStream(uri);FileOutputStream out=new FileOutputStream(s.file)){Wire.need(in!=null,"Selected document unavailable");byte[] block=new byte[65536];for(int n;(n=in.read(block))!=-1;){live();Wire.need(n>0&&s.size+n<=LIMIT,"Selected file exceeds transfer limit");Wire.need(root.getUsableSpace()>n+1048576,"Insufficient local staging space");out.write(block,0,n);digest.update(block,0,n);s.size+=n;}out.getFD().sync();}catch(Exception e){s.file.delete();throw e;}
        live();s.hash=SecurePeer.hex(digest.digest());List<Object> files=new ArrayList<>();files.add(Wire.obj("id",s.fileId,"path",name,"size",s.size));s.manifest=Wire.obj("v",1,"transferId",s.transferId,"files",files,"directories",new ArrayList<>(),"totalBytes",s.size);s.manifestHash=SecurePeer.hex(SecurePeer.sha(Wire.bytes(Wire.json(s.manifest))));source=s;
        return Wire.obj("sourceId",s.id,"manifest",s.manifest,"manifestHash",s.manifestHash);
    }
    Map<String,Object> destination(Map<String,Object> input,Uri tree)throws Exception{live();Wire.need(source==null&&receive==null&&tree!=null&&"content".equals(tree.getScheme())&&DocumentsContract.isTreeUri(tree),"Choose a document folder");
        Wire.need(peer.equals(Wire.id(input.get("peerDeviceId")))&&!Boolean.TRUE.equals(input.get("resume")),"Fresh session approval required");
        Map<String,Object> proposed=Wire.object(input.get("manifest"));Wire.keys(proposed,"v","transferId","files","directories","totalBytes");Wire.need(Wire.integer(proposed.get("v"))==1,"Bad manifest version");Wire.id(proposed.get("transferId"));
        List<Object> files=Wire.array(proposed.get("files")),dirs=Wire.array(proposed.get("directories"));
        Wire.need(files.size()+dirs.size()>0&&files.size()<=1000&&dirs.size()<=1000,"Phone supports at most 1000 files and 1000 folders per selection");
        long total=0;String previous=null;Set<String> names=new HashSet<>(),ids=new HashSet<>(),fileNames=new HashSet<>();List<Object> canonicalFiles=new ArrayList<>(),canonicalDirs=new ArrayList<>();Receive r=new Receive();r.id=PortActivity.randomId();r.tree=tree;
        for(Object item:files){Map<String,Object> f=Wire.object(item);Wire.keys(f,"id","path","size");Piece p=new Piece();p.id=Wire.id(f.get("id"));p.name=relative(Wire.string(f.get("path"),1024));p.size=Wire.integer(f.get("size"));
            Wire.need(ids.add(p.id)&&names.add(p.name.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(p.name)<0),"Duplicate or unsorted file");previous=p.name;fileNames.add(p.name.toLowerCase(Locale.ROOT));
            total+=p.size;Wire.need(total<=LIMIT,"Transfer exceeds limit");p.file=new File(root,p.id+".part");r.pieces.put(p.id,p);canonicalFiles.add(Wire.obj("id",p.id,"path",p.name,"size",p.size));}
        previous=null;for(Object item:dirs){String d=relative(Wire.string(item,1024));Wire.need(names.add(d.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(d)<0),"Duplicate or unsorted folder");previous=d;canonicalDirs.add(d);r.directories.add(d);}
        for(String name:names){int slash=name.lastIndexOf('/');while(slash>=0){Wire.need(!fileNames.contains(name.substring(0,slash)),"File used as a parent");slash=name.lastIndexOf('/',slash-1);}}
        Wire.need(total==Wire.integer(proposed.get("totalBytes")),"Incorrect total size");Wire.need(root.getUsableSpace()>total+1048576,"Insufficient phone staging space");
        r.manifest=Wire.obj("v",1,"transferId",proposed.get("transferId"),"files",canonicalFiles,"directories",canonicalDirs,"totalBytes",total);r.manifestHash=SecurePeer.hex(SecurePeer.sha(Wire.bytes(Wire.json(r.manifest))));Wire.need(r.manifestHash.equals(Wire.hash(input.get("manifestHash"))),"Manifest checksum changed");
        // Check existing names before accepting payload. No existing file is opened.
        for(Piece p:r.pieces.values())Wire.need(findPath(tree,p.name)==null,"Destination already exists");
        live();receive=r;List<Object> offsets=new ArrayList<>();for(Piece p:r.pieces.values())offsets.add(Wire.obj("id",p.id,"offset",0));return Wire.obj("receiveId",r.id,"folderName",display(treeRoot(tree)),"offsets",offsets);
    }
    synchronized Map<String,Object> call(String action,Map<String,Object> m)throws Exception{live();
        if(action.equals("bind-peer")){Source s=source(m);Wire.need(peer.equals(Wire.id(m.get("peerDeviceId"))),"Wrong approved peer");s.bound=true;return Wire.obj("ok",true);}
        if(action.equals("read-block")){Source s=source(m);Wire.need(s.bound&&s.fileId.equals(m.get("fileId")),"Unknown source grant");long offset=Wire.integer(m.get("offset"));int length=(int)Wire.integer(m.get("length"));Wire.need(length>0&&length<=BLOCK&&offset+length<=s.size,"Invalid source range");byte[] data=new byte[length];try(RandomAccessFile f=new RandomAccessFile(s.file,"r")){Wire.need(f.length()==s.size,"Source changed");f.seek(offset);f.readFully(data);}live();return Wire.obj("data",Wire.b64(data),"sha256",SecurePeer.hex(SecurePeer.sha(data)));}
        if(action.equals("source-hash")){Source s=source(m);Wire.need(s.bound&&s.fileId.equals(m.get("fileId")),"Unknown source grant");Map<String,Object> hash=hash(s.file);Wire.need(s.size==Wire.integer(hash.get("size"))&&s.hash.equals(hash.get("sha256")),"Source changed");return hash;}
        if(action.equals("write-block")){Receive r=receive(m);Piece p=piece(r,m);long offset=Wire.integer(m.get("offset"));byte[] data=Wire.un64(m.get("data"),1,BLOCK);Wire.need(p.complete==null&&p.offset==offset&&offset%BLOCK==0&&data.length==Math.min(BLOCK,p.size-offset),"Invalid write order");Wire.need(SecurePeer.hex(SecurePeer.sha(data)).equals(Wire.hash(m.get("sha256"))),"Block checksum mismatch");try(RandomAccessFile f=new RandomAccessFile(p.file,"rw")){Wire.need(f.length()==offset,"Staging file changed");f.seek(offset);f.write(data);f.getFD().sync();}live();p.offset+=data.length;return Wire.obj("id",p.id,"offset",p.offset);}
        if(action.equals("complete-file")){Receive r=receive(m);Piece p=piece(r,m);Wire.need(p.complete==null&&p.offset==p.size,"Incomplete file");String expected=Wire.hash(m.get("sha256"));if(p.size==0)try(FileOutputStream out=new FileOutputStream(p.file)){out.getFD().sync();}
            Map<String,Object> h=hash(p.file);Wire.need(Wire.integer(h.get("size"))==p.size&&expected.equals(h.get("sha256")),"Final checksum mismatch");
            Uri destination=createFile(r.tree,p.name);try(ParcelFileDescriptor descriptor=resolver.openFileDescriptor(destination,"w");FileInputStream in=new FileInputStream(p.file)){
                Wire.need(descriptor!=null,"Destination unavailable");try(FileOutputStream out=new FileOutputStream(descriptor.getFileDescriptor())){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){live();out.write(b,0,n);}out.getFD().sync();}
            }catch(Exception e){try{DocumentsContract.deleteDocument(resolver,destination);}catch(Exception ignored){}throw e;}
            try(InputStream in=resolver.openInputStream(destination)){Map<String,Object> actual=hash(in);Wire.need(Wire.integer(actual.get("size"))==p.size&&expected.equals(actual.get("sha256")),"Published document readback mismatch");}
            catch(Exception e){try{DocumentsContract.deleteDocument(resolver,destination);}catch(Exception ignored){}throw e;}
            live();p.published=destination;p.complete=expected;return Wire.obj("id",p.id,"ok",true);}
        if(action.equals("finish")){if(m.get("sourceId")!=null){Source s=source(m);Wire.need(s.bound,"Source not approved");s.file.delete();source=null;}
            else{Receive r=receive(m);List<Object> hashes=new ArrayList<>();for(Piece p:r.pieces.values()){Wire.need(p.complete!=null,"Unverified file");hashes.add(Wire.obj("id",p.id,"size",p.size,"sha256",p.complete));}for(String d:r.directories)directory(r.tree,d,true);
                // Durable final receipt precedes the wire finish-ok. It contains
                // hashes/counts only, and is deleted with this session's cache.
                File receipt=new File(root,r.id+".complete.json");try(FileOutputStream out=new FileOutputStream(receipt)){out.write(Wire.bytes(Wire.json(Wire.obj("v",1,"transferId",r.manifest.get("transferId"),"manifestHash",r.manifestHash,"hashes",hashes))));out.getFD().sync();}r.finished=true;for(Piece p:r.pieces.values())p.file.delete();receive=null;}
            return Wire.obj("ok",true);}
        if(action.equals("pause")){if(source!=null&&source.id.equals(m.get("sourceId"))){source.file.delete();source=null;}if(receive!=null&&receive.id.equals(m.get("receiveId"))){for(Piece p:receive.pieces.values())p.file.delete();receive=null;}return Wire.obj("ok",true);}throw new IllegalArgumentException("Unknown file operation");
    }
    private Source source(Map<String,Object> m){Wire.need(source!=null&&source.id.equals(m.get("sourceId")),"Unknown selected source");return source;}
    private Receive receive(Map<String,Object> m){Wire.need(receive!=null&&receive.id.equals(m.get("receiveId")),"Unknown selected destination");return receive;}
    private Piece piece(Receive r,Map<String,Object> m){Piece p=r.pieces.get(m.get("fileId"));Wire.need(p!=null,"Unknown file");return p;}
    private Map<String,Object> hash(File file)throws Exception{try(InputStream in=new FileInputStream(file)){return hash(in);}}
    private Map<String,Object> hash(InputStream in)throws Exception{Wire.need(in!=null,"File unavailable");MessageDigest hash=MessageDigest.getInstance("SHA-256");long length=0;byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){live();hash.update(b,0,n);length+=n;Wire.need(length<=LIMIT,"File too large");}return Wire.obj("size",length,"sha256",SecurePeer.hex(hash.digest()));}
    static String relative(String name){Wire.need(name!=null&&!name.isEmpty()&&Wire.bytes(name).length<=1024&&Normalizer.normalize(name,Normalizer.Form.NFC).equals(name)&&!java.util.regex.Pattern.compile("[\\\\\\x00-\\x1f\\x7f<>:\"|?*]").matcher(name).find(),"Unsafe file name");
        for(String p:name.split("/",-1))Wire.need(!p.isEmpty()&&!p.equals(".")&&!p.equals("..")&&!p.endsWith(".")&&!p.endsWith(" ")&&Wire.bytes(p).length<=240&&!p.equalsIgnoreCase(".mouse-flash-partials")&&!p.matches("(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\..*)?"),"Unsafe path component");return name;}
    private Uri treeRoot(Uri tree){return DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));}
    private String display(Uri uri){try(Cursor c=resolver.query(uri,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst())return c.getString(0);}catch(Exception ignored){}return context.getString(R.string.port_selected_folder);}
    private Uri child(Uri tree,Uri parent,String name,boolean requireDir)throws Exception{Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent));Uri found=null;
        try(Cursor c=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)){Wire.need(c!=null,"Folder provider unavailable");while(c.moveToNext()){String display=c.getString(1);if(display!=null&&display.equalsIgnoreCase(name)){Wire.need(found==null&&display.equals(name),"Ambiguous destination names");if(requireDir)Wire.need(DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)),"File used as folder");found=DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0));}}}return found;}
    private Uri directory(Uri tree,String path,boolean create)throws Exception{Uri current=treeRoot(tree);if(path.isEmpty())return current;for(String name:relative(path).split("/")){live();Uri next=child(tree,current,name,true);if(next==null){if(!create)return null;next=DocumentsContract.createDocument(resolver,current,DocumentsContract.Document.MIME_TYPE_DIR,name);Wire.need(next!=null&&name.equals(display(next)),"Could not create exact destination folder");}current=next;}return current;}
    private Uri findPath(Uri tree,String path)throws Exception{int slash=path.lastIndexOf('/');Uri parent=directory(tree,slash<0?"":path.substring(0,slash),false);return parent==null?null:child(tree,parent,path.substring(slash+1),false);}
    private Uri createFile(Uri tree,String path)throws Exception{int slash=path.lastIndexOf('/');String name=path.substring(slash+1);Uri parent=directory(tree,slash<0?"":path.substring(0,slash),true);Wire.need(child(tree,parent,name,false)==null,"Refusing to overwrite an existing file");Uri result=DocumentsContract.createDocument(resolver,parent,"application/octet-stream",name);Wire.need(result!=null,"Cannot create destination document");if(!name.equals(display(result))){try{DocumentsContract.deleteDocument(resolver,result);}catch(Exception ignored){}throw new IllegalArgumentException("Provider renamed destination; transfer refused");}return result;}
    synchronized void cancelTransfer(){if(source!=null){source.file.delete();source=null;}if(receive!=null){for(Piece p:receive.pieces.values()){p.file.delete();if(p.published!=null&&p.complete==null)try{DocumentsContract.deleteDocument(resolver,p.published);}catch(Exception ignored){}}receive=null;}}
    @Override public void close(){closed=true;cancelTransfer();delete(root);}
    private static void delete(File value){if(!java.nio.file.Files.isSymbolicLink(value.toPath())){File[] files=value.listFiles();if(files!=null)for(File f:files)delete(f);}value.delete();}
    static void cleanAbandoned(Context context){File[] candidates=context.getCacheDir().listFiles();if(candidates!=null)for(File file:candidates)if(file.getName().matches("port-[a-f0-9]{32}"))delete(file);}
}
