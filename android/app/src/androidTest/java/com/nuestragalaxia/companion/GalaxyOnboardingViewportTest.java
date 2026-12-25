package com.nuestragalaxia.companion;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.graphics.Bitmap;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** NG-AUD-003: checks the real first viewport, rather than only parsing CSS/HTML. */
@RunWith(AndroidJUnit4.class)
public class GalaxyOnboardingViewportTest {
    private static final long WAIT_MS = 30_000;
    private final Context context = ApplicationProvider.getApplicationContext();
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
    private ActivityScenario<MainActivity> scenario;

    @After public void cleanUp() {
        if (scenario != null) {
            try { scenario.close(); } catch (Exception ignored) {}
            scenario = null;
        }
        new DeviceStore(context).clear();
        try { shell("settings put system accelerometer_rotation 1"); } catch (Exception ignored) {}
    }

    @Test public void unpairedPortraitLandscape_haveVisibleLabeledPairingControls() throws Exception {
        // The QA application ID suffix isolates this test from the installed stable app.
        new DeviceStore(context).clear();
        shell("settings put system accelerometer_rotation 0");
        scenario = ActivityScenario.launch(MainActivity.class);
        scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
        awaitOrientation(Configuration.ORIENTATION_PORTRAIT);
        awaitOnboarding();

        JSONObject portrait = layout();
        assertEquals("portrait", portrait.getString("orientation"));
        assertTrue("Pairing form must be visible in portrait", portrait.getBoolean("formPresent"));
        assertTrue("Pairing input label is not associated", portrait.getBoolean("labelLinked"));
        assertTrue("Pairing code must be required", portrait.getBoolean("required"));
        assertFalse("Portrait viewport must not have horizontal overflow", portrait.getBoolean("horizontalOverflow"));
        awaitPaintedScreenshot("portrait");

        // Orientation change exercises the real WebView, not an artificial CSS viewport.
        scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
        awaitOrientation(Configuration.ORIENTATION_LANDSCAPE);
        awaitOnboarding();
        JSONObject landscape = layout();
        assertEquals("landscape", landscape.getString("orientation"));
        assertTrue("Landscape pairing form disappeared", landscape.getBoolean("formPresent"));
        assertTrue("Landscape input label disconnected", landscape.getBoolean("labelLinked"));
        assertTrue("Landscape code input must be required", landscape.getBoolean("required"));
        assertFalse("Landscape has horizontal overflow", landscape.getBoolean("horizontalOverflow"));
        assertTrue("Pairing code is not in the first landscape viewport: " + landscape,
            landscape.getBoolean("codeVisibleFirstViewport"));
        assertTrue("Pairing CTA is not in the first landscape viewport: " + landscape,
            landscape.getBoolean("ctaVisibleFirstViewport"));
        assertTrue("Pairing CTA target is too small: " + landscape,
            landscape.getDouble("ctaHeight") >= 40.0);
        awaitPaintedScreenshot("landscape");

        // Verify it is a usable real input after rotation. No token is entered/sent.
        assertTrue("Pairing code could not receive focus",
            "true".equals(js("(()=>{const i=document.querySelector('#pairCode');i.focus();return document.activeElement===i})()")));
        System.out.println("NG_AUD_003_ANDROID=" + new JSONObject()
            .put("result", "VERIFIED")
            .put("portrait", portrait)
            .put("landscape", landscape));
    }

