package com.nuestragalaxia.companion;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Only for two debug APKs, one disposable emulator, synthetic local backend. */
@RunWith(AndroidJUnit4.class)
public class GalaxyUpgradeRetentionTest {
    private static final String PACKAGE = "com.nuestragalaxia.companion.upgradeqa";
    private static final String DRAFT = "Borrador ficticio sin enviar 20261226";
    private static final String TOKEN = "qa-token-0";
    private static final int WIDGET = 613;

    @Test public void seedOrVerifyAcrossApkReplacement() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        String stage = InstrumentationRegistry.getArguments().getString("upgradeStage","");
        boolean seed = stage.equals("seed");
        assertTrue(seed || stage.equals("verify"));
        assertEquals(PACKAGE,context.getPackageName());
        assertTrue(BuildConfig.DEBUG);
        assertEquals("http://127.0.0.1:18765",BuildConfig.EDGE_URL);
        PackageInfo pkg = context.getPackageManager().getPackageInfo(PACKAGE,0);
        assertEquals(seed ? 39L : 40L,pkg.getLongVersionCode());
        assertEquals(seed ? "4.1.2" : "5.0.0",pkg.versionName);
        DeviceStore store = new DeviceStore(context);
        WidgetPrefs widgets = new WidgetPrefs(context);
        if(seed) {
            assertFalse("Not a clean isolated baseline",store.pairedFast());
            store.save(TOKEN,"0","QA Sebas");
            store.setTracking(false);
            widgets.setEnabled(WIDGET,"distance",true);
            widgets.moveUp(WIDGET,"distance");
        }
        // No save, clear or migration injection in verify: the installed candidate
        // must decrypt the original Keystore credential and read its own old prefs.
        assertTrue(store.pairedFast());
        assertTrue("Keystore retained",TOKEN.equals(store.token()));
        assertEquals("0",store.person());
        assertEquals("QA Sebas",store.name());
        assertFalse(store.tracking());
        assertTrue(widgets.enabled(WIDGET,"distance"));
        assertTrue(widgets.order(WIDGET).indexOf("distance") < widgets.order(WIDGET).indexOf("mood"));
        try(QaHttpServer backend = new QaHttpServer()) {
            backend.start();
            try(ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
                await(scenario,"!!document.querySelector('#chatFab') && !!cloud?.capabilities?.chat");
                if(seed) {
                    js(scenario,"GalaxyTheme.applyTheme('cosmic').selected");
                } else {
                    await(scenario,"GalaxyTheme.getChoice()==='cosmic' && document.documentElement.dataset.themeChoice==='cosmic'");
                }
                js(scenario,"(document.querySelector('#chatFab').click(),true)");
                await(scenario,"view==='chat' && !!document.querySelector('#chatForm textarea')");
                if(seed) {
                    js(scenario,"(()=>{const t=document.querySelector('#chatForm textarea');t.value="+JSONObject.quote(DRAFT)+";t.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
                }
                await(scenario,"ensureChatComposer().snapshot().text==="+JSONObject.quote(DRAFT)+" && document.querySelector('#chatForm textarea').value==="+JSONObject.quote(DRAFT));
                assertEquals("true",js(scenario,"GalaxyTheme.getChoice()==='cosmic'"));
                assertEquals("true",js(scenario,"chatComposerConversationKey()==='pair:0-1'"));
                assertTrue("Keystore retained after UI launch",TOKEN.equals(store.token()));
                long deadline = SystemClock.elapsedRealtime() + 15_000;
                while (!backend.actions().contains("chat-state") && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100);
                assertTrue(backend.actions().contains("chat-state"));
                assertFalse("No chat-send permitted",backend.actions().contains("chat-send"));
                assertEquals(0L,backend.sentCount());
            }
        }
        // Activity and backend have closed without clearing target app data.
        System.out.println("GALAXY_UPGRADE_STAGE="+new JSONObject()
            .put("stage",stage).put("package",PACKAGE).put("versionCode",pkg.getLongVersionCode())
            .put("versionName",pkg.versionName).put("uid",context.getApplicationInfo().uid)
            .put("firstInstallTime",pkg.firstInstallTime).put("credential",true).put("widget",true)
            .put("theme",true).put("unsentDraft",true).put("sends",0));
    }

    private static String js(ActivityScenario<MainActivity> scenario,String expression) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> raw = new AtomicReference<>();
        scenario.onActivity(a -> ((WebView)a.findViewById(R.id.webView)).evaluateJavascript(
            "(function(){try{return ("+expression+");}catch(e){return false;}})()",v->{raw.set(v);latch.countDown();}));
        assertTrue("JS callback missing",latch.await(5,TimeUnit.SECONDS));
        return raw.get()==null?"":String.valueOf(new JSONArray("["+raw.get()+"]").get(0));
    }
    private static void await(ActivityScenario<MainActivity> scenario,String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime()+30_000;
        do { if("true".equals(js(scenario,expression)))return;SystemClock.sleep(150); }
        while(SystemClock.elapsedRealtime()<deadline);
        fail("Condition not reached: "+expression);
    }
}
