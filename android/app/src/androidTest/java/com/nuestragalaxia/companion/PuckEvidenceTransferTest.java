package com.nuestragalaxia.companion;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Locale;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PuckEvidenceTransferTest {
    private static String sha(byte[] bytes) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes))
            s.append(String.format(Locale.ROOT, "%02x", b & 255));
        return s.toString();
    }
    private static String png(File f, int color) throws Exception {
        Bitmap b = Bitmap.createBitmap(768, 1280, Bitmap.Config.ARGB_8888);
        try {
            b.eraseColor(color);
            try (FileOutputStream out = new FileOutputStream(f)) {
                assertTrue(b.compress(Bitmap.CompressFormat.PNG, 100, out));
            }
        } finally { b.recycle(); }
        return sha(Files.readAllBytes(f.toPath()));
    }
    @Test public void privateEvidenceCanBeReadBeforeUninstall() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.nuestragalaxia.companion.paintqa", context.getPackageName());
        String nonce = InstrumentationRegistry.getArguments().getString("puckTransferNonce");
        assertNotNull(nonce);
        assertTrue(nonce.matches("[a-f0-9]{32}"));
        File dir = new File(context.getFilesDir(), "puck-paint-diagnostic");
        assertTrue(dir.isDirectory() || dir.mkdirs());
        JSONObject receipt = new JSONObject().put("fixture", "transfer-only-not-screen")
            .put("nonce", nonce).put("width", 768).put("height", 1280)
            .put("firstSha", png(new File(dir,"first.png"),Color.CYAN))
            .put("lastSha", png(new File(dir,"last.png"),Color.MAGENTA));
        byte[] bytes = receipt.toString().getBytes(StandardCharsets.UTF_8);
        File f = new File(dir,"receipt.json");
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(bytes); }
        assertArrayEquals(bytes, Files.readAllBytes(f.toPath()));
        android.util.Log.i("PuckTransfer", "receiptSha=" + sha(bytes) + " nonce=" + nonce);
    }
}
