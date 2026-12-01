package black.mouse.home.flash;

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
final class FlashFiles implements AutoCloseable {
    static final int BLOCK=1048576;
    static final long LIMIT=100000000000L;
    final Context context;final ContentResolver resolver;final File root;
    volatile boolean closed=false;String peer="";
    Source source;Receive receive;
    static final class SendFile {String id,name,hash;File file;long size;}
    static final class Source {String id,transferId,manifestHash,boundPeer;boolean bound;Map<String,Object> manifest;Map<String,SendFile> files=new LinkedHashMap<>();}
    static final class Piece {String id,name;long size,offset;File file;String complete;Uri published;}
    static final class Receive {String id,manifestHash;Uri tree;Map<String,Object> manifest;Map<String,Piece> pieces=new LinkedHashMap<>();List<String> directories=new ArrayList<>();boolean finished=false;}
    FlashFiles(Context context)throws Exception{this.context=context;this.resolver=context.getContentResolver();this.peer="";root=new File(context.getCacheDir(),"home-flash-"+FileCrypto.randomId());Wire.need(root.mkdir(),"Unable to create private transfer directory");}
    void live(){Wire.need(!closed,"File session closed");}
    void approvePeer(String value){live();peer=Wire.id(value);}
    Map<String,Object> select(List<Uri> uris)throws Exception{
        live();cancelTransfer();Wire.need(uris!=null&&!uris.isEmpty()&&uris.size()<=1000,"Выберите от 1 до 1000 файлов.");
        Map<String,Uri> choices=new java.util.TreeMap<>();for(Uri uri:uris){Wire.need("content".equals(uri.getScheme()),"Выберите файл на устройстве.");String name=relative(documentName(uri));Wire.need(!name.contains("/")&&choices.put(name,uri)==null,"Имена выбранных файлов повторяются.");}
        return selectItems(choices,new ArrayList<>());
    }
    Map<String,Object> selectFolder(Uri tree)throws Exception{
        live();cancelTransfer();Wire.need(tree!=null&&DocumentsContract.isTreeUri(tree),"Выберите папку.");Map<String,Uri> choices=new java.util.TreeMap<>();List<String> dirs=new ArrayList<>();collect(tree,treeRoot(tree),"",choices,dirs,0);java.util.Collections.sort(dirs);return selectItems(choices,dirs);
    }
    private String documentName(Uri uri)throws Exception{try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){Wire.need(c!=null&&c.moveToFirst(),"Файл недоступен.");return c.getString(0);}}
    private void collect(Uri tree,Uri parent,String prefix,Map<String,Uri> files,List<String> dirs,int depth)throws Exception{
        Wire.need(depth<32,"Слишком много вложенных папок.");Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent));
        try(Cursor c=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)){
            Wire.need(c!=null,"Папка недоступна.");while(c.moveToNext()){live();Wire.need(files.size()+dirs.size()<1000,"На телефоне можно выбрать до 1000 файлов и папок за одну передачу.");String name=relative(prefix+c.getString(1));Uri uri=DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0));
                if(DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2))){dirs.add(name);collect(tree,uri,name+"/",files,dirs,depth+1);}else Wire.need(files.put(name,uri)==null,"Имена файлов повторяются.");}
        }
    }
    private Map<String,Object> selectItems(Map<String,Uri> choices,List<String> directories)throws Exception{
        Wire.need(!choices.isEmpty()||!directories.isEmpty(),"Папка пуста.");Source s=new Source();s.id=FileCrypto.randomId();s.transferId=FileCrypto.randomId();Set<String> names=new HashSet<>();List<Object> listed=new ArrayList<>();long total=0;
        try{
            for(Map.Entry<String,Uri> choice:choices.entrySet()){
                Wire.need(names.add(choice.getKey().toLowerCase(Locale.ROOT)),"Имена файлов различаются только регистром.");SendFile item=new SendFile();item.id=FileCrypto.randomId();item.name=choice.getKey();item.file=new File(root,item.id+".source");s.files.put(item.id,item);
                MessageDigest digest=MessageDigest.getInstance("SHA-256");try(InputStream in=resolver.openInputStream(choice.getValue());FileOutputStream out=new FileOutputStream(item.file)){
                    Wire.need(in!=null,"Выбранный файл недоступен.");byte[] block=new byte[65536];for(int n;(n=in.read(block))!=-1;){live();if(n==0)continue;Wire.need(total+n<=LIMIT,"Передача превышает 100 ГБ.");Wire.need(root.getUsableSpace()>n+1048576,"Недостаточно места для подготовки передачи.");out.write(block,0,n);digest.update(block,0,n);item.size+=n;total+=n;}out.getFD().sync();}
                item.hash=FileCrypto.hex(digest.digest());listed.add(Wire.obj("id",item.id,"path",item.name,"size",item.size));
            }
            for(String d:directories)Wire.need(names.add(d.toLowerCase(Locale.ROOT)),"Имена папок повторяются.");
            s.manifest=Wire.obj("v",1,"transferId",s.transferId,"files",listed,"directories",new ArrayList<Object>(directories),"totalBytes",total);s.manifestHash=FileCrypto.hex(FileCrypto.sha(Wire.bytes(Wire.json(s.manifest))));Wire.need(Wire.bytes(Wire.json(s.manifest)).length<2*1024*1024,"Список файлов слишком большой.");source=s;return selected(s);
        }catch(Exception e){for(SendFile f:s.files.values())f.file.delete();throw e;}
    }
    Map<String,Object> resumeSource(String transfer){live();Wire.need(source!=null&&source.transferId.equals(transfer),"Выберите файлы заново.");return selected(source);}
    private Map<String,Object> selected(Source s){return Wire.obj("sourceId",s.id,"manifest",s.manifest,"manifestHash",s.manifestHash);}
    Map<String,Object> destination(Map<String,Object> input,Uri tree)throws Exception{live();Wire.need(source==null&&receive==null&&tree!=null&&"content".equals(tree.getScheme())&&DocumentsContract.isTreeUri(tree),"Choose a document folder");
        Wire.need(peer.equals(Wire.id(input.get("peerDeviceId")))&&!Boolean.TRUE.equals(input.get("resume")),"Fresh session approval required");
        Map<String,Object> proposed=Wire.object(input.get("manifest"));Wire.keys(proposed,"v","transferId","files","directories","totalBytes");Wire.need(Wire.integer(proposed.get("v"))==1,"Bad manifest version");Wire.id(proposed.get("transferId"));
        List<Object> files=Wire.array(proposed.get("files")),dirs=Wire.array(proposed.get("directories"));
        Wire.need(files.size()+dirs.size()>0&&files.size()<=1000&&dirs.size()<=1000,"Phone supports at most 1000 files and 1000 folders per selection");
        long total=0;String previous=null;Set<String> names=new HashSet<>(),ids=new HashSet<>(),fileNames=new HashSet<>();List<Object> canonicalFiles=new ArrayList<>(),canonicalDirs=new ArrayList<>();Receive r=new Receive();r.id=FileCrypto.randomId();r.tree=tree;
        for(Object item:files){Map<String,Object> f=Wire.object(item);Wire.keys(f,"id","path","size");Piece p=new Piece();p.id=Wire.id(f.get("id"));p.name=relative(Wire.string(f.get("path"),1024));p.size=Wire.integer(f.get("size"));
            Wire.need(ids.add(p.id)&&names.add(p.name.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(p.name)<0),"Duplicate or unsorted file");previous=p.name;fileNames.add(p.name.toLowerCase(Locale.ROOT));
            total+=p.size;Wire.need(total<=LIMIT,"Transfer exceeds limit");p.file=new File(root,p.id+".part");r.pieces.put(p.id,p);canonicalFiles.add(Wire.obj("id",p.id,"path",p.name,"size",p.size));}
        previous=null;for(Object item:dirs){String d=relative(Wire.string(item,1024));Wire.need(names.add(d.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(d)<0),"Duplicate or unsorted folder");previous=d;canonicalDirs.add(d);r.directories.add(d);}
        for(String name:names){int slash=name.lastIndexOf('/');while(slash>=0){Wire.need(!fileNames.contains(name.substring(0,slash)),"File used as a parent");slash=name.lastIndexOf('/',slash-1);}}
        Wire.need(total==Wire.integer(proposed.get("totalBytes")),"Incorrect total size");Wire.need(root.getUsableSpace()>total+1048576,"Insufficient phone staging space");
        r.manifest=Wire.obj("v",1,"transferId",proposed.get("transferId"),"files",canonicalFiles,"directories",canonicalDirs,"totalBytes",total);r.manifestHash=FileCrypto.hex(FileCrypto.sha(Wire.bytes(Wire.json(r.manifest))));Wire.need(r.manifestHash.equals(Wire.hash(input.get("manifestHash"))),"Manifest checksum changed");
        // Check existing names before accepting payload. No existing file is opened.
        for(Piece p:r.pieces.values())Wire.need(findPath(tree,p.name)==null,"В папке уже есть файл с таким именем. Выберите другую папку.");
        for(String directory:r.directories)directory(tree,directory,false);
        if(!r.pieces.isEmpty())probePublication(tree);
        live();receive=r;List<Object> offsets=new ArrayList<>();for(Piece p:r.pieces.values())offsets.add(Wire.obj("id",p.id,"offset",0));return Wire.obj("receiveId",r.id,"folderName",display(treeRoot(tree)),"offsets",offsets);
    }
    synchronized Map<String,Object> call(String action,Map<String,Object> m)throws Exception{live();
        if(action.equals("bind-peer")){Source s=source(m);Wire.need(peer.equals(Wire.id(m.get("peerDeviceId")))&&(s.boundPeer==null||s.boundPeer.equals(peer)),"Wrong approved peer");s.bound=true;s.boundPeer=peer;return Wire.obj("ok",true);}
        if(action.equals("read-block")){Source s=source(m);SendFile p=s.files.get(m.get("fileId"));Wire.need(s.bound&&p!=null,"Unknown source grant");long offset=Wire.integer(m.get("offset")),requested=Wire.integer(m.get("length"));Wire.need(requested>0&&requested<=BLOCK&&offset+requested<=p.size,"Invalid source range");int length=(int)requested;byte[] data=new byte[length];try(RandomAccessFile f=new RandomAccessFile(p.file,"r")){Wire.need(f.length()==p.size,"Source changed");f.seek(offset);f.readFully(data);}live();return Wire.obj("data",Wire.b64(data),"sha256",FileCrypto.hex(FileCrypto.sha(data)));}
        if(action.equals("source-hash")){Source s=source(m);SendFile p=s.files.get(m.get("fileId"));Wire.need(s.bound&&p!=null,"Unknown source grant");Map<String,Object> hash=hash(p.file);Wire.need(p.size==Wire.integer(hash.get("size"))&&p.hash.equals(hash.get("sha256")),"Source changed");return hash;}
        if(action.equals("write-block")){Receive r=receive(m);Piece p=piece(r,m);long offset=Wire.integer(m.get("offset"));byte[] data=Wire.un64(m.get("data"),1,BLOCK);Wire.need(p.complete==null&&p.offset==offset&&offset%BLOCK==0&&data.length==Math.min(BLOCK,p.size-offset),"Invalid write order");Wire.need(FileCrypto.hex(FileCrypto.sha(data)).equals(Wire.hash(m.get("sha256"))),"Block checksum mismatch");try(RandomAccessFile f=new RandomAccessFile(p.file,"rw")){Wire.need(f.length()==offset,"Staging file changed");f.seek(offset);f.write(data);f.getFD().sync();}live();p.offset+=data.length;return Wire.obj("id",p.id,"offset",p.offset);}
        if(action.equals("complete-file")){Receive r=receive(m);Piece p=piece(r,m);Wire.need(p.complete==null&&p.offset==p.size,"Incomplete file");String expected=Wire.hash(m.get("sha256"));if(p.size==0)try(FileOutputStream out=new FileOutputStream(p.file)){out.getFD().sync();}
            Map<String,Object> h=hash(p.file);Wire.need(Wire.integer(h.get("size"))==p.size&&expected.equals(h.get("sha256")),"Final checksum mismatch");
            // Native copying never writes into the final filename. A process
            // death during provider I/O leaves an explicitly named .part.
            int slash=p.name.lastIndexOf('/');String temporary=(slash<0?"":p.name.substring(0,slash+1))+".mouse-flash-"+r.id+"-"+p.id+".part";
            Uri owned=createFile(r.tree,temporary);
            try{
                publicationFlags(owned);
                try(ParcelFileDescriptor descriptor=resolver.openFileDescriptor(owned,"w");FileInputStream in=new FileInputStream(p.file)){
                    Wire.need(descriptor!=null,"Destination unavailable");try(FileOutputStream out=new FileOutputStream(descriptor.getFileDescriptor())){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){live();out.write(b,0,n);}out.getFD().sync();}
                }
                verifyPublished(owned,p.size,expected);live();owned=renameOwned(r.tree,owned,p.name);verifyPublished(owned,p.size,expected);live();
                p.published=owned;p.complete=expected;return Wire.obj("id",p.id,"ok",true);
            }catch(Exception e){try{DocumentsContract.deleteDocument(resolver,owned);}catch(Exception ignored){}throw e;}}
        if(action.equals("finish")){if(m.get("sourceId")!=null){Source s=source(m);Wire.need(s.bound,"Source not approved");for(SendFile f:s.files.values())f.file.delete();source=null;}
            else{Receive r=receive(m);List<Object> hashes=new ArrayList<>();for(Piece p:r.pieces.values()){Wire.need(p.complete!=null,"Unverified file");hashes.add(Wire.obj("id",p.id,"size",p.size,"sha256",p.complete));}for(String d:r.directories)directory(r.tree,d,true);
                // Durable final receipt precedes the wire finish-ok. It contains
                // hashes/counts only, and is deleted with this session's cache.
                File receipt=new File(root,r.id+".complete.json");try(FileOutputStream out=new FileOutputStream(receipt)){out.write(Wire.bytes(Wire.json(Wire.obj("v",1,"transferId",r.manifest.get("transferId"),"manifestHash",r.manifestHash,"hashes",hashes))));out.getFD().sync();}r.finished=true;for(Piece p:r.pieces.values())p.file.delete();receive=null;}
            return Wire.obj("ok",true);}
        if(action.equals("pause")){if(source!=null&&source.id.equals(m.get("sourceId"))){source.bound=false;}if(receive!=null&&receive.id.equals(m.get("receiveId"))){for(Piece p:receive.pieces.values())p.file.delete();receive=null;}return Wire.obj("ok",true);}throw new IllegalArgumentException("Unknown file operation");
    }
    private Source source(Map<String,Object> m){Wire.need(source!=null&&source.id.equals(m.get("sourceId")),"Unknown selected source");return source;}
    private Receive receive(Map<String,Object> m){Wire.need(receive!=null&&receive.id.equals(m.get("receiveId")),"Unknown selected destination");return receive;}
    private Piece piece(Receive r,Map<String,Object> m){Piece p=r.pieces.get(m.get("fileId"));Wire.need(p!=null,"Unknown file");return p;}
    private Map<String,Object> hash(File file)throws Exception{try(InputStream in=new FileInputStream(file)){return hash(in);}}
    private Map<String,Object> hash(InputStream in)throws Exception{Wire.need(in!=null,"File unavailable");MessageDigest hash=MessageDigest.getInstance("SHA-256");long length=0;byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){live();hash.update(b,0,n);length+=n;Wire.need(length<=LIMIT,"File too large");}return Wire.obj("size",length,"sha256",FileCrypto.hex(hash.digest()));}
    static String relative(String name){Wire.need(name!=null&&!name.isEmpty()&&Wire.bytes(name).length<=1024&&Normalizer.normalize(name,Normalizer.Form.NFC).equals(name)&&!java.util.regex.Pattern.compile("[\\\\\\x00-\\x1f\\x7f<>:\"|?*]").matcher(name).find(),"Unsafe file name");
        for(String p:name.split("/",-1))Wire.need(!p.isEmpty()&&!p.equals(".")&&!p.equals("..")&&!p.endsWith(".")&&!p.endsWith(" ")&&Wire.bytes(p).length<=240&&!p.equalsIgnoreCase(".mouse-flash-partials")&&!p.matches("(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\..*)?"),"Unsafe path component");return name;}
    private Uri treeRoot(Uri tree){return DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));}
    private String display(Uri uri){try(Cursor c=resolver.query(uri,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst())return c.getString(0);}catch(Exception ignored){}return "Выбранная папка";}
    private Uri child(Uri tree,Uri parent,String name,boolean requireDir)throws Exception{Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent));Uri found=null;
        try(Cursor c=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)){Wire.need(c!=null,"Folder provider unavailable");while(c.moveToNext()){String display=c.getString(1);if(display!=null&&display.equalsIgnoreCase(name)){Wire.need(found==null&&display.equals(name),"Ambiguous destination names");if(requireDir)Wire.need(DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)),"File used as folder");found=DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0));}}}return found;}
    private Uri directory(Uri tree,String path,boolean create)throws Exception{Uri current=treeRoot(tree);if(path.isEmpty())return current;for(String name:relative(path).split("/")){live();Uri next=child(tree,current,name,true);if(next==null){if(!create)return null;next=DocumentsContract.createDocument(resolver,current,DocumentsContract.Document.MIME_TYPE_DIR,name);Wire.need(next!=null&&name.equals(display(next)),"Could not create exact destination folder");}current=next;}return current;}
    private Uri findPath(Uri tree,String path)throws Exception{int slash=path.lastIndexOf('/');Uri parent=directory(tree,slash<0?"":path.substring(0,slash),false);return parent==null?null:child(tree,parent,path.substring(slash+1),false);}
    private Uri createFile(Uri tree,String path)throws Exception{int slash=path.lastIndexOf('/');String name=path.substring(slash+1);Uri parent=directory(tree,slash<0?"":path.substring(0,slash),true);Wire.need(child(tree,parent,name,false)==null,"В папке уже есть файл с таким именем. Выберите другую папку.");Uri result=DocumentsContract.createDocument(resolver,parent,"application/octet-stream",name);Wire.need(result!=null,"Cannot create destination document");if(!name.equals(display(result))){try{DocumentsContract.deleteDocument(resolver,result);}catch(Exception ignored){}throw new IllegalArgumentException("Provider renamed destination; transfer refused");}return result;}
    private void publicationFlags(Uri document)throws Exception{
        try(Cursor c=resolver.query(document,new String[]{DocumentsContract.Document.COLUMN_FLAGS},null,null,null)){
            int required=DocumentsContract.Document.FLAG_SUPPORTS_RENAME|DocumentsContract.Document.FLAG_SUPPORTS_DELETE;
            Wire.need(c!=null&&c.moveToFirst()&&(c.getInt(0)&required)==required,"Эта папка не поддерживает безопасное завершение передачи. Выберите другую папку на устройстве.");
        }
    }
    private Uri renameOwned(Uri tree,Uri owned,String path)throws Exception{
        Wire.need(findPath(tree,path)==null,"В папке уже есть файл с таким именем. Выберите другую папку.");String name=path.substring(path.lastIndexOf('/')+1);
        Uri renamed=DocumentsContract.renameDocument(resolver,owned,name);Wire.need(renamed!=null,"Папка не подтвердила сохранение файла.");
        if(!name.equals(display(renamed))){try{DocumentsContract.deleteDocument(resolver,renamed);}catch(Exception ignored){}throw new IllegalArgumentException("Имя файла занято. Выберите другую папку.");}
        return renamed;
    }
    private void verifyPublished(Uri document,long size,String expected)throws Exception{
        try(InputStream in=resolver.openInputStream(document)){Map<String,Object> actual=hash(in);Wire.need(Wire.integer(actual.get("size"))==size&&expected.equals(actual.get("sha256")),"Published document readback mismatch");}
    }
    private void probePublication(Uri tree)throws Exception{
        String prefix=".mouse-flash-check-"+FileCrypto.randomId();Uri owned=createFile(tree,prefix+".part");
        try{
            publicationFlags(owned);
            try(ParcelFileDescriptor descriptor=resolver.openFileDescriptor(owned,"w")){Wire.need(descriptor!=null,"Папка недоступна.");try(FileOutputStream out=new FileOutputStream(descriptor.getFileDescriptor())){out.getFD().sync();}}
            owned=renameOwned(tree,owned,prefix+".ready");verifyPublished(owned,0,FileCrypto.hex(FileCrypto.sha(new byte[0])));
        }finally{Wire.need(DocumentsContract.deleteDocument(resolver,owned),"Папка не позволяет убрать временный файл. Выберите другую папку.");}
    }
    synchronized void cancelTransfer(){if(source!=null){for(SendFile f:source.files.values())f.file.delete();source=null;}if(receive!=null){for(Piece p:receive.pieces.values()){p.file.delete();if(p.published!=null&&p.complete==null)try{DocumentsContract.deleteDocument(resolver,p.published);}catch(Exception ignored){}}receive=null;}}
    @Override public void close(){closed=true;cancelTransfer();delete(root);}
    private static void delete(File value){if(!java.nio.file.Files.isSymbolicLink(value.toPath())){File[] files=value.listFiles();if(files!=null)for(File f:files)delete(f);}value.delete();}
    static void cleanAbandoned(Context context){File[] candidates=context.getCacheDir().listFiles();if(candidates!=null)for(File file:candidates)if(file.getName().matches("home-flash-[a-f0-9]{32}"))delete(file);}
}
