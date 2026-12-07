package com.ashokbhati.pdfmaster;

import android.Manifest;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.webkit.JavascriptInterface;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Adds three native capabilities the WebView cannot provide on its own:
 *  - "Open with" / default PDF viewer intent handling
 *  - real save to the phone's Downloads/PDF Master folder (MediaStore)
 *  - the Android system print dialog
 */
public class MainActivity extends BridgeActivity {
  private String pendingData = null;
  private String pendingName = null;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getBridge().getWebView().addJavascriptInterface(new Host(), "PdfMasterHost");
    handleIntent(getIntent());
    refreshStaleWebCache();
  }

  /**
   * Android keeps WebView data (localStorage, IndexedDB, service worker cache)
   * when an APK is installed over an older build, so the previous release's
   * cached HTML/CSS can survive an update. When the APK changes, drop only the
   * service-worker caches - the file library and the private vault live in
   * IndexedDB/localStorage - then reload once so the new UI is used right away.
   */
  private void refreshStaleWebCache() {
    try {
      long installed = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
      android.content.SharedPreferences sp = getSharedPreferences("pdfmaster_native", MODE_PRIVATE);
      if (!sp.contains("installedAt")) {
        sp.edit().putLong("installedAt", installed).apply();
        return; // first launch ever - nothing stale to clear
      }
      if (sp.getLong("installedAt", 0) == installed) return;
      sp.edit().putLong("installedAt", installed).apply();
      getBridge().getWebView().postDelayed(() -> {
        String js = "(async()=>{try{const ks=await caches.keys();"
          + "await Promise.all(ks.filter(k=>k.indexOf('pdfmaster-')===0).map(k=>caches.delete(k)));"
          + "const rs=await navigator.serviceWorker.getRegistrations();"
          + "await Promise.all(rs.map(r=>r.unregister()));}catch(e){}location.reload();})();";
        getBridge().getWebView().evaluateJavascript(js, null);
      }, 2200);
    } catch (Exception ignored) { }
  }

  @Override
  public void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    handleIntent(intent);
  }

  private void handleIntent(Intent intent) {
    if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
    Uri uri = intent.getData();
    if (uri == null) return;
    try (InputStream in = getContentResolver().openInputStream(uri);
         ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      if (in == null) return;
      byte[] buf = new byte[16384];
      int n;
      while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
      pendingData = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
      String seg = uri.getLastPathSegment();
      pendingName = (seg != null && seg.toLowerCase().endsWith(".pdf")) ? seg : "Opened PDF.pdf";
      getBridge().getWebView().post(new Runnable() {
        public void run() {
          getBridge().getWebView().evaluateJavascript(
              "window.dispatchEvent(new Event('pdfmaster-intent'))", null);
        }
      });
    } catch (Exception ignored) {
      pendingData = null;
      pendingName = null;
    }
  }

  public class Host {
    @JavascriptInterface
    public String takeName() {
      String s = pendingName;
      pendingName = null;
      return s;
    }

    @JavascriptInterface
    public String takeData() {
      String s = pendingData;
      pendingData = null;
      return s;
    }

    /* ---- phone storage access ---- */

    @JavascriptInterface
    public boolean hasAllFiles() {
      if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
      return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
          == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestAllFiles() {
      runOnUiThread(new Runnable() {
        public void run() {
          if (Build.VERSION.SDK_INT >= 30) {
            try {
              Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
              i.setData(Uri.parse("package:" + getPackageName()));
              startActivity(i);
            } catch (Exception e) {
              try {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
              } catch (Exception ignored) { /* no settings screen */ }
            }
          } else {
            requestPermissions(new String[]{
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            }, 4411);
          }
        }
      });
    }

    @JavascriptInterface
    public String listPdfs() {
      JSONArray arr = new JSONArray();
      java.util.HashSet<String> seen = new java.util.HashSet<>();
      try {
        Uri uri = MediaStore.Files.getContentUri("external");
        String[] proj = {
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DATA,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
            MediaStore.Files.FileColumns.SIZE,
            MediaStore.Files.FileColumns.DATE_MODIFIED
        };
        String sel = "(" + MediaStore.Files.FileColumns.MIME_TYPE + "=? OR "
            + MediaStore.Files.FileColumns.DISPLAY_NAME + " LIKE ?)";
        String[] args = { "application/pdf", "%.pdf" };
        try (Cursor c = getContentResolver().query(uri, proj, sel, args,
            MediaStore.Files.FileColumns.DATE_MODIFIED + " DESC")) {
          if (c != null) {
            while (c.moveToNext() && arr.length() < 500) {
              String path = c.getString(1);
              String name = c.getString(2);
              long size = c.getLong(3);
              String key = path != null ? path : ("id:" + c.getLong(0));
              if (!seen.add(key)) continue;
              JSONObject o = new JSONObject();
              o.put("n", name == null ? "document.pdf" : name);
              o.put("s", size);
              if (path != null) o.put("p", path);
              o.put("u", ContentUris.withAppendedId(uri, c.getLong(0)).toString());
              arr.put(o);
            }
          }
        }
      } catch (Exception ignored) { /* fall back to a file walk below */ }
      if (arr.length() == 0) walk(Environment.getExternalStorageDirectory(), arr, seen, 0);
      return arr.toString();
    }

    private void walk(File dir, JSONArray arr, java.util.HashSet<String> seen, int depth) {
      if (dir == null || depth > 4 || arr.length() >= 500) return;
      File[] kids = dir.listFiles();
      if (kids == null) return;
      for (File f : kids) {
        if (arr.length() >= 500) return;
        String n = f.getName();
        if (f.isDirectory()) {
          if (n.startsWith(".") || n.equals("Android") || n.equals("obb")) continue;
          walk(f, arr, seen, depth + 1);
        } else if (n.toLowerCase().endsWith(".pdf") && seen.add(f.getAbsolutePath())) {
          try {
            JSONObject o = new JSONObject();
            o.put("n", n);
            o.put("s", f.length());
            o.put("p", f.getAbsolutePath());
            arr.put(o);
          } catch (Exception ignored) { /* skip */ }
        }
      }
    }

    @JavascriptInterface
    public String readFile(String path) {
      try {
        File f = new File(path);
        if (!f.exists() || f.length() > 100L * 1024 * 1024) return null;
        byte[] b = new byte[(int) f.length()];
        try (InputStream in = new java.io.FileInputStream(f)) {
          int off = 0, n;
          while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
        }
        return Base64.encodeToString(b, Base64.NO_WRAP);
      } catch (Exception e) {
        return null;
      }
    }

    @JavascriptInterface
    public String readUri(String uriStr) {
      try (InputStream in = getContentResolver().openInputStream(Uri.parse(uriStr));
           ByteArrayOutputStream out = new ByteArrayOutputStream()) {
        if (in == null) return null;
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        if (out.size() > 100 * 1024 * 1024) return null;
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
      } catch (Exception e) {
        return null;
      }
    }

    /* ---- private vault: hide photos & videos ---- */

    private byte[] readBytes(String ref) {
      try {
        if (ref == null) return null;
        if (ref.startsWith("content://")) {
          try (InputStream in = getContentResolver().openInputStream(Uri.parse(ref));
               ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) return null;
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return out.toByteArray();
          }
        }
        File f = new File(ref);
        if (!f.exists()) return null;
        byte[] b = new byte[(int) f.length()];
        try (InputStream in = new java.io.FileInputStream(f)) {
          int off = 0, n;
          while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
        }
        return b;
      } catch (Exception e) {
        return null;
      }
    }

    private File vaultRoot() {
      return new File(Environment.getExternalStorageDirectory(), ".pdfmaster");
    }

    private File vaultDir() {
      // Keep the vault in hidden shared storage so it survives app uninstall.
      try {
        File root = vaultRoot();
        File ext = new File(root, "vault");
        boolean ok = ext.exists() || ext.mkdirs();
        if (ok) {
          File noMedia = new File(root, ".nomedia");
          if (!noMedia.exists()) noMedia.createNewFile();
          migrateVault(ext);
          return ext;
        }
      } catch (Exception ignored) { /* no storage permission yet */ }
      File internal = new File(getFilesDir(), "vault");
      if (!internal.exists()) internal.mkdirs();
      return internal;
    }

    private void migrateVault(File ext) {
      File internal = new File(getFilesDir(), "vault");
      if (!internal.isDirectory()) return;
      File[] old = internal.listFiles();
      if (old == null) return;
      for (File f : old) {
        try {
          File dest = new File(ext, f.getName());
          if (dest.exists()) {
            f.delete();
            continue;
          }
          try (InputStream in = new java.io.FileInputStream(f);
               OutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
          }
          f.delete();
        } catch (Exception ignored) { /* retry next launch */ }
      }
    }

    /* ---- PIN + AES-256 encryption for the vault ---- */

    private static final String PIN_CHECK = "pdfmaster-vault";
    private static final String KEK_ALIAS = "pdfmaster-vault-kek";
    private static final byte[] VAULT_MAGIC = { 'P', 'M', 'V', '1' };
    private static SecretKeySpec sVaultKey = null;

    private File pinFile() {
      return new File(vaultRoot(), ".pin");
    }

    private File keyFile() {
      return new File(vaultRoot(), ".key");
    }

    private byte[] readAll(File f) {
      try {
        if (!f.exists()) return null;
        byte[] b = new byte[(int) f.length()];
        try (InputStream in = new java.io.FileInputStream(f)) {
          int off = 0, n;
          while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
        }
        return b;
      } catch (Exception e) {
        return null;
      }
    }

    private String readString(File f) {
      byte[] b = readAll(f);
      if (b == null) return null;
      try {
        return new String(b, "UTF-8").trim();
      } catch (Exception e) {
        return null;
      }
    }

    private boolean writeBytes(File f, byte[] data) {
      try {
        File dir = f.getParentFile();
        if (dir != null && !dir.exists()) dir.mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
          out.write(data);
        }
        return true;
      } catch (Exception e) {
        return false;
      }
    }

    private boolean writeString(File f, String s) {
      try {
        return writeBytes(f, s.getBytes("UTF-8"));
      } catch (Exception e) {
        return false;
      }
    }

    private String pbkdfAlgo() {
      try {
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
        return "sha256";
      } catch (Exception e) {
        return "sha1";
      }
    }

    private byte[] pbkdf2(String pin, byte[] salt, String algo) throws Exception {
      boolean sha1 = "sha1".equals(algo);
      PBEKeySpec spec = new PBEKeySpec(pin.toCharArray(), salt, sha1 ? 60000 : 120000, 256);
      return SecretKeyFactory.getInstance(sha1 ? "PBKDF2WithHmacSHA1" : "PBKDF2WithHmacSHA256")
          .generateSecret(spec).getEncoded();
    }

    private String hmacB64(byte[] key, String msg) throws Exception {
      Mac m = Mac.getInstance("HmacSHA256");
      m.init(new SecretKeySpec(key, "HmacSHA256"));
      return Base64.encodeToString(m.doFinal(msg.getBytes("UTF-8")), Base64.NO_WRAP);
    }

    private SecretKey keystoreKey() throws Exception {
      KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
      ks.load(null);
      if (ks.containsAlias(KEK_ALIAS)) {
        return ((KeyStore.SecretKeyEntry) ks.getEntry(KEK_ALIAS, null)).getSecretKey();
      }
      KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
      kg.init(new KeyGenParameterSpec.Builder(KEK_ALIAS,
          KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .build());
      kg.generateKey();
      return ((KeyStore.SecretKeyEntry) ks.getEntry(KEK_ALIAS, null)).getSecretKey();
    }

    private void wrapVaultKey(byte[] key) {
      try {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, keystoreKey());
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(c.getIV());
        out.write(c.doFinal(key));
        writeBytes(keyFile(), out.toByteArray());
      } catch (Exception ignored) { /* keep PIN-only unlock */ }
    }

    private byte[] unwrapVaultKey() {
      try {
        byte[] data = readAll(keyFile());
        if (data == null || data.length < 13) return null;
        byte[] iv = java.util.Arrays.copyOfRange(data, 0, 12);
        byte[] ct = java.util.Arrays.copyOfRange(data, 12, data.length);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, keystoreKey(), new GCMParameterSpec(128, iv));
        return c.doFinal(ct);
      } catch (Exception e) {
        return null;
      }
    }

    @JavascriptInterface
    public boolean hasVaultPin() {
      return pinFile().exists();
    }

    @JavascriptInterface
    public String getPin() {
      return readString(pinFile());
    }

    @JavascriptInterface
    public boolean setupVault(String pin) {
      try {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        String algo = pbkdfAlgo();
        byte[] key = pbkdf2(pin, salt, algo);
        JSONObject o = new JSONObject();
        o.put("salt", Base64.encodeToString(salt, Base64.NO_WRAP));
        o.put("check", hmacB64(key, PIN_CHECK));
        o.put("a", algo);
        o.put("v", 3);
        writeString(pinFile(), o.toString());
        sVaultKey = new SecretKeySpec(key, "AES");
        wrapVaultKey(key);
        encryptExisting();
        return true;
      } catch (Exception e) {
        return false;
      }
    }

    @JavascriptInterface
    public boolean unlockVault(String pin) {
      try {
        JSONObject o = new JSONObject(readString(pinFile()));
        byte[] salt = Base64.decode(o.getString("salt"), Base64.NO_WRAP);
        byte[] key = pbkdf2(pin, salt, o.optString("a", "sha256"));
        if (!hmacB64(key, PIN_CHECK).equals(o.getString("check"))) return false;
        sVaultKey = new SecretKeySpec(key, "AES");
        wrapVaultKey(key);
        encryptExisting();
        return true;
      } catch (Exception e) {
        return false; /* legacy PIN file — JS upgrades it with setupVault() */
      }
    }

    @JavascriptInterface
    public boolean unlockVaultWithBiometric() {
      if (sVaultKey != null) return true;
      byte[] key = unwrapVaultKey();
      if (key == null) return false;
      sVaultKey = new SecretKeySpec(key, "AES");
      encryptExisting();
      return true;
    }

    @JavascriptInterface
    public void lockVault() {
      sVaultKey = null;
    }

    private byte[] encryptVault(byte[] plain) throws Exception {
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.ENCRYPT_MODE, sVaultKey);
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      out.write(VAULT_MAGIC);
      out.write(c.getIV());
      out.write(c.doFinal(plain));
      return out.toByteArray();
    }

    private byte[] decryptVault(byte[] data) {
      if (data == null) return null;
      if (data.length < 20 || data[0] != 'P' || data[1] != 'M' || data[2] != 'V' || data[3] != '1') {
        return data; /* legacy plaintext vault file */
      }
      if (sVaultKey == null) return null;
      try {
        byte[] iv = java.util.Arrays.copyOfRange(data, 4, 16);
        byte[] ct = java.util.Arrays.copyOfRange(data, 16, data.length);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, sVaultKey, new GCMParameterSpec(128, iv));
        return c.doFinal(ct);
      } catch (Exception e) {
        return null;
      }
    }

    private String safeName(String name) {
      String n = name == null ? "file" : name.replaceAll("[\\\\/:*?\"<>|]+", "-");
      return n.length() > 0 ? n : "file";
    }

    private String extOf(String name) {
      int i = name == null ? -1 : name.lastIndexOf('.');
      return i >= 0 ? name.substring(i + 1).toLowerCase() : "";
    }

    private boolean isImage(String e) {
      return e.matches("jpg|jpeg|png|webp|gif|bmp|heic|heif");
    }

    private boolean isVideo(String e) {
      return e.matches("mp4|mkv|mov|3gp|webm|avi|m4v");
    }

    private String mimeOf(String name) {
      String e = extOf(name);
      if (e.equals("jpg") || e.equals("jpeg")) return "image/jpeg";
      if (e.equals("png")) return "image/png";
      if (e.equals("webp")) return "image/webp";
      if (e.equals("gif")) return "image/gif";
      if (e.equals("mp4")) return "video/mp4";
      if (e.equals("mkv")) return "video/x-matroska";
      if (e.equals("pdf")) return "application/pdf";
      return "application/octet-stream";
    }

    @JavascriptInterface
    public String listMedia() {
      JSONArray arr = new JSONArray();
      addMedia(arr, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true);
      addMedia(arr, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, false);
      return arr.toString();
    }

    private void addMedia(JSONArray arr, Uri uri, boolean image) {
      String[] proj = {
          MediaStore.MediaColumns._ID,
          MediaStore.MediaColumns.DATA,
          MediaStore.MediaColumns.DISPLAY_NAME,
          MediaStore.MediaColumns.SIZE,
          MediaStore.MediaColumns.DATE_ADDED
      };
      try (Cursor c = getContentResolver().query(uri, proj, null, null,
          MediaStore.MediaColumns.DATE_ADDED + " DESC")) {
        if (c == null) return;
        while (c.moveToNext() && arr.length() < 400) {
          String path = c.getString(1);
          String name = c.getString(2);
          JSONObject o = new JSONObject();
          o.put("n", name == null ? (image ? "image" : "video") : name);
          o.put("s", c.getLong(3));
          o.put("t", image ? "image" : "video");
          if (path != null) o.put("p", path);
          o.put("u", ContentUris.withAppendedId(uri, c.getLong(0)).toString());
          arr.put(o);
        }
      } catch (Exception ignored) { /* skip this media type */ }
    }

    private void encryptExisting() {
      if (sVaultKey == null) return;
      File[] files = vaultDir().listFiles();
      if (files == null) return;
      for (File f : files) {
        try {
          byte[] b = readAll(f);
          if (b == null || b.length < 20) continue;
          if (b[0] == 'P' && b[1] == 'M' && b[2] == 'V' && b[3] == '1') continue;
          writeBytes(f, encryptVault(b));
        } catch (Exception ignored) { /* retry next unlock */ }
      }
    }

    @JavascriptInterface
    public boolean openUri(String ref, String mime) {
      try {
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(Uri.parse(ref), mime == null || mime.isEmpty() ? "*/*" : mime);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        return true;
      } catch (Exception e) {
        return false;
      }
    }

    @JavascriptInterface
    public boolean hideFile(String ref, String name) {
      if (sVaultKey == null) return false;
      byte[] bytes = readBytes(ref);
      if (bytes == null) return false;
      try {
        File out = new File(vaultDir(), safeName(name));
        writeBytes(out, encryptVault(bytes));
        // remove the original so it disappears from the gallery / file manager
        try {
          if (ref != null && ref.startsWith("content://")) {
            getContentResolver().delete(Uri.parse(ref), null, null);
          } else if (ref != null) {
            new File(ref).delete();
          }
        } catch (Exception ignored) { /* keep the vault copy */ }
        return true;
      } catch (Exception e) {
        return false;
      }
    }

    @JavascriptInterface
    public String listHidden() {
      JSONArray arr = new JSONArray();
      File[] files = vaultDir().listFiles();
      if (files == null) return arr.toString();
      java.util.Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
      for (File f : files) {
        if (arr.length() >= 500) break;
        try {
          JSONObject o = new JSONObject();
          String ext = extOf(f.getName());
          o.put("n", f.getName());
          o.put("s", f.length());
          o.put("t", isVideo(ext) ? "video" : isImage(ext) ? "image" : "file");
          arr.put(o);
        } catch (Exception ignored) { /* skip */ }
      }
      return arr.toString();
    }

    @JavascriptInterface
    public String readHidden(String name) {
      byte[] b = decryptVault(readAll(new File(vaultDir(), safeName(name))));
      return b == null ? null : Base64.encodeToString(b, Base64.NO_WRAP);
    }

    @JavascriptInterface
    public boolean unhide(String name) {
      File f = new File(vaultDir(), safeName(name));
      byte[] b = decryptVault(readAll(f));
      if (b == null) return false;
      boolean ok;
      try {
        String base = f.getName();
        String ext = extOf(base);
        boolean img = isImage(ext);
        boolean vid = isVideo(ext);
        String folder = (img ? Environment.DIRECTORY_PICTURES
            : vid ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_DOWNLOADS) + "/PDF Master";
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues cv = new ContentValues();
          cv.put(MediaStore.MediaColumns.DISPLAY_NAME, base);
          cv.put(MediaStore.MediaColumns.MIME_TYPE, mimeOf(base));
          cv.put(MediaStore.MediaColumns.RELATIVE_PATH, folder);
          Uri target = img ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
              : vid ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
              : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
          Uri uri = getContentResolver().insert(target, cv);
          if (uri == null) return false;
          try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            if (out == null) return false;
            out.write(b);
          }
          ok = true;
        } else {
          File dir = new File(Environment.getExternalStoragePublicDirectory(
              img ? Environment.DIRECTORY_PICTURES
                  : vid ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_DOWNLOADS),
              "PDF Master");
          if (!dir.exists() && !dir.mkdirs()) return false;
          try (FileOutputStream out = new FileOutputStream(new File(dir, base))) {
            out.write(b);
          }
          ok = true;
        }
      } catch (Exception e) {
        ok = false;
      }
      if (ok) f.delete();
      return ok;
    }

    @JavascriptInterface
    public boolean deleteHidden(String name) {
      return new File(vaultDir(), safeName(name)).delete();
    }

    /* ---- biometric unlock ---- */

    @JavascriptInterface
    public boolean canBiometric() {
      try {
        return BiometricManager.from(MainActivity.this)
            .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)
            == BiometricManager.BIOMETRIC_SUCCESS;
      } catch (Exception e) {
        return false;
      }
    }

    @JavascriptInterface
    public void promptBiometric() {
      runOnUiThread(new Runnable() {
        public void run() {
          try {
            Executor exec = new Executor() {
              public void execute(Runnable r) {
                runOnUiThread(r);
              }
            };
            BiometricPrompt prompt = new BiometricPrompt(MainActivity.this, exec,
                new BiometricPrompt.AuthenticationCallback() {
                  @Override
                  public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    fireBiometric(true);
                  }

                  @Override
                  public void onAuthenticationError(int code, CharSequence message) {
                    fireBiometric(false);
                  }
                });
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Unlock private space")
                .setSubtitle("Confirm it's you")
                .setNegativeButtonText("Use PIN")
                .build());
          } catch (Exception e) {
            fireBiometric(false);
          }
        }
      });
    }

    private void fireBiometric(final boolean ok) {
      final String js = "window.dispatchEvent(new CustomEvent('pdfmaster-biometric',{detail:{ok:" + ok + "}}))";
      getBridge().getWebView().post(new Runnable() {
        public void run() {
          getBridge().getWebView().evaluateJavascript(js, null);
        }
      });
    }

    @JavascriptInterface
    public boolean saveFile(String b64, String name, String mime) {
      byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
      try {
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues cv = new ContentValues();
          cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
          cv.put(MediaStore.MediaColumns.MIME_TYPE, mime == null ? "application/pdf" : mime);
          cv.put(MediaStore.MediaColumns.RELATIVE_PATH,
              Environment.DIRECTORY_DOWNLOADS + "/PDF Master");
          Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
          if (uri == null) return false;
          try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            if (out == null) return false;
            out.write(bytes);
          }
          return true;
        }
        File dir = new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "PDF Master");
        if (!dir.exists() && !dir.mkdirs()) return false;
        try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
          out.write(bytes);
        }
        return true;
      } catch (Exception e) {
        return false;
      }
    }

    @JavascriptInterface
    public void printPdf(String b64, final String name) {
      final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
      runOnUiThread(new Runnable() {
        public void run() {
          PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
          if (pm == null) return;
          PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            @Override
            public void onLayout(PrintAttributes oldAttrs, PrintAttributes newAttrs,
                                 android.os.CancellationSignal signal,
                                 LayoutResultCallback callback, Bundle extras) {
              if (signal != null && signal.isCanceled()) {
                callback.onLayoutCancelled();
                return;
              }
              PrintDocumentInfo info = new PrintDocumentInfo.Builder(name)
                  .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                  .build();
              callback.onLayoutFinished(info, true);
            }

            @Override
            public void onWrite(PageRange[] pages, android.os.ParcelFileDescriptor destination,
                                android.os.CancellationSignal signal,
                                WriteResultCallback callback) {
              try (OutputStream out = new FileOutputStream(destination.getFileDescriptor())) {
                out.write(bytes);
                callback.onWriteFinished(new PageRange[]{ PageRange.ALL_PAGES });
              } catch (Exception e) {
                callback.onWriteFailed(e.toString());
              }
            }
          };
          pm.print(name, adapter, new PrintAttributes.Builder().build());
        }
      });
    }
  }
}