    /** Native system-font scale, not a simulated CSS or WebView textZoom test. */
    @Test public void unpairedLargeFont_nativeScrollAndPairingValidation() throws Exception {
        assertEquals("Synthetic loopback backend required", "http://127.0.0.1:18765", BuildConfig.EDGE_URL);
        assertTrue("Isolated QA app required", context.getPackageName().endsWith(".largefontqa"));
        final String previous = shell("settings get system font_scale").trim();
        try {
            new DeviceStore(context).clear();
            shell("settings put system accelerometer_rotation 0");
            shell("settings put system font_scale 1.3");
            scenario = ActivityScenario.launch(MainActivity.class);
            for (int orientation : new int[]{Configuration.ORIENTATION_PORTRAIT, Configuration.ORIENTATION_LANDSCAPE}) {
                final boolean portrait = orientation == Configuration.ORIENTATION_PORTRAIT;
                scenario.onActivity(a -> a.setRequestedOrientation(portrait
                    ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
                awaitOrientation(orientation);
                long stop = SystemClock.elapsedRealtime() + WAIT_MS;
                AtomicReference<Float> font = new AtomicReference<>(0f);
                while (SystemClock.elapsedRealtime() < stop) {
                    scenario.onActivity(a -> font.set(a.getResources().getConfiguration().fontScale));
                    if (Math.abs(font.get() - 1.3f) < .01f) break;
                    SystemClock.sleep(100);
                }
                assertTrue("Actual Android font scale: " + font.get(), Math.abs(font.get()-1.3f)<.01f);
                awaitOnboarding();
                JSONObject initial = layout();
                assertTrue("Label and required input", initial.getBoolean("labelLinked") && initial.getBoolean("required"));
                assertFalse("Unexpected horizontal overflow", initial.getBoolean("horizontalOverflow"));
                // Reset scroll/focus without submitting or entering a code. Actual scrolling below uses native gestures.
                js("(()=>{document.activeElement?.blur();window.scrollTo(0,0);return true})()");
                scenario.onActivity(a -> {
                    WebView w=a.findViewById(R.id.webView);
                    android.view.inputmethod.InputMethodManager ime=(android.view.inputmethod.InputMethodManager)
                        a.getSystemService(Context.INPUT_METHOD_SERVICE);
                    if(ime!=null)ime.hideSoftInputFromWindow(w.getWindowToken(),0);
                });
                awaitOnboarding();
                JSONObject geometry = pairingGeometry();
                int swipes = 0;
                while (!geometry.getBoolean("bothVisible") && swipes < 5) {
                    int[] f = webFrame();
                    int x=f[0]+f[2]/2, y1=f[1]+(int)(f[3]*.78), y2=f[1]+(int)(f[3]*.24);
                    shell("input touchscreen swipe "+x+" "+y1+" "+x+" "+y2+" 420");
                    SystemClock.sleep(500);
                    geometry = pairingGeometry(); swipes++;
                }
                assertTrue("Pairing input and CTA must both be reachable: "+geometry,geometry.getBoolean("bothVisible"));
                assertTrue("Target is too small",geometry.getDouble("buttonHeight")>=40d);
                awaitPaintedScreenshot(portrait?"largefont-portrait":"largefont-landscape");
                awaitPairingNativeAx(portrait?"portrait":"landscape");
                // Empty required input: exact trusted CTA click must focus it and trigger HTML validation;
                // no form submit or pair invocation can occur. No credential ever entered.
                js("(()=>{window.__qaLargePairAbort?.abort();const abort=new AbortController();window.__qaLargePairAbort=abort;"
                    +"window.__qaLargePair={clicks:[],invalid:0,submit:0};const opts={signal:abort.signal};"
                    +"document.querySelector('#pairForm button').addEventListener('click',e=>window.__qaLargePair.clicks.push(e.isTrusted),opts);"
                    +"document.querySelector('#pairCode').addEventListener('invalid',()=>window.__qaLargePair.invalid++,opts);"
                    +"document.querySelector('#pairForm').addEventListener('submit',e=>{window.__qaLargePair.submit++;e.preventDefault();e.stopImmediatePropagation()},{...opts,capture:true});return true})()");
                geometry = pairingGeometry();
                assertTrue("Target shifted before touch",geometry.getBoolean("bothVisible"));
                int[] f=webFrame();
                double scale=f[2]/geometry.getDouble("width");
                int x=f[0]+(int)Math.round(geometry.getDouble("x")*scale);
                int y=f[1]+(int)Math.round(geometry.getDouble("y")*scale);
                shell("input touchscreen tap "+x+" "+y);
                long deadline=SystemClock.elapsedRealtime()+5000;
                JSONObject after=new JSONObject();
                do {
                    after=new JSONObject(js("JSON.stringify({...window.__qaLargePair,focused:document.activeElement?.id,empty:document.querySelector('#pairCode').value===''} )"));
                    if (after.getJSONArray("clicks").length()==1 && after.getInt("invalid")==1) break;
                    SystemClock.sleep(100);
                }while(SystemClock.elapsedRealtime()<deadline);
                assertEquals("One trusted tap",1,after.getJSONArray("clicks").length());
                assertTrue(after.getJSONArray("clicks").getBoolean(0));
                assertEquals("Required validation",1,after.getInt("invalid"));
                assertEquals("No form submission",0,after.getInt("submit"));
                assertEquals("Input focus", "pairCode",after.getString("focused"));
                assertTrue("No code entered",after.getBoolean("empty"));
                js("(()=>{window.__qaLargePairAbort?.abort();return true})()");
                System.out.println("GALAXY_LARGE_FONT_PAIRING="+new JSONObject().put("orientation",portrait?"portrait":"landscape")
                    .put("fontScale",font.get()).put("swipes",swipes).put("geometry",geometry).put("validation",after));
            }
        } finally {
            if(scenario!=null){scenario.close();scenario=null;}
            if ("null".equals(previous)||previous.isEmpty()) shell("settings delete system font_scale");
            else shell("settings put system font_scale "+previous);
        }
    }

    private void awaitPairingNativeAx(String side) throws Exception {
        long stop=SystemClock.elapsedRealtime()+5000;
        boolean input=false,button=false,label=false;
        do {
            input=false;button=false;label=false;
            android.view.accessibility.AccessibilityNodeInfo root=instrumentation.getUiAutomation().getRootInActiveWindow();
            java.util.ArrayDeque<android.view.accessibility.AccessibilityNodeInfo> q=new java.util.ArrayDeque<>();
            if(root!=null)q.add(root);
            int count=0;
            while(!q.isEmpty() && count++<200){
                android.view.accessibility.AccessibilityNodeInfo n=q.removeFirst();
                android.graphics.Rect b=new android.graphics.Rect();n.getBoundsInScreen(b);
                String text=String.valueOf(n.getText()),desc=String.valueOf(n.getContentDescription());
                boolean visible=n.isVisibleToUser()&&!b.isEmpty(),isApp=context.getPackageName().equals(String.valueOf(n.getPackageName()));
                if(visible&&isApp){
                    if("android.widget.EditText".equals(String.valueOf(n.getClassName())))input=true;
                    if("Vincular este teléfono".equals(text)||"Vincular este teléfono".equals(desc))button=true;
                    if("Código de vinculación".equals(text)||"Código de vinculación".equals(desc))label=true;
                }
                for(int i=0;i<n.getChildCount()&&q.size()+count<200;i++){
                    android.view.accessibility.AccessibilityNodeInfo child=n.getChild(i);if(child!=null)q.addLast(child);
                }
            }
            if(input&&button&&label)break;
            SystemClock.sleep(150);
        }while(SystemClock.elapsedRealtime()<stop);
        System.out.println("GALAXY_LARGE_FONT_AX side="+side+" input="+input+" button="+button+" label="+label);
        assertTrue("Native AX should expose visible input, label and CTA",input&&button&&label);
    }

    private int[] webFrame() {
        AtomicReference<int[]> frame=new AtomicReference<>();
        scenario.onActivity(a->{
            WebView w=a.findViewById(R.id.webView);int[] xy=new int[2];w.getLocationOnScreen(xy);
            frame.set(new int[]{xy[0],xy[1],w.getWidth(),w.getHeight()});
        });
        return frame.get();
    }

    private JSONObject pairingGeometry() throws Exception {
        return new JSONObject(js("JSON.stringify((()=>{const b=document.querySelector('#pairForm button'),i=document.querySelector('#pairCode');"
            +"const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};"
            +"const r=b.getBoundingClientRect();return {bothVisible:visible(b)&&visible(i),width:innerWidth,x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,buttonHeight:r.height,scrollY}})())"));
    }

    private void awaitOnboarding() throws Exception {
        long stop = SystemClock.elapsedRealtime() + WAIT_MS;
        while (SystemClock.elapsedRealtime() < stop) {
            if ("true".equals(js("!!document.querySelector('.onboarding #pairForm #pairCode')"))) return;
            SystemClock.sleep(200);
        }
        throw new AssertionError("Onboarding pairing form did not load");
    }

    private void awaitOrientation(int expected) {
        long stop = SystemClock.elapsedRealtime() + WAIT_MS;
        while (SystemClock.elapsedRealtime() < stop) {
            AtomicInteger actual = new AtomicInteger(-1);
            scenario.onActivity(a -> actual.set(a.getResources().getConfiguration().orientation));
            if (actual.get() == expected) return;
            SystemClock.sleep(150);
        }
        throw new AssertionError("Android orientation change timed out: " + expected);
    }

    private JSONObject layout() throws Exception {
        String expression = "JSON.stringify((()=>{"
            + "const form=document.querySelector('#pairForm'),code=document.querySelector('#pairCode'),"
            + "cta=form?.querySelector('button[type=submit]'),label=document.querySelector('label[for=pairCode]');"
            + "const inside=(el)=>{if(!el)return false;const r=el.getBoundingClientRect();"
            + "return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1"
            + "&&r.top>=-1&&r.bottom<=innerHeight+1};"
            + "return {orientation:innerWidth>innerHeight?'landscape':'portrait',"
            + "width:innerWidth,height:innerHeight,formPresent:!!form,"
            + "labelLinked:!!label&&label.control===code,required:!!code?.required,"
            + "horizontalOverflow:document.documentElement.scrollWidth>innerWidth+3,"
            + "codeVisibleFirstViewport:inside(code),ctaVisibleFirstViewport:inside(cta),"
            + "ctaHeight:cta?.getBoundingClientRect().height||0};"
            + "})())";
        return new JSONObject(js(expression));
    }

    private String js(String expression) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> raw = new AtomicReference<>();
        scenario.onActivity(a -> {
            WebView web = a.findViewById(R.id.webView);
            web.evaluateJavascript("(function(){try{return (" + expression
                + ");}catch(e){return 'ERR:'+e.message;}})()", value -> {
                raw.set(value);
                latch.countDown();
            });
        });
        assertTrue("WebView JS timed out", latch.await(5, TimeUnit.SECONDS));
        String response = raw.get();
        if (response == null || "null".equals(response)) return "";
        Object decoded = new JSONArray("[" + response + "]").get(0);
        return decoded == JSONObject.NULL ? "" : String.valueOf(decoded);
    }

    /**
     * DOM readiness is not equivalent to Android SurfaceFlinger/WebView paint.
     * After the initial portrait launch the headless emulator may briefly render
     * only a white surface even though #pairForm exists in the DOM. Demand two
     * consecutive genuine compositor frames with visible painted content.
     * This is a bounded wait, not a bypass: Python validates the saved PNG too.
     */
    private void awaitPaintedScreenshot(String orientation) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 30_000;
        int consecutive = 0;
        double latest = 0d;
        while (SystemClock.elapsedRealtime() < deadline) {
            Bitmap frame = null;
            try {
                CountDownLatch visual = new CountDownLatch(1);
                scenario.onActivity(a -> {
                    WebView web = a.findViewById(R.id.webView);
                    if (web != null && web.isShown()) {
                        web.postVisualStateCallback(SystemClock.uptimeMillis(), new WebView.VisualStateCallback() {
                            @Override public void onComplete(long requestId) {
                                web.invalidate();
                                visual.countDown();
                            }
                        });
                        web.invalidate();
                    }
                });
                visual.await(2, TimeUnit.SECONDS);
                frame = instrumentation.getUiAutomation().takeScreenshot();
                if (frame != null) {
                    int w = frame.getWidth(), h = frame.getHeight();
                    int dark = 0, total = 0;
                    for (int y = (int)(h * .15); y < (int)(h * .85); y += Math.max(1, h / 180)) {
                        for (int x = (int)(w * .08); x < (int)(w * .92); x += Math.max(1, w / 180)) {
                            int pixel = frame.getPixel(x,y);
                            double luminance = .2126 * android.graphics.Color.red(pixel)
                                + .7152 * android.graphics.Color.green(pixel)
                                + .0722 * android.graphics.Color.blue(pixel);
                            if (luminance < 165d) dark++;
                            total++;
                        }
                    }
                    latest = (double)dark / Math.max(1,total);
                    consecutive = latest >= .01d ? consecutive + 1 : 0;
                    if (consecutive >= 2) {
                        // Independent native capture; the Python gate still
                        // rejects white/unpainted or incorrect-orientation PNGs.
                        shell("screencap -p /sdcard/Download/NG-AUD-003-onboarding-"
                            + orientation + ".png");
                        System.out.println("NG_AUD_003_NATIVE_PAINTED=" + orientation + ";fraction=" + latest);
                        return;
                    }
                } else consecutive = 0;
            } catch (RuntimeException retryableGraphicsReadback) {
                consecutive = 0;
            } finally {
                if (frame != null) frame.recycle();
            }
            SystemClock.sleep(700);
        }
        throw new AssertionError("NG-AUD-003 " + orientation
            + " native WebView never painted; last dark fraction=" + latest);
    }

    private String shell(String command) throws Exception {
        ParcelFileDescriptor fd = instrumentation.getUiAutomation().executeShellCommand(command);
        try (FileInputStream in = new FileInputStream(fd.getFileDescriptor());
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] bytes = new byte[4096];
            int n;
            while ((n = in.read(bytes)) != -1) out.write(bytes, 0, n);
            return out.toString(StandardCharsets.UTF_8);
        } finally {
            fd.close();
        }
    }
}
