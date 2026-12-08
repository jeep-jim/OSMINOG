package black.mouse.home.flash;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.AtomicFile;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;

/** Native, profile-local download receipts. No renderer supplies a file or folder URI. */
public final class FlashDownloads {
    private static final Object LOCK = new Object();
    private static final Set<Runnable> LISTENERS = new CopyOnWriteArraySet<>();
    private final Context context;
    private final ContentResolver resolver;
    private final String profile;
    final File root;

    public static final class Entry {
        public final String transferId, fileId, name, sha256;
        public final long size, receivedAt;
        public final Uri uri;
        private Entry(String transferId, String fileId, String name, long size, String sha256, Uri uri, long receivedAt) {
            this.transferId=transferId;this.fileId=fileId;this.name=name;this.size=size;this.sha256=sha256;this.uri=uri;this.receivedAt=receivedAt;
        }
    }
    private static final class Receipt {
        String transferId, manifestHash;
        Uri tree;
        long receivedAt;
        List<Entry> files = new ArrayList<>();
    }

    public FlashDownloads(Context context, String profile) {
        Wire.need(profile!=null&&profile.matches("(?:account-[1-9][0-9]{0,15}|guest-[a-zA-Z0-9-]{1,80})"),"Invalid Flash profile");
        this.context=context.getApplicationContext();this.resolver=context.getContentResolver();this.profile=profile;
        root=new File(new File(context.getNoBackupFilesDir(),"mouse-flash-downloads-v1"),FileCrypto.hex(FileCrypto.sha(Wire.bytes(profile))));
    }
    public static void addChangeListener(Runnable listener) { LISTENERS.add(listener); }
    public static void removeChangeListener(Runnable listener) { LISTENERS.remove(listener); }

    /** Called only by FlashFiles after verified publication and its durable complete journal. */
    void completed(String transfer, String manifestHash, Uri tree, List<Object> files) throws Exception {
        boolean changed=false;
        synchronized(LOCK) {
            Wire.id(transfer);Wire.hash(manifestHash);
            Map<String,Object> value=Wire.obj("v",1,"source","Flash","transferId",transfer,"manifestHash",manifestHash,
                "tree",tree.toString(),"receivedAt",System.currentTimeMillis(),"files",files);
            parse(value,transfer);
            File file=new File(root,transfer+".json");
            if(file.exists()||new File(file+".bak").exists()) {
                Map<String,Object> old=read(file);parse(old,transfer);
                value.put("receivedAt",old.get("receivedAt"));
                Wire.need(Wire.json(old).equals(Wire.json(value)),"Сохранённая запись Флэш изменилась.");
                return;
            }
            Wire.need(root.isDirectory()||root.mkdirs(),"Не удалось сохранить историю загрузок Флэш.");
            byte[] encoded=Wire.bytes(Wire.json(value));Wire.need(encoded.length<=4*1024*1024,"Download receipt is too large");
            AtomicFile target=new AtomicFile(file);FileOutputStream out=null;
            try { out=target.startWrite();out.write(encoded);out.getFD().sync();target.finishWrite(out);changed=true; }
            catch(Exception error) { if(out!=null)target.failWrite(out);throw error; }
        }
        if(changed) for(Runnable listener:LISTENERS) try { listener.run(); } catch(RuntimeException ignored) { /* History is already durable. */ }
    }

    boolean contains(String transfer) {
        synchronized(LOCK) { try { receipt(transfer);return true; } catch(Exception ignored) { return false; } }
    }

    /** Imports older completed transfers once, checking their actual published bytes first. */
    public List<Entry> refresh() throws Exception {
        FlashFiles.reconcileDownloads(context,profile);
        return list();
    }
    public List<Entry> list() {
        List<Entry> result=new ArrayList<>();
        synchronized(LOCK) {
            File[] records=root.listFiles();if(records==null)return result;
            Set<String> transfers=new HashSet<>();
            for(File file:records) {
                String name=file.getName().replaceFirst("\\.bak$","");
                if(!name.matches("[a-f0-9]{32}\\.json")||!transfers.add(name))continue;
                try { result.addAll(receipt(name.substring(0,32)).files); }
                catch(Exception ignored) { /* Invalid private metadata is never an open-file capability. */ }
            }
        }
        result.sort((a,b)-> { int order=Long.compare(b.receivedAt,a.receivedAt);return order!=0?order:a.name.compareTo(b.name); });
        return Collections.unmodifiableList(result);
    }

