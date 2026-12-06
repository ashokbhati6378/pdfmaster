package com.ashokbhati.pdfmaster;

import android.content.ContentValues;
import android.content.Intent;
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
import android.util.Base64;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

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
