package black.mouse.home.flash;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.AtomicFile;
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

/** Profile-scoped durable files; live source/destination capabilities stay ephemeral. */
final class FlashFiles implements AutoCloseable {
    static final int BLOCK=1048576;
    static final long LIMIT=100000000000L;
    final Context context;final ContentResolver resolver;final File root;final FlashDownloads downloads;
    volatile boolean closed=false,pauseRequested=false;String peer="";
    volatile Source source;volatile Receive receive;
    static final class SendFile {String id,name,hash;File file;long size;}
    static final class Source {String id,transferId,manifestHash,boundPeer;boolean bound;File directory;Map<String,Object> manifest;Map<String,SendFile> files=new LinkedHashMap<>();}
    static final class Piece {String id,name;long size,offset;File file;String complete;Uri published,pending;}
    static final class Receive {String id,manifestHash,boundPeer;File directory;Uri tree;Map<String,Object> manifest;Map<String,Piece> pieces=new LinkedHashMap<>();List<String> directories=new ArrayList<>();boolean finished=false;}
    FlashFiles(Context context,String profile)throws Exception{this(context,profile,true);}
    private FlashFiles(Context context,String profile,boolean maintain)throws Exception{
        this.context=context.getApplicationContext();this.resolver=context.getContentResolver();this.peer="";
        Wire.need(profile!=null&&profile.matches("(?:account-[1-9][0-9]{0,15}|guest-[a-zA-Z0-9-]{1,80})"),"Invalid Flash profile");
        root=new File(new File(context.getNoBackupFilesDir(),"mouse-flash-v2"),FileCrypto.hex(FileCrypto.sha(Wire.bytes(profile))));
        downloads=new FlashDownloads(context,profile);
        Wire.need(root.isDirectory()||root.mkdirs(),"Unable to create private transfer directory");
        // A selection that died before writing its initial journal is never
        // offered for resume. Complete journals and user files are preserved.
        File[] entries=root.listFiles();if(maintain&&entries!=null)for(File entry:entries)if(entry.getName().matches("[a-f0-9]{32}")&&!new File(entry,"state.json").exists()&&!new File(entry,"state.json.bak").exists())delete(entry);
    }
    void live(){Wire.need(!closed&&!pauseRequested,"File session closed or paused");}
    void approvePeer(String value){live();peer=Wire.id(value);}
    synchronized Map<String,Object> select(List<Uri> uris)throws Exception{
        long started=System.nanoTime();
        live();pauseActive();Wire.need(uris!=null&&!uris.isEmpty()&&uris.size()<=1000,"Выберите от 1 до 1000 файлов.");
        Map<String,Uri> choices=new java.util.TreeMap<>();for(Uri uri:uris){Wire.need("content".equals(uri.getScheme()),"Выберите файл на устройстве.");String name=relative(documentName(uri));Wire.need(!name.contains("/")&&choices.put(name,uri)==null,"Имена выбранных файлов повторяются.");}
        return prepared(selectItems(choices,new ArrayList<>()),started);
    }
    synchronized Map<String,Object> selectFolder(Uri tree)throws Exception{
        long started=System.nanoTime();
        live();pauseActive();Wire.need(tree!=null&&DocumentsContract.isTreeUri(tree),"Выберите папку.");Map<String,Uri> choices=new java.util.TreeMap<>();List<String> dirs=new ArrayList<>();collect(tree,treeRoot(tree),"",choices,dirs,0);java.util.Collections.sort(dirs);return prepared(selectItems(choices,dirs),started);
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
        Wire.need(!choices.isEmpty()||!directories.isEmpty(),"Папка пуста.");Source s=new Source();s.id=FileCrypto.randomId();s.transferId=FileCrypto.randomId();s.directory=newTransfer(s.transferId);Set<String> names=new HashSet<>();List<Object> listed=new ArrayList<>();long total=0;
        try{
            for(Map.Entry<String,Uri> choice:choices.entrySet()){
                Wire.need(names.add(choice.getKey().toLowerCase(Locale.ROOT)),"Имена файлов различаются только регистром.");SendFile item=new SendFile();item.id=FileCrypto.randomId();item.name=choice.getKey();item.file=new File(s.directory,item.id+".source");s.files.put(item.id,item);
                MessageDigest digest=MessageDigest.getInstance("SHA-256");try(InputStream in=resolver.openInputStream(choice.getValue());FileOutputStream out=new FileOutputStream(item.file)){
                    Wire.need(in!=null,"Выбранный файл недоступен.");byte[] block=new byte[65536];for(int n;(n=in.read(block))!=-1;){live();if(n==0)continue;Wire.need(total+n<=LIMIT,"Передача превышает 100 ГБ.");Wire.need(root.getUsableSpace()>n+1048576,"Недостаточно места для подготовки передачи.");out.write(block,0,n);digest.update(block,0,n);item.size+=n;total+=n;}out.getFD().sync();}
                item.hash=FileCrypto.hex(digest.digest());listed.add(Wire.obj("id",item.id,"path",item.name,"size",item.size));
            }
            for(String d:directories)Wire.need(names.add(d.toLowerCase(Locale.ROOT)),"Имена папок повторяются.");
            s.manifest=Wire.obj("v",1,"transferId",s.transferId,"files",listed,"directories",new ArrayList<Object>(directories),"totalBytes",total);s.manifestHash=FileCrypto.hex(FileCrypto.sha(Wire.bytes(Wire.json(s.manifest))));Wire.need(Wire.bytes(Wire.json(s.manifest)).length<2*1024*1024,"Список файлов слишком большой.");saveSource(s);source=s;return selected(s);
        }catch(Exception e){delete(s.directory);throw e;}
    }
    synchronized Map<String,Object> resumeSource(String transfer)throws Exception{long started=System.nanoTime();live();pauseActive();source=loadSource(Wire.id(transfer));return prepared(selected(source),started);}
    private Map<String,Object> prepared(Map<String,Object> result,long started){result.put("preparationMs",Math.max(0L,(System.nanoTime()-started)/1000000L));return result;}
    private Map<String,Object> selected(Source s){return Wire.obj("sourceId",s.id,"manifest",s.manifest,"manifestHash",s.manifestHash);}
    private File newTransfer(String id){
        File[] entries=root.listFiles();Wire.need(entries==null||entries.length<80,"Сохранено слишком много передач. Удалите ненужные записи Флэш.");
        File folder=new File(root,Wire.id(id));Wire.need(!folder.exists()&&folder.mkdir(),"Эта передача уже сохранена. Выберите «Продолжить сохранённую передачу».");return folder;
    }
    private static void atomic(File file,Map<String,Object> value)throws Exception{
        AtomicFile target=new AtomicFile(file);FileOutputStream out=null;
        try{out=target.startWrite();out.write(Wire.bytes(Wire.json(value)));out.getFD().sync();target.finishWrite(out);}
        catch(Exception error){if(out!=null)target.failWrite(out);throw error;}
    }
    private static Map<String,Object> readAtomic(File file,int maximum)throws Exception{
        try(InputStream in=new AtomicFile(file).openRead();java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];for(int n;(n=in.read(buffer))!=-1;){Wire.need(out.size()+n<=maximum,"Saved transfer is too large");out.write(buffer,0,n);}
            return Wire.parse(Wire.utf8(out.toByteArray()),maximum);
        }
    }
    private void saveSource(Source s)throws Exception{
        List<Object> hashes=new ArrayList<>();for(SendFile f:s.files.values())hashes.add(Wire.obj("id",f.id,"sha256",f.hash));
        atomic(new File(s.directory,"state.json"),Wire.obj("v",1,"role","send","manifest",s.manifest,"manifestHash",s.manifestHash,"peerDeviceId",s.boundPeer,"hashes",hashes));
    }
    private void saveReceive(Receive r)throws Exception{
        List<Object> pieces=new ArrayList<>();for(Piece p:r.pieces.values())pieces.add(Wire.obj("id",p.id,"complete",p.complete,"published",p.published==null?null:p.published.toString(),"pending",p.pending==null?null:p.pending.toString()));
        atomic(new File(r.directory,"state.json"),Wire.obj("v",1,"role",r.finished?"complete":"receive","manifest",r.manifest,"manifestHash",r.manifestHash,"peerDeviceId",r.boundPeer,"tree",r.tree.toString(),"pieces",pieces));
    }
    private Map<String,Object> record(String transfer)throws Exception{
        File folder=new File(root,Wire.id(transfer));Map<String,Object> value=readAtomic(new File(folder,"state.json"),4*1024*1024);
        Wire.need(Wire.integer(value.get("v"))==1,"Invalid saved transfer");
        Map<String,Object> manifest=Wire.object(value.get("manifest"));Wire.keys(manifest,"v","transferId","files","directories","totalBytes");
        Wire.need(Wire.integer(manifest.get("v"))==1&&transfer.equals(Wire.id(manifest.get("transferId"))),"Saved transfer changed");
        Wire.need(FileCrypto.hex(FileCrypto.sha(Wire.bytes(Wire.json(manifest)))).equals(Wire.hash(value.get("manifestHash"))),"Saved manifest checksum changed");
        List<Object> files=Wire.array(manifest.get("files")),dirs=Wire.array(manifest.get("directories"));
        Wire.need(files.size()<=1000&&dirs.size()<=1000&&files.size()+dirs.size()>0,"Invalid saved manifest");
        Set<String> ids=new HashSet<>(),names=new HashSet<>(),fileNames=new HashSet<>();long total=0;String previous=null;
        for(Object item:files){Map<String,Object> f=Wire.object(item);Wire.keys(f,"id","path","size");String name=relative(Wire.string(f.get("path"),1024));long size=Wire.integer(f.get("size"));
            Wire.need(size<=LIMIT&&ids.add(Wire.id(f.get("id")))&&names.add(name.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(name)<0),"Saved manifest changed");
            fileNames.add(name.toLowerCase(Locale.ROOT));previous=name;total+=size;Wire.need(total<=LIMIT,"Saved transfer exceeds limit");}
        previous=null;for(Object item:dirs){String name=relative(Wire.string(item,1024));Wire.need(names.add(name.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(name)<0),"Saved folders changed");previous=name;}
        for(String name:names){int slash=name.lastIndexOf('/');while(slash>=0){Wire.need(!fileNames.contains(name.substring(0,slash)),"Saved file used as parent");slash=name.lastIndexOf('/',slash-1);}}
        Wire.need(total==Wire.integer(manifest.get("totalBytes")),"Saved total changed");return value;
    }
    private Source loadSource(String transfer)throws Exception{
        Map<String,Object> data=record(transfer);Wire.need("send".equals(data.get("role")),"Выберите отправляемые файлы заново.");
        Source s=new Source();s.directory=new File(root,transfer);s.id=FileCrypto.randomId();s.transferId=transfer;s.manifest=Wire.object(data.get("manifest"));s.manifestHash=Wire.hash(data.get("manifestHash"));
        if(data.get("peerDeviceId")!=null)s.boundPeer=Wire.id(data.get("peerDeviceId"));
        Map<String,String> hashes=new HashMap<>();for(Object item:Wire.array(data.get("hashes"))){Map<String,Object> h=Wire.object(item);Wire.need(hashes.put(Wire.id(h.get("id")),Wire.hash(h.get("sha256")))==null,"Duplicate source hash");}
        for(Object item:Wire.array(s.manifest.get("files"))){Map<String,Object> f=Wire.object(item);SendFile p=new SendFile();p.id=Wire.id(f.get("id"));p.name=relative((String)f.get("path"));p.size=Wire.integer(f.get("size"));p.hash=hashes.get(p.id);p.file=new File(s.directory,p.id+".source");
            Wire.need(p.hash!=null&&p.file.isFile()&&p.file.length()==p.size,"Сохранённый источник изменился. Выберите файлы заново.");
            // Re-validate selected private staging before granting it to a new
            // session. No stale source capability survives process death.
            Map<String,Object> actual=hash(p.file);Wire.need(p.hash.equals(actual.get("sha256")),"Сохранённый источник изменился. Выберите файлы заново.");s.files.put(p.id,p);}
        Wire.need(hashes.size()==s.files.size(),"Source inventory changed");return s;
    }
    private Receive loadReceive(String transfer)throws Exception{
        Map<String,Object> data=record(transfer);Wire.need("receive".equals(data.get("role"))||"complete".equals(data.get("role")),"Сохранённая передача не найдена.");
        Receive r=new Receive();r.directory=new File(root,transfer);r.id=FileCrypto.randomId();r.manifest=Wire.object(data.get("manifest"));r.manifestHash=Wire.hash(data.get("manifestHash"));r.boundPeer=Wire.id(data.get("peerDeviceId"));r.finished="complete".equals(data.get("role"));
        r.tree=Uri.parse(Wire.string(data.get("tree"),8192));Wire.need("content".equals(r.tree.getScheme())&&DocumentsContract.isTreeUri(r.tree),"Saved folder changed");
        Map<String,Map<String,Object>> saved=new HashMap<>();for(Object item:Wire.array(data.get("pieces"))){Map<String,Object> p=Wire.object(item);Wire.need(saved.put(Wire.id(p.get("id")),p)==null,"Duplicate saved file");}
        for(Object item:Wire.array(r.manifest.get("files"))){Map<String,Object> f=Wire.object(item);Piece p=new Piece();p.id=Wire.id(f.get("id"));p.name=relative((String)f.get("path"));p.size=Wire.integer(f.get("size"));p.file=new File(r.directory,p.id+".part");Map<String,Object> state=saved.get(p.id);Wire.need(state!=null,"Missing saved file");
            if(state.get("complete")!=null){p.complete=Wire.hash(state.get("complete"));p.published=Uri.parse(Wire.string(state.get("published"),8192));Wire.need("content".equals(p.published.getScheme()),"Saved file URI changed");p.offset=p.size;}
            else{
                File checkpoint=new File(r.directory,p.id+".checkpoint");if(checkpoint.exists()||new File(checkpoint+".bak").exists()){
                    Map<String,Object> mark=readAtomic(checkpoint,256);Wire.keys(mark,"offset","sha256");long offset=Wire.integer(mark.get("offset"));
                    Wire.need(offset>0&&offset<=p.size&&(offset==p.size||offset%BLOCK==0)&&p.file.isFile()&&p.file.length()>=offset,"Сохранённая часть файла повреждена.");
                    int last=(int)(offset%BLOCK==0?BLOCK:offset%BLOCK);byte[] bytes=new byte[last];try(RandomAccessFile file=new RandomAccessFile(p.file,"rw")){file.seek(offset-last);file.readFully(bytes);Wire.need(FileCrypto.hex(FileCrypto.sha(bytes)).equals(Wire.hash(mark.get("sha256"))),"Сохранённая часть файла повреждена.");if(file.length()!=offset){file.setLength(offset);file.getFD().sync();}}p.offset=offset;
                }else if(p.file.exists()){try(RandomAccessFile file=new RandomAccessFile(p.file,"rw")){file.setLength(0);file.getFD().sync();}}
                if(state.get("pending")!=null){p.pending=Uri.parse(Wire.string(state.get("pending"),8192));Wire.need("content".equals(p.pending.getScheme()),"Saved temporary URI changed");}
            }r.pieces.put(p.id,p);
        }
        Wire.need(saved.size()==r.pieces.size(),"Saved file inventory changed");for(Object item:Wire.array(r.manifest.get("directories")))r.directories.add(relative((String)item));return r;
    }
    synchronized Uri resumeTree(String transfer)throws Exception{Map<String,Object> state=record(Wire.id(transfer));Wire.need(peer.equals(state.get("peerDeviceId")),"Продолжить можно только с прежним устройством.");return Uri.parse(Wire.string(state.get("tree"),8192));}
    private Map<String,Object> restoreDestination(Map<String,Object> input,Uri chosen)throws Exception{
        String transfer=Wire.id(Wire.object(input.get("manifest")).get("transferId"));Map<String,Object> stored=record(transfer);
        Wire.need(peer.equals(stored.get("peerDeviceId"))&&Wire.hash(input.get("manifestHash")).equals(stored.get("manifestHash")),"Продолжить можно только с прежним устройством и тем же списком файлов.");
        Receive r=loadReceive(transfer);
        Wire.need(peer.equals(r.boundPeer)&&r.manifestHash.equals(Wire.hash(input.get("manifestHash")))&&Wire.json(r.manifest).equals(Wire.json(Wire.object(input.get("manifest")))),"Продолжить можно только с прежним устройством и тем же списком файлов.");
        Wire.need(chosen==null||r.tree.equals(chosen),"Для продолжения выберите прежнюю папку.");
        for(Piece p:r.pieces.values()){
            if(p.complete!=null){Wire.need(p.published.equals(findPath(r.tree,p.name)),"Сохранённый файл перемещён или изменён.");verifyPublished(p.published,p.size,p.complete);}
            else{
                Wire.need(findPath(r.tree,p.name)==null,"Имя файла уже занято. Выберите другую папку для новой передачи.");
                if(p.pending!=null){String name=display(p.pending);Wire.need(name.startsWith(".mouse-flash-")&&name.endsWith(".part"),"Нужно проверить незавершённое сохранение файла.");Wire.need(DocumentsContract.deleteDocument(resolver,p.pending),"Не удалось убрать незавершённый файл.");p.pending=null;}
            }
        }
        saveReceive(r);receive=r;return received(r);
    }
    private Map<String,Object> received(Receive r){List<Object> offsets=new ArrayList<>();for(Piece p:r.pieces.values())offsets.add(Wire.obj("id",p.id,"offset",p.offset));return Wire.obj("receiveId",r.id,"folderName",display(treeRoot(r.tree)),"offsets",offsets);}
    synchronized Map<String,Object> resumable(){return Wire.obj("send",inventory("send"),"receive",inventory("receive"));}
    synchronized List<Object> completed(){return inventory("complete");}
    private void rememberDownload(Receive r)throws Exception{
        Wire.need(r.finished,"Transfer has not completed");List<Object> saved=new ArrayList<>();
        for(Piece p:r.pieces.values()){
            Wire.need(p.complete!=null&&p.published!=null,"Unverified received file");
            saved.add(Wire.obj("id",p.id,"path",p.name,"size",p.size,"sha256",p.complete,"uri",p.published.toString()));
        }
        downloads.completed(Wire.id(r.manifest.get("transferId")),r.manifestHash,r.tree,saved);
    }
    static void reconcileDownloads(Context context,String profile)throws Exception{
        // Read-only recovery must not clean a live transfer's new staging folder.
        try(FlashFiles files=new FlashFiles(context,profile,false)){
            File[] folders=files.root.listFiles();if(folders==null)return;
            for(File folder:folders){String transfer=folder.getName();if(!transfer.matches("[a-f0-9]{32}")||files.downloads.contains(transfer))continue;
                try{
                    Map<String,Object> state=files.record(transfer);if(!"complete".equals(state.get("role")))continue;
                    for(Object item:Wire.array(state.get("pieces"))){Map<String,Object> piece=Wire.object(item);Wire.need(piece.get("complete")!=null&&piece.get("published")!=null,"Unverified complete journal");}
                    Receive received=files.loadReceive(transfer);
                    for(Piece piece:received.pieces.values()){
                        Wire.need(piece.complete!=null&&piece.published!=null&&piece.published.equals(files.findPath(received.tree,piece.name)),"Completed file changed");
                        files.verifyPublished(piece.published,piece.size,piece.complete);
                    }
                    files.rememberDownload(received);
                }catch(Exception ignored){/* Missing, changed or inaccessible older files are not imported as verified downloads. */}
            }
        }
    }
    private List<Object> inventory(String role){
        live();List<Object> result=new ArrayList<>();File[] entries=root.listFiles();if(entries==null)return result;
        java.util.Arrays.sort(entries,(a,b)->Long.compare(b.lastModified(),a.lastModified()));
        for(File folder:entries){if(result.size()>=40)break;if(!folder.getName().matches("[a-f0-9]{32}"))continue;try{
            Map<String,Object> state=record(folder.getName());if(!role.equals(state.get("role")))continue;Map<String,Object> m=Wire.object(state.get("manifest"));
            result.add(Wire.obj("transferId",m.get("transferId"),"manifestHash",state.get("manifestHash"),"peerDeviceId",state.get("peerDeviceId"),"totalBytes",m.get("totalBytes"),"fileCount",Wire.array(m.get("files")).size(),"folderName",role.equals("send")?null:"Выбранная папка"));
        }catch(Exception ignored){/* Corrupt records remain private and are never capabilities. */}}return result;
    }
    synchronized void forget(String transfer,String role)throws Exception{
        live();Map<String,Object> state=record(Wire.id(transfer));Wire.need(role.equals(state.get("role")),"Transfer role changed");
        if(source!=null&&source.transferId.equals(transfer))source=null;if(receive!=null&&transfer.equals(receive.manifest.get("transferId")))receive=null;
        if(!"send".equals(role))for(Object item:Wire.array(state.get("pieces"))){Map<String,Object> p=Wire.object(item);if(p.get("complete")==null&&p.get("pending")!=null)try{Uri uri=Uri.parse((String)p.get("pending"));String name=display(uri);if(name.startsWith(".mouse-flash-")&&name.endsWith(".part"))DocumentsContract.deleteDocument(resolver,uri);}catch(Exception ignored){}}
        delete(new File(root,transfer));
    }
    synchronized void pauseActive(){if(source!=null)source.bound=false;source=null;receive=null;pauseRequested=false;}
    void interruptActive(){pauseRequested=true;}
    void interruptGrant(Map<String,Object> grant){Source s=source;Receive r=receive;if(s!=null&&s.id.equals(grant.get("sourceId"))||r!=null&&r.id.equals(grant.get("receiveId")))pauseRequested=true;}
    synchronized Map<String,Object> destination(Map<String,Object> input,Uri tree)throws Exception{live();Wire.need(source==null&&receive==null,"Close the previous file selection");
        Wire.need(peer.equals(Wire.id(input.get("peerDeviceId"))),"Fresh session approval required");
        if(Boolean.TRUE.equals(input.get("resume")))return restoreDestination(input,tree);
        Wire.need(tree!=null&&"content".equals(tree.getScheme())&&DocumentsContract.isTreeUri(tree),"Choose a document folder");
        Map<String,Object> proposed=Wire.object(input.get("manifest"));Wire.keys(proposed,"v","transferId","files","directories","totalBytes");Wire.need(Wire.integer(proposed.get("v"))==1,"Bad manifest version");Wire.id(proposed.get("transferId"));
        List<Object> files=Wire.array(proposed.get("files")),dirs=Wire.array(proposed.get("directories"));
        Wire.need(files.size()+dirs.size()>0&&files.size()<=1000&&dirs.size()<=1000,"Phone supports at most 1000 files and 1000 folders per selection");
        long total=0;String previous=null;Set<String> names=new HashSet<>(),ids=new HashSet<>(),fileNames=new HashSet<>();List<Object> canonicalFiles=new ArrayList<>(),canonicalDirs=new ArrayList<>();Receive r=new Receive();r.id=FileCrypto.randomId();r.tree=tree;r.boundPeer=peer;
        for(Object item:files){Map<String,Object> f=Wire.object(item);Wire.keys(f,"id","path","size");Piece p=new Piece();p.id=Wire.id(f.get("id"));p.name=relative(Wire.string(f.get("path"),1024));p.size=Wire.integer(f.get("size"));
            Wire.need(ids.add(p.id)&&names.add(p.name.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(p.name)<0),"Duplicate or unsorted file");previous=p.name;fileNames.add(p.name.toLowerCase(Locale.ROOT));
            Wire.need(p.size<=LIMIT,"Transfer exceeds limit");total+=p.size;Wire.need(total<=LIMIT,"Transfer exceeds limit");r.pieces.put(p.id,p);canonicalFiles.add(Wire.obj("id",p.id,"path",p.name,"size",p.size));}
        previous=null;for(Object item:dirs){String d=relative(Wire.string(item,1024));Wire.need(names.add(d.toLowerCase(Locale.ROOT))&&(previous==null||previous.compareTo(d)<0),"Duplicate or unsorted folder");previous=d;canonicalDirs.add(d);r.directories.add(d);}
        for(String name:names){int slash=name.lastIndexOf('/');while(slash>=0){Wire.need(!fileNames.contains(name.substring(0,slash)),"File used as a parent");slash=name.lastIndexOf('/',slash-1);}}
        Wire.need(total==Wire.integer(proposed.get("totalBytes")),"Incorrect total size");Wire.need(root.getUsableSpace()>total+1048576,"Insufficient phone staging space");
        r.manifest=Wire.obj("v",1,"transferId",proposed.get("transferId"),"files",canonicalFiles,"directories",canonicalDirs,"totalBytes",total);r.manifestHash=FileCrypto.hex(FileCrypto.sha(Wire.bytes(Wire.json(r.manifest))));Wire.need(r.manifestHash.equals(Wire.hash(input.get("manifestHash"))),"Manifest checksum changed");
        // Check existing names before accepting payload. No existing file is opened.
        for(Piece p:r.pieces.values())Wire.need(findPath(tree,p.name)==null,"В папке уже есть файл с таким именем. Выберите другую папку.");
        for(String directory:r.directories)directory(tree,directory,false);
        if(!r.pieces.isEmpty())probePublication(tree);
        live();r.directory=newTransfer(Wire.id(proposed.get("transferId")));for(Piece p:r.pieces.values())p.file=new File(r.directory,p.id+".part");saveReceive(r);receive=r;return received(r);
    }
    synchronized Map<String,Object> call(String action,Map<String,Object> m)throws Exception{
        if(action.equals("pause")){if(source!=null&&source.id.equals(m.get("sourceId"))){source.bound=false;source=null;}if(receive!=null&&receive.id.equals(m.get("receiveId")))receive=null;pauseRequested=false;return Wire.obj("ok",true);}live();
        if(action.equals("bind-peer")){Source s=source(m);Wire.need(peer.equals(Wire.id(m.get("peerDeviceId")))&&(s.boundPeer==null||s.boundPeer.equals(peer)),"Wrong approved peer");s.boundPeer=peer;saveSource(s);s.bound=true;return Wire.obj("ok",true);}
        if(action.equals("read-block")){Source s=source(m);SendFile p=s.files.get(m.get("fileId"));Wire.need(s.bound&&p!=null,"Unknown source grant");long offset=Wire.integer(m.get("offset")),requested=Wire.integer(m.get("length"));Wire.need(requested>0&&requested<=BLOCK&&offset+requested<=p.size,"Invalid source range");int length=(int)requested;byte[] data=new byte[length];try(RandomAccessFile f=new RandomAccessFile(p.file,"r")){Wire.need(f.length()==p.size,"Source changed");f.seek(offset);f.readFully(data);}live();return Wire.obj("data",Wire.b64(data),"sha256",FileCrypto.hex(FileCrypto.sha(data)));}
        if(action.equals("source-hash")){Source s=source(m);SendFile p=s.files.get(m.get("fileId"));Wire.need(s.bound&&p!=null,"Unknown source grant");Map<String,Object> hash=hash(p.file);Wire.need(p.size==Wire.integer(hash.get("size"))&&p.hash.equals(hash.get("sha256")),"Source changed");return hash;}
        if(action.equals("write-block")){Receive r=receive(m);Piece p=piece(r,m);long offset=Wire.integer(m.get("offset"));byte[] data=Wire.un64(m.get("data"),1,BLOCK);Wire.need(p.complete==null&&p.offset==offset&&offset%BLOCK==0&&data.length==Math.min(BLOCK,p.size-offset),"Invalid write order");String digest=Wire.hash(m.get("sha256"));Wire.need(FileCrypto.hex(FileCrypto.sha(data)).equals(digest),"Block checksum mismatch");try(RandomAccessFile f=new RandomAccessFile(p.file,"rw")){Wire.need(f.length()==offset,"Staging file changed");f.seek(offset);f.write(data);f.getFD().sync();}live();long next=offset+data.length;atomic(new File(r.directory,p.id+".checkpoint"),Wire.obj("offset",next,"sha256",digest));p.offset=next;return Wire.obj("id",p.id,"offset",p.offset);}
        if(action.equals("complete-file")){Receive r=receive(m);Piece p=piece(r,m);Wire.need(p.offset==p.size,"Incomplete file");String expected=Wire.hash(m.get("sha256"));if(p.complete!=null){Wire.need(expected.equals(p.complete)&&p.published!=null,"Final checksum changed");verifyPublished(p.published,p.size,expected);return Wire.obj("id",p.id,"ok",true);}if(p.size==0)try(FileOutputStream out=new FileOutputStream(p.file)){out.getFD().sync();}
            Map<String,Object> h=hash(p.file);Wire.need(Wire.integer(h.get("size"))==p.size&&expected.equals(h.get("sha256")),"Final checksum mismatch");
            // Native copying never writes into the final filename. A process
            // death during provider I/O leaves an explicitly named .part.
            int slash=p.name.lastIndexOf('/');String temporary=(slash<0?"":p.name.substring(0,slash+1))+".mouse-flash-"+r.id+"-"+p.id+".part";
            Uri owned=createFile(r.tree,temporary);p.pending=owned;saveReceive(r);
            try{
                publicationFlags(owned);
                try(ParcelFileDescriptor descriptor=resolver.openFileDescriptor(owned,"w");FileInputStream in=new FileInputStream(p.file)){
                    Wire.need(descriptor!=null,"Destination unavailable");try(FileOutputStream out=new FileOutputStream(descriptor.getFileDescriptor())){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;){live();out.write(b,0,n);}out.getFD().sync();}
                }
                verifyPublished(owned,p.size,expected);live();owned=renameOwned(r.tree,owned,p.name);verifyPublished(owned,p.size,expected);live();
                p.published=owned;p.complete=expected;p.pending=null;saveReceive(r);return Wire.obj("id",p.id,"ok",true);
            }catch(Exception e){if(p.complete==null){try{DocumentsContract.deleteDocument(resolver,owned);}catch(Exception ignored){}p.pending=null;try{saveReceive(r);}catch(Exception ignored){}}throw e;}}
        if(action.equals("finish")){if(m.get("sourceId")!=null){Source s=source(m);Wire.need(s.bound,"Source not approved");delete(s.directory);source=null;}
            else{Receive r=receive(m);List<Object> hashes=new ArrayList<>();for(Piece p:r.pieces.values()){Wire.need(p.complete!=null,"Unverified file");hashes.add(Wire.obj("id",p.id,"size",p.size,"sha256",p.complete));}for(String d:r.directories)directory(r.tree,d,true);
                // The durable journal precedes finish-ok and survives both
                // processes. A lost final ACK can be replayed with zero bytes.
                r.finished=true;saveReceive(r);rememberDownload(r);for(Piece p:r.pieces.values()){p.file.delete();new AtomicFile(new File(r.directory,p.id+".checkpoint")).delete();}receive=null;}
            return Wire.obj("ok",true);}
        throw new IllegalArgumentException("Unknown file operation");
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
    void stopWrites(){closed=true;}
    @Override public void close(){closed=true;pauseActive();}
    private static void delete(File value){if(!java.nio.file.Files.isSymbolicLink(value.toPath())){File[] files=value.listFiles();if(files!=null)for(File f:files)delete(f);}value.delete();}
    static void cleanAbandoned(Context context){File[] candidates=context.getCacheDir().listFiles();if(candidates!=null)for(File file:candidates)if(file.getName().matches("home-flash-[a-f0-9]{32}"))delete(file);}
}