    public Intent fileIntent(String transfer, String fileId) throws Exception {
        Receipt receipt; synchronized(LOCK) { receipt=receipt(transfer); }
        Entry file=entry(receipt,Wire.id(fileId));
        Uri current=resolve(receipt.tree,file.name,false);
        Wire.need(file.uri.equals(current),"Полученный файл перемещён или недоступен. Открой папку в приложении «Файлы».");
        String mime=resolver.getType(current);
        if(mime==null||mime.equals("application/octet-stream")) {
            int dot=file.name.lastIndexOf('.');String extension=dot<0?"":file.name.substring(dot+1).toLowerCase(Locale.ROOT);
            String known=MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);if(known!=null)mime=known;
        }
        return view(current,mime==null?"application/octet-stream":mime);
    }
    public Intent folderIntent(String transfer, String fileId) throws Exception {
        Receipt receipt; synchronized(LOCK) { receipt=receipt(transfer); }
        String path="";
        if(fileId!=null) { String name=entry(receipt,Wire.id(fileId)).name;int slash=name.lastIndexOf('/');if(slash>=0)path=name.substring(0,slash); }
        return view(resolve(receipt.tree,path,true),DocumentsContract.Document.MIME_TYPE_DIR);
    }
    /** System document navigator fallback; it neither replaces nor grants a new transfer destination. */
    public static Intent folderNavigator(Intent verifiedFolder) {
        Wire.need(Intent.ACTION_VIEW.equals(verifiedFolder.getAction())&&DocumentsContract.Document.MIME_TYPE_DIR.equals(verifiedFolder.getType())&&verifiedFolder.getData()!=null,"Invalid folder action");
        return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(DocumentsContract.EXTRA_INITIAL_URI,verifiedFolder.getData());
    }
    public static void openFolder(Activity activity,Intent verifiedFolder) {
        try { activity.startActivity(verifiedFolder); }
        catch(ActivityNotFoundException unavailable) { activity.startActivity(folderNavigator(verifiedFolder)); }
    }
    private static Intent view(Uri uri, String mime) {
        Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("",uri));return intent;
    }
    private static Entry entry(Receipt receipt,String id) {
        for(Entry file:receipt.files)if(file.fileId.equals(id))return file;
        throw new IllegalArgumentException("Полученный файл не найден в истории Флэш.");
    }
    private Receipt receipt(String transfer) throws Exception {
        Wire.id(transfer);return parse(read(new File(root,transfer+".json")),transfer);
    }
    private static Map<String,Object> read(File file) throws Exception {
        try(InputStream in=new AtomicFile(file).openRead();java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()) {
            byte[] buffer=new byte[8192];for(int count;(count=in.read(buffer))!=-1;) { Wire.need(out.size()+count<=4*1024*1024,"Download receipt is too large");out.write(buffer,0,count); }
            return Wire.parse(Wire.utf8(out.toByteArray()),4*1024*1024);
        }
    }
    private static Receipt parse(Map<String,Object> value,String transfer) {
        Wire.keys(value,"v","source","transferId","manifestHash","tree","receivedAt","files");
        Wire.need(Wire.integer(value.get("v"))==1&&"Flash".equals(value.get("source"))&&transfer.equals(Wire.id(value.get("transferId"))),"Invalid download receipt");
        Receipt receipt=new Receipt();receipt.transferId=transfer;receipt.manifestHash=Wire.hash(value.get("manifestHash"));receipt.tree=Uri.parse(Wire.string(value.get("tree"),8192));
        Wire.need("content".equals(receipt.tree.getScheme())&&DocumentsContract.isTreeUri(receipt.tree),"Invalid received folder");
        receipt.receivedAt=Wire.integer(value.get("receivedAt"));Wire.need(receipt.receivedAt>0,"Invalid received time");
        List<Object> files=Wire.array(value.get("files"));Wire.need(files.size()<=1000,"Invalid received file count");Set<String> ids=new HashSet<>(),names=new HashSet<>();long total=0;
        for(Object item:files) {
            Map<String,Object> file=Wire.object(item);Wire.keys(file,"id","path","size","sha256","uri");
            String id=Wire.id(file.get("id")),name=FlashFiles.relative(Wire.string(file.get("path"),1024));long size=Wire.integer(file.get("size"));
            Uri uri=Uri.parse(Wire.string(file.get("uri"),8192));
            Wire.need(ids.add(id)&&names.add(name.toLowerCase(Locale.ROOT))&&size<=FlashFiles.LIMIT,"Invalid received file");total+=size;Wire.need(total<=FlashFiles.LIMIT,"Invalid received total");
            Wire.need("content".equals(uri.getScheme())&&DocumentsContract.isTreeUri(uri)&&receipt.tree.getAuthority().equals(uri.getAuthority())&&
                DocumentsContract.getTreeDocumentId(receipt.tree).equals(DocumentsContract.getTreeDocumentId(uri)),"Received file is outside the approved folder");
            DocumentsContract.getDocumentId(uri);
            receipt.files.add(new Entry(transfer,id,name,size,Wire.hash(file.get("sha256")),uri,receipt.receivedAt));
        }
        return receipt;
    }
    private Uri resolve(Uri tree,String path,boolean directory) throws Exception {
        // A real provider query checks the current SAF grant. A stored URI does
        // not confer access after the user revokes it, changes profile or deletes a file.
        Uri current=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
        try(Cursor cursor=resolver.query(current,new String[]{DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)) {
            Wire.need(cursor!=null&&cursor.moveToFirst()&&DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(0)),"Папка получения недоступна. Открой её через приложение «Файлы».");
        }
        if(path.isEmpty())return current;
        String[] parts=FlashFiles.relative(path).split("/");
        for(int index=0;index<parts.length;index++) {
            Uri found=null;boolean requireDir=index<parts.length-1||directory;
            Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(current));
            try(Cursor cursor=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)) {
                Wire.need(cursor!=null,"Папка получения недоступна.");
                while(cursor.moveToNext())if(parts[index].equalsIgnoreCase(cursor.getString(1))) {
                    Wire.need(found==null&&parts[index].equals(cursor.getString(1))&&requireDir==DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2)),"Полученный файл или папка изменены.");
                    found=DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));
                }
            }
            Wire.need(found!=null,"Полученный файл или папка больше не доступны.");current=found;
        }
        return current;
    }
}
