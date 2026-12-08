package com.mangathai.reader;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.ScrollView;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity implements Engine.Callback {

    private static final String[] LANG_CODES = {"ja", "ko", "zh", "en"};
    private static final String[] LANG_NAMES = {"ญี่ปุ่น", "เกาหลี", "จีน", "อังกฤษ"};
    private static final int BLUE = 0xFFB3233B;        // ธีมโกธิค: แดงเลือด (ปุ่มที่เปิดอยู่)
    private static final int PILL_OFF = 0xFF3A2430;     // ปุ่มที่ปิด
    private static final int BAR_BG = 0xFF160D12;       // พื้นแถบบน
    private static final int FIELD_BG = 0xFF241018;     // ช่องพิมพ์ URL
    private static final int EDGE = 0xFF7A2233;         // เส้นขอบแดงเข้ม

    private WebView web;
    private EditText urlBar;
    private TextView status;
    private ProgressBar progress;
    private Button btnStar, btnAuto, btnTap, btnHide, btnRead, btnAiMain;
    private View row1View, row2View;
    private boolean thaiReading;
    private boolean readerOpen, barsHidden;
    private String watchUrl;
    private String libFilter = "";
    /** เว็บโหลดค้างนานเกิน 20 วินาที: บอกผู้ใช้ว่าน่าจะเกิดจากอะไร แทนที่จะค้างเงียบ */
    private final Runnable loadWatch = () -> {
        if (isFinishing() || web.getProgress() >= 60) return;
        String u = web.getUrl() != null && web.getUrl().startsWith("http") ? web.getUrl() : watchUrl;
        new AlertDialog.Builder(this)
                .setTitle("เว็บนี้โหลดนานผิดปกติ")
                .setMessage("สาเหตุที่พบบ่อย:\n\n1. ค่ายอินเทอร์เน็ตบล็อกเว็บนี้ (เปิดใน Chrome ได้ แต่ในแอปไม่ได้) "
                        + "แก้โดยตั้ง DNS ส่วนตัวของมือถือ: การตั้งค่า → ค้นหา \"DNS\" → DNS ส่วนตัว → dns.google "
                        + "แล้วปิดแอปนี้ก่อนเปิดใหม่\n\n2. เน็ตช้า หรือเว็บล่มชั่วคราว ลองรอต่ออีกนิด")
                .setPositiveButton("รอต่อ", null)
                .setNeutralButton("เปิดใน Chrome", (d, w) -> { if (u != null) openExternal(u); })
                .setNegativeButton("โหลดใหม่", (d, w) -> { if (u != null) load(u); })
                .show();
    };

    private void showLoadProblem(String url, String why) {
        String h = "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{font-family:sans-serif;padding:22px;color:#333;background:#f8f9fa;line-height:1.6}"
                + "a.b{display:inline-block;background:#3b5bdb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:20px;margin:6px 6px 0 0}"
                + "small{color:#888;word-break:break-all}</style></head><body>"
                + "<h3>เปิดหน้านี้ไม่ได้</h3><small>" + esc(url) + "<br>" + esc(why) + "</small>"
                + "<p>ถ้าเว็บนี้เปิดใน Chrome ได้ แต่ในแอปไม่ได้ มักเป็นเพราะค่ายอินเทอร์เน็ตบล็อกเว็บนี้ "
                + "แก้ได้โดยตั้ง <b>DNS ส่วนตัว</b> ของมือถือเป็น <b>dns.google</b> "
                + "(การตั้งค่า → ค้นหาคำว่า DNS) แล้วปิดแอปนี้ก่อนเปิดใหม่</p>"
                + "<a class='b' href=\"mtt://retry?u=" + esc(Uri.encode(url)) + "\">ลองใหม่</a>"
                + "<a class='b' href=\"mtt://chrome?u=" + esc(Uri.encode(url)) + "\">เปิดใน Chrome</a>"
                + "</body></html>";
        web.loadDataWithBaseURL(null, h, "text/html", "UTF-8", null);
    }
    private SharedPreferences prefs;
    private Engine engine;
    private String injectJs = "";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable hideStatus = () -> status.setVisibility(View.GONE);

    private volatile String lang;
    private volatile String genre;
    private boolean auto, tap, visible = true;

    // ===================================================================
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("mtt", MODE_PRIVATE);
        migratePrefs();
        lang = prefs.getString("lang", "ja");
        auto = prefs.getBoolean("auto", true);
        genre = prefs.getString("genre", "auto");
        injectJs = readAsset("inject.js");
        engine = new Engine(this);
        java.io.File cacheDir = new java.io.File(getFilesDir(), "translated");
        cacheDir.mkdirs();
        engine.diskDir = cacheDir;
        new Thread(engine::trimDisk).start();
        Library.migrateBookmarks(prefs);

        buildUi();
        setupWeb();

        if (saved != null) {
            web.restoreState(saved);
        } else if (!handleIntent(getIntent())) {
            String last = prefs.getString("last", null);
            if (last != null) load(last); else showHome();
        }
        ui.postDelayed(() -> checkUpdate(false), 3000);
        if (!aiReady() && !prefs.getBoolean("keyAsked", false)) ui.postDelayed(this::askKeyFirstTime, 800);
        ui.postDelayed(() -> syncNow(false), 4000);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    private boolean handleIntent(Intent in) {
        if (in == null || !Intent.ACTION_SEND.equals(in.getAction())) return false;
        String text = in.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return false;
        Matcher m = Pattern.compile("https?://\\S+").matcher(text);
        if (!m.find()) return false;
        load(m.group());
        return true;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
        CookieManager.getInstance().flush();
        stopSpeak();
        syncNow(false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        engine.shutdown();
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    // ===================================================================
    // อ่านออกเสียงภาษาไทย ด้วยเสียงที่มากับเครื่อง (Android TTS) ฟรี ไม่ต้องใช้เน็ต
    private TextToSpeech tts;
    private boolean ttsReady;
    private String[] speakLines = new String[0];
    private char[] speakGenders = new char[0];
    private android.media.MediaPlayer speakMp;
    private volatile boolean speakCancel;
    private volatile java.util.concurrent.CountDownLatch speakLatch;

    private void startSpeak(String json) {
        try {
            JSONArray a = new JSONArray(json);
            String[] lines = new String[a.length()];
            char[] gs = new char[a.length()];
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o != null) { lines[i] = o.optString("t", ""); gs[i] = firstChar(o.optString("g", "f"), 'f'); }
                else { lines[i] = a.optString(i, ""); gs[i] = 'f'; }     // รองรับรูปแบบเก่า (ข้อความล้วน)
            }
            speakLines = lines;
            speakGenders = gs;
        } catch (Exception e) {
            return;
        }
        if (speakLines.length == 0) { showStatus("ไม่มีคำแปลให้อ่าน"); return; }
        String source = prefs.getString("ttsSource", "device");
        if (!"device".equals(source)) { startCloudSpeak(source); return; }
        speakDevice(0);
    }

    /** อ่านด้วยเสียงในเครื่องตั้งแต่บรรทัดที่ from (ใช้ทั้งโหมดปกติ และเป็นตัวสำรองเมื่อเสียงคลาวด์ใช้ไม่ได้) */
    private int speakFrom = 0;

    private void speakDevice(int from) {
        speakFrom = Math.max(0, from);
        if (tts == null) {
            showStatus("กำลังเตรียมเสียงอ่าน…");
            tts = new TextToSpeech(this, status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (!ttsReady) { ui.post(() -> showStatus("เครื่องนี้ยังไม่มีเสียงอ่าน")); return; }
                int r = tts.setLanguage(new java.util.Locale("th", "TH"));
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                    ui.post(() -> showStatus("ยังไม่มีเสียงภาษาไทย ติดตั้งได้ที่ ตั้งค่า → ภาษาและการป้อนข้อมูล → เสียงพูด (TTS)"));
                    return;
                }
                tts.setOnUtteranceProgressListener(speakListener);
                ui.post(this::speakAll);
            });
        } else if (ttsReady) {
            speakAll();
        }
    }

    private final UtteranceProgressListener speakListener = new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {
            ui.post(() -> js("window.__mtt&&__mtt.hi(" + id + ")"));
        }

        @Override
        public void onDone(String id) {
            try {
                if (Integer.parseInt(id) >= speakLines.length - 1) ui.post(() -> js("window.__mtt&&__mtt.speakEnded()"));
            } catch (Exception ignored) { }
        }

        @Override
        public void onError(String id) { }
    };

    private void speakAll() {
        if (!ttsReady) return;
        float rate = prefs.getInt("ttsRate", 10) / 10f;     // 1.0 = ปกติ
        tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
        tts.stop();
        boolean first = true;
        for (int i = speakFrom; i < speakLines.length; i++) {
            String t = speakLines[i];
            if (t == null || t.trim().isEmpty()) continue;
            tts.speak(t, first ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, String.valueOf(i));
            first = false;
        }
    }

    private static char firstChar(String s, char def) {
        return s == null || s.isEmpty() ? def : s.charAt(0);
    }

    /**
     * รายการเสียงคลาวด์ที่จะลองตามลำดับ: ตัวหลัก (แหล่งเสียง + คีย์เสียง) แล้วตามด้วยรายการสำรอง "ค่าย:คีย์" บรรทัดละอัน
     * ค่ายที่ใช้ได้: gemini, openai, gcloud (ค่ายเดียวกันใส่หลายคีย์ได้)
     */
    private java.util.List<String[]> ttsChain(String source) {
        java.util.List<String[]> out = new java.util.ArrayList<>();
        String key = prefs.getString("ttsKey", "").trim();
        if (key.isEmpty() && "openai".equals(source)) key = prefs.getString("key:openai", "").trim();
        if (key.isEmpty() && "gemini".equals(source)) key = prefs.getString("key:gemini", "").trim();
        if (CloudTts.isCloud(source) && !key.isEmpty()) out.add(new String[]{source, key});
        for (String line : prefs.getString("ttsExtra", "").split("\\r?\\n")) {
            String l = line.trim();
            int colon = l.indexOf(':');
            if (colon <= 0) continue;
            String src = l.substring(0, colon).trim().toLowerCase(java.util.Locale.US);
            String k = l.substring(colon + 1).trim();
            if (CloudTts.isCloud(src) && !k.isEmpty()) out.add(new String[]{src, k});
        }
        return out;
    }

    // เสียงคลาวด์: โหลดเสียงทีละบรรทัดแล้วเล่นต่อกัน รอให้เล่นจบก่อนค่อยโหลดบรรทัดถัดไป
    // ถ้าคีย์/โควต้าของตัวแรกใช้ไม่ได้ จะสลับไปตัวถัดไปในรายการ และถ้าหมดทุกตัวจะอ่านที่เหลือด้วยเสียงในเครื่อง
    private void startCloudSpeak(String source) {
        final java.util.List<String[]> chain = ttsChain(source);
        if (chain.isEmpty()) {
            showStatus("ใส่คีย์เสียงคลาวด์ก่อน (AI ⚙ → แหล่งเสียงอ่าน)");
            js("window.__mtt&&__mtt.speakEnded()");
            return;
        }
        speakCancel = false;
        showStatus("กำลังโหลดเสียงคลาวด์…");
        new Thread(() -> {
            final boolean[] dead = new boolean[chain.size()];
            int cur = 0;
            for (int i = 0; i < speakLines.length && !speakCancel; i++) {
                String t = speakLines[i];
                if (t == null || t.trim().isEmpty()) continue;
                byte[] mp3 = null;
                String lastMsg = "";
                boolean got = false;
                for (int tries = 0; tries < chain.size() && !got && !speakCancel; tries++) {
                    int j = (cur + tries) % chain.size();
                    if (dead[j]) continue;
                    try {
                        mp3 = CloudTts.synth(chain.get(j)[0], chain.get(j)[1], t, i < speakGenders.length ? speakGenders[i] : 'f', engine.userAgent);
                        got = true;
                        cur = j;
                    } catch (IOException e) {
                        lastMsg = e.getMessage() == null ? "" : e.getMessage();
                        if (CloudTts.isFatalKeyError(lastMsg)) dead[j] = true;   // คีย์ผิด/โควต้าเต็ม ข้ามตัวนี้ไปเลย
                    }
                }
                if (speakCancel) break;
                if (!got) {
                    // ทุกตัวใช้ไม่ได้: อ่านบรรทัดที่เหลือด้วยเสียงในเครื่องแทน
                    final int from = i;
                    final String msg = lastMsg;
                    ui.post(() -> {
                        showStatus("เสียงคลาวด์ใช้ไม่ได้" + (msg.isEmpty() ? "" : " (" + msg + ")") + " ใช้เสียงในเครื่องแทน");
                        speakDevice(from);
                    });
                    return;
                }
                if (mp3 == null || mp3.length == 0) continue;
                File f = new File(getCacheDir(), "tts" + (i & 1) + ".mp3");
                try (FileOutputStream os = new FileOutputStream(f)) { os.write(mp3); } catch (IOException e) { continue; }
                java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                speakLatch = latch;
                final int idx = i;
                ui.post(() -> {
                    if (speakCancel) { latch.countDown(); return; }
                    js("window.__mtt&&__mtt.hi(" + idx + ")");
                    playClip(f.getAbsolutePath(), latch);
                });
                try { latch.await(); } catch (InterruptedException e) { break; }
            }
            ui.post(() -> js("window.__mtt&&__mtt.speakEnded()"));
        }).start();
    }

    private void playClip(String path, java.util.concurrent.CountDownLatch latch) {
        try {
            if (speakMp != null) { speakMp.release(); speakMp = null; }
            android.media.MediaPlayer mp = new android.media.MediaPlayer();
            speakMp = mp;
            mp.setDataSource(path);
            mp.setOnCompletionListener(m -> latch.countDown());
            mp.setOnErrorListener((m, a, b) -> { latch.countDown(); return true; });
            mp.prepare();
            float rate = prefs.getInt("ttsRate", 10) / 10f;
            if (rate != 1.0f) {
                try { mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(Math.max(0.5f, Math.min(2.0f, rate)))); } catch (Exception ignored) { }
            }
            mp.start();
        } catch (Exception e) {
            latch.countDown();
        }
    }

    private void stopSpeak() {
        speakCancel = true;
        if (tts != null) tts.stop();
        if (speakMp != null) { try { speakMp.stop(); } catch (Exception ignored) { } speakMp.release(); speakMp = null; }
        if (speakLatch != null) speakLatch.countDown();
    }

    /** โหมดอ่าน: ปุ่มลดเสียง = หน้าถัดไป ปุ่มเพิ่มเสียง = ย้อนกลับ */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (readerOpen && (k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_UP)) {
            if (e.getAction() == KeyEvent.ACTION_DOWN)
                js("window.__mtt&&__mtt.page(" + (k == KeyEvent.KEYCODE_VOLUME_DOWN ? 1 : -1) + ")");
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    public void onBackPressed() {
        if (readerOpen) js("window.__mtt&&__mtt.closeReader()");
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** ย้ายค่าจากเวอร์ชันแรก (มีแค่ Gemini) มาเป็นแบบหลายค่าย */
    private void migratePrefs() {
        // เวอร์ชันก่อนมีแนว "xxx_strict" → แยกเป็น แนว + ปุ่มบังคับสำนวน
        String g = prefs.getString("genre", "auto");
        if (g.endsWith("_strict")) {
            String base = g.substring(0, g.length() - "_strict".length());
            SharedPreferences.Editor e = prefs.edit().putString("genre", base).putBoolean("strict", true);
            if (prefs.contains("strictBanned")) e.putString("banned:" + base, prefs.getString("strictBanned", ""));
            if (prefs.contains("strictReplace")) e.putString("replace:" + base, prefs.getString("strictReplace", ""));
            e.remove("strictBanned").remove("strictReplace").apply();
        }
        if (prefs.contains("aiKey") && !prefs.contains("key:gemini")) {
            prefs.edit()
                    .putString("key:gemini", prefs.getString("aiKey", ""))
                    .putString("model:gemini", prefs.getString("aiModel2", "gemini-flash-latest"))
                    .remove("aiKey").remove("aiModel2")
                    .apply();
        }
    }

    // ===================================================================
    // หน้าตาแอป
    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private GradientDrawable pill(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(18));
        g.setStroke(dp(1), EDGE);
        return g;
    }

    private Button smallButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(13);
        b.setTextColor(Color.WHITE);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setPadding(dp(12), dp(6), dp(12), dp(6));
        b.setBackground(pill(BLUE));
        b.setStateListAnimator(null);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(34));
        lp.setMargins(dp(3), 0, dp(3), 0);
        b.setLayoutParams(lp);
        return b;
    }

    private void setOn(Button b, boolean on) {
        b.setBackground(pill(on ? BLUE : PILL_OFF));
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(BAR_BG);

        // ---- แถวที่ 1: ปุ่มหน้าแรก + ช่องที่อยู่ + ปุ่มบันทึก ----
        LinearLayout row1 = new LinearLayout(this);
        row1.setOrientation(LinearLayout.HORIZONTAL);
        row1.setGravity(Gravity.CENTER_VERTICAL);
        row1.setPadding(dp(6), dp(6), dp(6), dp(4));

        Button home = smallButton("⌂");
        home.setTextSize(18);
        home.setOnClickListener(v -> showHome());
        row1.addView(home);

        urlBar = new EditText(this);
        urlBar.setSingleLine(true);
        urlBar.setTextSize(14);
        urlBar.setHint("พิมพ์ชื่อเว็บ หรือคำค้นหา");
        urlBar.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        urlBar.setImeOptions(EditorInfo.IME_ACTION_GO);
        urlBar.setSelectAllOnFocus(true);
        GradientDrawable field = new GradientDrawable();
        field.setColor(FIELD_BG);
        field.setCornerRadius(dp(18));
        field.setStroke(dp(1), EDGE);
        urlBar.setBackground(field);
        urlBar.setTextColor(0xFFF3E9EC);
        urlBar.setHintTextColor(0xFF9A7C86);
        urlBar.setPadding(dp(12), dp(6), dp(12), dp(6));
        LinearLayout.LayoutParams ulp = new LinearLayout.LayoutParams(0, dp(36), 1f);
        ulp.setMargins(dp(3), 0, dp(3), 0);
        urlBar.setLayoutParams(ulp);
        urlBar.setOnEditorActionListener((v, actionId, ev) -> {
            boolean enter = ev != null && ev.getKeyCode() == KeyEvent.KEYCODE_ENTER && ev.getAction() == KeyEvent.ACTION_DOWN;
            if (actionId == EditorInfo.IME_ACTION_GO || enter) {
                go(urlBar.getText().toString());
                return true;
            }
            return false;
        });
        row1.addView(urlBar);

        btnStar = smallButton("☆");
        btnStar.setTextSize(18);
        btnStar.setOnClickListener(v -> toggleBookmark());
        row1.addView(btnStar);
        root.addView(row1);
        row1View = row1;

        // ---- แถวที่ 2: ตั้งค่าการแปล ----
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout row2 = new LinearLayout(this);
        row2.setOrientation(LinearLayout.HORIZONTAL);
        row2.setGravity(Gravity.CENTER_VERTICAL);
        row2.setPadding(dp(6), 0, dp(6), dp(6));

        TextView lbl = new TextView(this);
        lbl.setText("ภาษา:");
        lbl.setTextSize(13);
        lbl.setPadding(dp(4), 0, 0, 0);
        row2.addView(lbl);

        Spinner spin = new Spinner(this);
        ArrayAdapter<String> ad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, LANG_NAMES);
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spin.setAdapter(ad);
        for (int i = 0; i < LANG_CODES.length; i++) if (LANG_CODES[i].equals(lang)) spin.setSelection(i);
        spin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                String nl = LANG_CODES[pos];
                if (nl.equals(lang)) return;
                lang = nl;
                prefs.edit().putString("lang", lang).apply();
                pushConfig();
                showStatus("เปลี่ยนเป็นภาษา" + LANG_NAMES[pos] + " (ครั้งแรกอาจช้าหน่อย)");
            }

            @Override
            public void onNothingSelected(AdapterView<?> p) { }
        });
        row2.addView(spin);

        TextView lbl2 = new TextView(this);
        lbl2.setText("แนว:");
        lbl2.setTextSize(13);
        lbl2.setPadding(dp(6), 0, 0, 0);
        row2.addView(lbl2);

        Spinner gspin = new Spinner(this);
        ArrayAdapter<String> gad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, Ai.GENRE_NAMES);
        gad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        gspin.setAdapter(gad);
        for (int i = 0; i < Ai.GENRE_CODES.length; i++) if (Ai.GENRE_CODES[i].equals(genre)) gspin.setSelection(i);
        gspin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                String ng = Ai.GENRE_CODES[pos];
                if (ng.equals(genre)) return;
                genre = ng;
                prefs.edit().putString("genre", genre).apply();
                retranslate();
                if (!aiReady()) showStatus("แนวเรื่องใช้ได้เมื่อเปิด AI (ปุ่ม AI)");
            }

            @Override
            public void onNothingSelected(AdapterView<?> p) { }
        });
        row2.addView(gspin);

        Button btnStrict = smallButton("🔒 บังคับสำนวน");
        setOn(btnStrict, strict());
        btnStrict.setOnClickListener(v -> {
            boolean st = !strict();
            prefs.edit().putBoolean("strict", st).apply();
            setOn(btnStrict, st);
            retranslate();
            Ai.Genre gg = Ai.genre(genre);
            showStatus(st ? "บังคับสำนวนแนว " + gg.name + (gg.banned.isEmpty() && !genre.equals("custom")
                    ? " (แนวนี้ไม่มีคำต้องห้ามตั้งต้น ตั้งเพิ่มได้ใน AI ⚙)" : "")
                    : "ปิดบังคับสำนวน");
        });
        row2.addView(btnStrict);

        Button btnAi = smallButton("AI ⚙");
        btnAiMain = btnAi;
        setOn(btnAi, aiReady());
        btnAi.setOnClickListener(v -> openAiSettings(btnAi));
        row2.addView(btnAi);

        btnRead = smallButton("📖 โหมดอ่าน");
        btnRead.setOnClickListener(v -> {
            if (readerOpen) js("window.__mtt&&__mtt.closeReader()");
            else chooseReader();
        });
        row2.addView(btnRead);

        Button all = smallButton("⚡ แปลทั้งตอน");
        all.setOnClickListener(v -> js("window.__mtt&&__mtt.translateAll(false)"));
        row2.addView(all);

        Button story = smallButton("📝 เรื่องนี้");
        story.setOnClickListener(v -> openStoryPanel());
        row2.addView(story);

        Button readTh = smallButton("🔊 ไทย");
        readTh.setOnClickListener(v -> {
            thaiReading = !thaiReading;
            setOn(readTh, thaiReading);
            if (thaiReading) {
                js("window.__mttReadThai&&__mttReadThai()");
                showStatus("อ่านข้อความไทยในหน้านี้ (ไม่ต้องแปล) — ใช้เสียงตามที่ตั้งค่าไว้");
            } else {
                js("window.__mttStopThai&&__mttStopThai()");
            }
        });
        row2.addView(readTh);

        btnAuto = smallButton("แปลอัตโนมัติ");
        setOn(btnAuto, auto);
        btnAuto.setOnClickListener(v -> {
            auto = !auto;
            prefs.edit().putBoolean("auto", auto).apply();
            setOn(btnAuto, auto);
            pushConfig();
            showStatus(auto ? "เปิดแปลอัตโนมัติ: เลื่อนอ่านได้เลย" : "ปิดแปลอัตโนมัติ");
        });
        row2.addView(btnAuto);

        btnTap = smallButton("แตะเพื่อแปล");
        setOn(btnTap, tap);
        btnTap.setOnClickListener(v -> {
            tap = !tap;
            setOn(btnTap, tap);
            pushConfig();
            showStatus(tap ? "แตะที่ภาพที่อยากแปลได้เลย" : "ปิดโหมดแตะเพื่อแปล");
        });
        row2.addView(btnTap);

        Button now = smallButton("แปลที่เห็น");
        now.setOnClickListener(v -> js("window.__mtt&&__mtt.translateVisible(false)"));
        row2.addView(now);

        btnHide = smallButton("ซ่อนคำแปล");
        btnHide.setOnClickListener(v -> {
            visible = !visible;
            btnHide.setText(visible ? "ซ่อนคำแปล" : "แสดงคำแปล");
            setOn(btnHide, visible);
            js("window.__mtt&&__mtt.toggle()");
        });
        row2.addView(btnHide);

        Button reload = smallButton("↻");
        reload.setOnClickListener(v -> web.reload());
        row2.addView(reload);

        hs.addView(row2);
        root.addView(hs);
        row2View = hs;

        // ---- แถบโหลด ----
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        root.addView(progress);

        // ---- หน้าเว็บ ----
        web = new WebView(this);
        web.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(web);

        // ---- ข้อความสถานะ ----
        status = new TextView(this);
        status.setTextSize(13);
        status.setTextColor(Color.WHITE);
        status.setBackgroundColor(0xEE222222);
        status.setPadding(dp(12), dp(8), dp(12), dp(8));
        status.setVisibility(View.GONE);
        root.addView(status);

        setContentView(root);
    }

    private void showStatus(String msg) {
        if (msg == null || msg.isEmpty()) return;
        status.setText(msg);
        status.setVisibility(View.VISIBLE);
        ui.removeCallbacks(hideStatus);
        ui.postDelayed(hideStatus, 4000);
    }

    // ===================================================================
    // เว็บ
    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportMultipleWindows(false);
        s.setAllowFileAccess(true);          // หน้าอ่านออฟไลน์ใช้ภาพที่เก็บในเครื่อง
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        // แสดงตัวเป็น Chrome บนมือถือ (บางเว็บไม่ยอมเปิดให้แอปที่มีคำว่า wv ในชื่อเบราว์เซอร์)
        String ua = s.getUserAgentString().replace("; wv)", ")").replaceAll("Version/\\d+(\\.\\d+)* ", "");
        s.setUserAgentString(ua);
        engine.userAgent = ua;

        web.addJavascriptInterface(new Bridge(), "MTTAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String scheme = u.getScheme() == null ? "" : u.getScheme();
                if (scheme.equals("mtt")) {
                    handleAppLink(u);
                    return true;
                }
                // http/https เปิดในแอปตามปกติ ลิงก์แปลกๆ (intent:, market:) ไม่เปิด
                return !(scheme.equals("http") || scheme.equals("https"));
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                updateUrlBar(url);
                ui.removeCallbacks(loadWatch);
                if (url != null && url.startsWith("http")) {
                    watchUrl = url;
                    ui.postDelayed(loadWatch, 20000);
                }
                if (readerOpen) {          // หน้าเดิมถูกปิดไปพร้อมโหมดอ่าน
                    readerOpen = false;
                    setBars(true);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                updateUrlBar(url);
                if (web.getProgress() >= 100) ui.removeCallbacks(loadWatch);
                inject();
                if (url != null && url.startsWith("http")) prefs.edit().putString("last", url).apply();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, android.webkit.WebResourceError err) {
                if (!req.isForMainFrame()) return;
                ui.removeCallbacks(loadWatch);
                showLoadProblem(req.getUrl().toString(), String.valueOf(err.getDescription()));
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(barsHidden ? View.GONE : p >= 100 ? View.INVISIBLE : View.VISIBLE);
                if (p >= 60) inject();
                if (p >= 60) ui.removeCallbacks(loadWatch);
            }
        });
    }

    private void updateUrlBar(String url) {
        boolean isWeb = url != null && url.startsWith("http");
        if (!urlBar.hasFocus()) urlBar.setText(isWeb ? url : "");
        btnStar.setVisibility(isWeb ? View.VISIBLE : View.INVISIBLE);
        btnStar.setText(isWeb && isBookmarked(url) ? "★" : "☆");
    }

    private void inject() {
        String url = web.getUrl();
        if (url == null || !url.startsWith("http") || injectJs.isEmpty()) return;
        web.evaluateJavascript(injectJs, null);
    }

    private void js(String code) {
        web.evaluateJavascript(code, null);
    }

    private String configJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("lang", lang);
            o.put("auto", auto);
            o.put("tap", tap);
            o.put("tag", cacheTag());
            o.put("reader", prefs.getString("readerKeep", ""));
            o.put("prefetch", prefs.getBoolean("prefetch", true));
            o.put("mascot", prefs.getBoolean("mascotOn", true));
            o.put("fontScale", fontScale());
            o.put("fontBold", prefs.getBoolean("fontBold", true));
            o.put("outline", prefs.getBoolean("outline", false));
            o.put("font", prefs.getString("font", "default"));
            o.put("autoSpeed", prefs.getInt("autoSpeed", 3));
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void pushConfig() {
        js("window.__mtt&&__mtt.config(" + configJson() + ")");
    }

    private void retranslate() {
        js("window.__mtt&&(__mtt.clear(),__mtt.config(" + configJson() + "))");
    }

    // ===================================================================
    // การตั้งค่า AI
    private String primaryProvider() {
        return prefs.getString("aiProvider", "gemini");
    }

    /** ค่ายนี้ใส่ข้อมูลพอจะเรียกใช้ได้หรือยัง */
    private boolean usable(String p) {
        String key = prefs.getString("key:" + p, "").trim();
        if (p.equals("custom"))
            return !prefs.getString("base:" + p, "").trim().isEmpty() && !prefs.getString("model:" + p, "").trim().isEmpty();
        return !key.isEmpty();
    }

    /**
     * คีย์สำรองเพิ่มเติม (บรรทัดละคีย์ ค่ายตรวจจากรูปแบบคีย์) ใช้ต่อเมื่อคีย์ก่อนหน้าโควต้าหมด
     * รูปแบบบรรทัด: คีย์  หรือ  คีย์|รุ่น  หรือ  ค่าย:คีย์|รุ่น (ระบุค่ายเองได้ เช่น custom:xxx|ชื่อรุ่น)
     * คืน {ค่าย, คีย์, รุ่น หรือ ""}
     */
    private java.util.List<String[]> extraKeys() {
        java.util.List<String[]> out = new java.util.ArrayList<>();
        for (String line : prefs.getString("keyExtra", "").split("\\r?\\n")) {
            String k = line.trim();
            if (k.isEmpty()) continue;
            String model = "";
            int bar = k.indexOf('|');
            if (bar >= 0) { model = k.substring(bar + 1).trim(); k = k.substring(0, bar).trim(); }
            String p = "";
            int colon = k.indexOf(':');
            if (colon > 0) {
                String head = k.substring(0, colon).trim().toLowerCase(java.util.Locale.US);
                for (String id : Ai.PROVIDERS) if (id.equals(head)) { p = id; k = k.substring(colon + 1).trim(); break; }
            }
            if (k.isEmpty()) continue;
            if (p.isEmpty()) p = Ai.detectProvider(k);
            if (!p.isEmpty()) out.add(new String[]{p, k, model});
        }
        return out;
    }

    private boolean aiReady() {
        if (!prefs.getBoolean("aiOn", true)) return false;
        if (usable(primaryProvider())) return true;
        if (!extraKeys().isEmpty()) return true;
        if (!prefs.getBoolean("aiFailover", true)) return false;
        for (String p : Ai.PROVIDERS) if (usable(p)) return true;
        return false;
    }

    private static final String[] FONT_NAMES = {"เล็ก", "ปกติ", "ใหญ่", "ใหญ่มาก"};
    private static final String[] FONT_FAM_NAMES = {"มาตรฐาน", "การ์ตูน (Itim)", "ลายมือ (Mali)", "อ่านง่าย (Sarabun)", "โมเดิร์นหนา (Kanit)", "นุ่ม (Mitr)", "ลายมือจีน (Charmonman)"};
    private static final String[] FONT_FAM_CODES = {"default", "itim", "mali", "sarabun", "kanit", "mitr", "charm"};
    private static final double[] FONT_SCALES = {0.85, 1.0, 1.2, 1.4};

    private double fontScale() {
        int i = Math.max(0, Math.min(FONT_SCALES.length - 1, prefs.getInt("fontSize", 1)));
        return FONT_SCALES[i];
    }

    private void showEditLine(String src, int idx, String s, String t, String who) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(4), dp(20), dp(4));
        box.addView(hint("ต้นฉบับ: " + s + (who == null || who.isEmpty() ? "" : "\nใครพูด: " + who)));
        box.addView(label("คำแปล"));
        EditText th = field(t, true);
        th.setMinLines(2);
        box.addView(th);
        CheckBox addG = new CheckBox(this);
        addG.setText("เพิ่มเป็นคำเฉพาะของเรื่องนี้ (ชื่อคน/สถานที่/ท่า) ให้แปลแบบนี้ทุกครั้ง");
        box.addView(addG);
        EditText gSrc = field(s, false), gTh = field(t, false);
        gSrc.setHint("คำต้นฉบับ เช่น Lin Feng");
        gTh.setHint("คำแปล เช่น หลินเฟิง");
        gSrc.setVisibility(View.GONE);
        gTh.setVisibility(View.GONE);
        box.addView(gSrc);
        box.addView(gTh);
        addG.setOnCheckedChangeListener((b, on) -> {
            gSrc.setVisibility(on ? View.VISIBLE : View.GONE);
            gTh.setVisibility(on ? View.VISIBLE : View.GONE);
        });
        new AlertDialog.Builder(this)
                .setTitle("แก้คำแปล")
                .setView(box)
                .setNegativeButton("ยกเลิก", null)
                .setPositiveButton("บันทึก", (d, w) -> {
                    String nt = th.getText().toString().trim();
                    if (nt.isEmpty()) return;
                    if (src != null && src.startsWith("http")) {
                        final String lg = lang;
                        new Thread(() -> engine.editCached(lg, src, idx, nt)).start();
                    }
                    js("window.__mtt&&__mtt.setLine(" + JSONObject.quote(src) + "," + idx + "," + JSONObject.quote(nt) + ")");
                    if (addG.isChecked()) {
                        String a = gSrc.getText().toString().trim(), b = gTh.getText().toString().trim();
                        String page = web.getUrl();
                        if (!a.isEmpty() && !b.isEmpty() && page != null && page.startsWith("http")) {
                            String sk = Ai.seriesKey(page);
                            String g = prefs.getString("gloss:" + sk, "").trim();
                            prefs.edit().putString("gloss:" + sk, (g.isEmpty() ? "" : g + "\n") + a + " = " + b)
                                    .putLong("seriesAt:" + sk, System.currentTimeMillis()).apply();
                            showStatus("บันทึกแล้ว และเพิ่ม \"" + a + " = " + b + "\" เข้ารายชื่อคำเฉพาะ");
                            return;
                        }
                    }
                    showStatus("บันทึกคำแปลแล้ว");
                })
                .show();
    }

    private void syncNow(boolean manual) {
        if (!Sync.configured(prefs)) {
            if (manual) showStatus("ยังไม่ได้ใส่ลิงก์ซิงก์ (กด AI ⚙)");
            return;
        }
        if (!manual && System.currentTimeMillis() - prefs.getLong("syncAt", 0) < 120_000L) return;
        prefs.edit().putLong("syncAt", System.currentTimeMillis()).apply();   // กันกดซ้ำระหว่างรอ
        new Thread(() -> {
            try {
                String msg = Sync.run(prefs);
                ui.post(() -> {
                    if (manual) showStatus(msg);
                    if (web.getUrl() == null || !web.getUrl().startsWith("http")) showHome();
                });
            } catch (Exception e) {
                if (manual) ui.post(() -> showStatus("ซิงก์ไม่ได้: " + e.getMessage()));
            }
        }).start();
    }

    // ===================================================================
    // สำรองและกู้คืนข้อมูล (ประวัติ คลัง คำเฉพาะ ความจำ AI การตั้งค่า) เป็นไฟล์ที่ผู้ใช้เลือกที่เก็บเอง
    private static final int REQ_BACKUP = 4101, REQ_RESTORE = 4102;
    private boolean backupWithKeys;

    private void startBackup() {
        boolean hasKey = false;
        for (String p : Ai.PROVIDERS) if (!prefs.getString("key:" + p, "").isEmpty()) hasKey = true;
        if (!hasKey) { backupWithKeys = false; chooseBackupTarget(); return; }
        new AlertDialog.Builder(this)
                .setTitle("สำรองข้อมูล")
                .setMessage("ใส่คีย์ AI ลงในไฟล์สำรองด้วยไหม?\n\nใส่ด้วย = กู้คืนแล้วไม่ต้องกรอกคีย์ใหม่ แต่ต้องเก็บไฟล์ให้ดี อย่าส่งต่อใคร\nไม่ใส่ = ปลอดภัยกว่า แต่กู้คืนแล้วต้องกรอกคีย์เอง")
                .setPositiveButton("ใส่คีย์ด้วย", (d, w) -> { backupWithKeys = true; chooseBackupTarget(); })
                .setNegativeButton("ไม่ใส่คีย์", (d, w) -> { backupWithKeys = false; chooseBackupTarget(); })
                .show();
    }

    private void chooseBackupTarget() {
        String name = "mangathai-backup-"
                + new java.text.SimpleDateFormat("yyyyMMdd-HHmm", java.util.Locale.US).format(new java.util.Date()) + ".json";
        try {
            Intent in = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(in, REQ_BACKUP);
        } catch (Exception e) {
            showStatus("เครื่องนี้ไม่รองรับการเลือกที่เก็บไฟล์");
        }
    }

    private void startRestore() {
        try {
            Intent in = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            startActivityForResult(in, REQ_RESTORE);
        } catch (Exception e) {
            showStatus("เครื่องนี้ไม่รองรับการเลือกไฟล์");
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (res != RESULT_OK || data == null || data.getData() == null) return;
        if (req == REQ_BACKUP) writeBackup(data.getData());
        else if (req == REQ_RESTORE) confirmRestore(data.getData());
    }

    private void writeBackup(Uri uri) {
        try {
            JSONObject all = new JSONObject();
            all.put("app", "MangaThai");
            all.put("ver", BuildConfig.BUILD_NO);
            all.put("at", System.currentTimeMillis());
            JSONObject data = new JSONObject();
            for (Map.Entry<String, ?> e : prefs.getAll().entrySet()) {
                String k = e.getKey();
                if (k.startsWith("prog:")) continue;                      // ตำแหน่งอ่านค้าง ไม่ต้องสำรอง เยอะและไม่สำคัญ
                if (!backupWithKeys && (k.startsWith("key:") || k.equals("keyExtra") || k.equals("ttsKey") || k.equals("ttsExtra") || k.equals("syncKey") || k.equals("proxyKey"))) continue;
                Object v = e.getValue();
                if (v instanceof Boolean) data.put(k, ((Boolean) v));
                else if (v instanceof Integer) data.put(k, ((Integer) v));
                else if (v instanceof Long) data.put(k, ((Long) v));
                else if (v instanceof Float) data.put(k, (double) (Float) v);
                else if (v != null) data.put(k, v.toString());
            }
            all.put("data", data);
            byte[] bytes = all.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = getContentResolver().openOutputStream(uri, "w")) {
                if (os == null) throw new IOException("เขียนไฟล์ไม่ได้");
                os.write(bytes);
            }
            showStatus("สำรองข้อมูลแล้ว " + data.length() + " รายการ" + (backupWithKeys ? " (มีคีย์ AI)" : ""));
        } catch (Exception e) {
            showStatus("สำรองข้อมูลไม่สำเร็จ: " + e.getMessage());
        }
    }

    private void confirmRestore(Uri uri) {
        new AlertDialog.Builder(this)
                .setTitle("กู้คืนข้อมูล")
                .setMessage("จะเขียนข้อมูลจากไฟล์นี้ทับของเดิมในแอป (ประวัติ คลัง คำเฉพาะ ความจำ AI การตั้งค่า) ดำเนินการต่อไหม?")
                .setNegativeButton("ยกเลิก", null)
                .setPositiveButton("กู้คืน", (d, w) -> readBackup(uri))
                .show();
    }

    private void readBackup(Uri uri) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IOException("อ่านไฟล์ไม่ได้");
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    if (out.size() > 20 * 1024 * 1024) throw new IOException("ไฟล์ใหญ่เกินไป");
                }
            }
            JSONObject all = new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
            if (!"MangaThai".equals(all.optString("app"))) throw new IOException("ไม่ใช่ไฟล์สำรองของ MangaThai");
            JSONObject data = all.getJSONObject("data");
            SharedPreferences.Editor e = prefs.edit();
            java.util.Iterator<String> it = data.keys();
            int n = 0;
            while (it.hasNext()) {
                String k = it.next();
                Object v = data.get(k);
                if (v instanceof Boolean) e.putBoolean(k, (Boolean) v);
                else if (v instanceof Integer) e.putInt(k, (Integer) v);
                else if (v instanceof Long) e.putLong(k, (Long) v);
                else if (v instanceof Double) {
                    double dv = (Double) v;             // แยกจำนวนเต็ม (เวลา) กับทศนิยม
                    if (dv == Math.floor(dv) && Math.abs(dv) < 9.0e15) e.putLong(k, (long) dv);
                    else e.putString(k, String.valueOf(dv));
                } else e.putString(k, v.toString());
                n++;
            }
            e.apply();
            engine.resetPauses();
            final int cnt = n;
            new AlertDialog.Builder(this)
                    .setTitle("กู้คืนแล้ว " + cnt + " รายการ")
                    .setMessage("แนะนำให้ปิดแล้วเปิดแอปใหม่ เพื่อให้ข้อมูลที่กู้คืนแสดงครบทุกหน้า")
                    .setPositiveButton("ตกลง", (d, w) -> showHome())
                    .show();
        } catch (Exception ex) {
            showStatus("กู้คืนไม่สำเร็จ: " + ex.getMessage());
        }
    }

    private void openOffline(String id) {
        java.io.File d = Offline.dir(this, id);
        if (d == null) { showStatus("ไม่พบตอนนี้แล้ว"); return; }
        try {
            JSONObject font = new JSONObject();
            font.put("scale", fontScale());
            font.put("bold", prefs.getBoolean("fontBold", true));
            font.put("outline", prefs.getBoolean("outline", false));
            web.loadDataWithBaseURL("file://" + d.getAbsolutePath() + "/", Offline.viewerHtml(d, font), "text/html", "UTF-8", null);
        } catch (Exception e) {
            showStatus("เปิดตอนนี้ไม่ได้");
        }
    }

    private boolean strict() {
        return prefs.getBoolean("strict", false);
    }

    private String bannedFor(String g) {
        return prefs.getString("banned:" + g, Ai.genre(g).banned);
    }

    private String replaceFor(String g) {
        return prefs.getString("replace:" + g, Ai.genre(g).replace);
    }

    private TextView label(String t) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(14);
        v.setTextColor(0xFF333333);
        v.setPadding(0, dp(12), 0, dp(2));
        return v;
    }

    private TextView hint(String t) {
        TextView v = label(t);
        v.setTextSize(12);
        v.setTextColor(0xFF777777);
        v.setPadding(0, dp(2), 0, dp(2));
        return v;
    }

    private EditText field(String text, boolean multi) {
        EditText e = new EditText(this);
        e.setText(text);
        e.setTextSize(14);
        if (multi) {
            e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
            e.setMinLines(3);
            e.setMaxLines(8);
            e.setGravity(Gravity.TOP | Gravity.START);
        } else {
            e.setSingleLine(true);
        }
        return e;
    }

    private void chooseReader() {
        String[] names = {"เลื่อนยาวแนวตั้ง (เว็บตูน/มังฮวา)", "ปัดซ้าย-ขวา ทีละหน้า", "ปัดขวาไปซ้าย ทีละหน้า (มังงะญี่ปุ่น)"};
        String[] codes = {"v", "h", "hr"};
        new AlertDialog.Builder(this)
                .setTitle("โหมดอ่าน")
                .setItems(names, (d, w) -> {
                    prefs.edit().putString("readerMode", codes[w]).apply();
                    js("window.__mtt&&__mtt.reader('" + codes[w] + "')");
                })
                .setNegativeButton("ยกเลิก", null)
                .show();
    }

    private void setBars(boolean show) {
        barsHidden = !show;
        int v = show ? View.VISIBLE : View.GONE;
        row1View.setVisibility(v);
        row2View.setVisibility(v);
        if (!show) progress.setVisibility(View.GONE);
        btnRead.setText(readerOpen ? "✕ ปิดโหมดอ่าน" : "📖 โหมดอ่าน");
    }

    /** เปิดแอปครั้งแรก: ขอคีย์ Gemini (ฟรี) ก่อนเริ่มใช้ */
    private void askKeyFirstTime() {
        if (isFinishing() || aiReady()) return;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(4), dp(20), dp(4));
        TextView t = label("ให้ AI ดูภาพแล้วแปลเป็นสำนวนไทย ต้องใช้คีย์ Gemini (ฟรี)\n\n"
                + "1. กด \"เปิดหน้ารับคีย์\" แล้วกด Create API key\n2. คัดลอกคีย์ กลับมาที่แอปนี้ แล้ววางในช่องด้านล่าง\n\n"
                + "คีย์เก็บไว้ในมือถือเครื่องนี้เท่านั้น อัปเดตแอปแล้วไม่หาย");
        box.addView(t);
        EditText key = field("", false);
        key.setHint("วางคีย์ที่นี่ (ขึ้นต้นด้วย AIza…)");
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        box.addView(key);
        AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle("ยินดีต้อนรับสู่ MangaThai")
                .setView(box)
                .setCancelable(false)
                .setPositiveButton("บันทึก", null)
                .setNeutralButton("เปิดหน้ารับคีย์", null)
                .setNegativeButton("ไว้ทีหลัง", (d, w) -> {
                    prefs.edit().putBoolean("keyAsked", true).apply();
                    showStatus("ตอนนี้ใช้ Google แปลไปก่อน ใส่คีย์ได้ทีหลังที่ปุ่ม AI ⚙");
                })
                .create();
        dlg.show();
        // ปุ่มนี้ไม่ปิดหน้าต่าง กลับมาจากเบราว์เซอร์แล้ววางคีย์ต่อได้เลย
        dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> openExternal("https://aistudio.google.com/apikey"));
        dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String k = key.getText().toString().trim();
            if (k.length() < 20) {
                key.setError("คีย์สั้นเกินไป ลองคัดลอกใหม่อีกครั้ง");
                return;
            }
            prefs.edit().putString("key:gemini", k).putString("aiProvider", "gemini")
                    .putBoolean("aiOn", true).putBoolean("keyAsked", true).apply();
            engine.resetPauses();
            if (btnAiMain != null) setOn(btnAiMain, true);
            retranslate();
            dlg.dismiss();
            showStatus("บันทึกคีย์แล้ว เปิดเว็บการ์ตูนแล้วกด ⚡ แปลทั้งตอน ได้เลย");
        });
    }

    // ===================================================================
    // เฟส 2: สรุปเรื่อง + ถาม-ตอบเนื้อเรื่อง (เฉพาะจากที่อ่าน/แปลมาแล้ว กันสปอยล์ ไม่แต่งข้อมูล)
    private void openStoryPanel() {
        String page = web.getUrl();
        if (page == null || !page.startsWith("http")) {
            showStatus("เปิดหน้าการ์ตูนเรื่องที่ต้องการก่อน แล้วกด 📝 เรื่องนี้ อีกครั้ง");
            return;
        }
        final String sk = Ai.seriesKey(page);
        final String notes = prefs.getString("notes:" + sk, "").trim();
        final String gloss = prefs.getString("gloss:" + sk, "").trim();

        ScrollView sv = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), dp(8));
        sv.addView(box);

        box.addView(label("เรื่อง: " + sk.replaceFirst("^title:", "")));
        if (notes.isEmpty() && gloss.isEmpty())
            box.addView(hint("ยังไม่มีข้อมูลเรื่องนี้ ลองกด ⚡ แปลทั้งตอน สักตอนก่อน แล้ว AI จะจำเนื้อเรื่องและตัวละครให้ จากนั้นค่อยมาสรุป/ถามได้"));
        else
            box.addView(hint("สรุปและตอบจาก \"ความจำของ AI\" เท่าที่คุณอ่าน/แปลมาแล้วเท่านั้น เพื่อกันสปอยล์ ถ้ายังอ่านไม่ถึง AI จะบอกว่าไม่ทราบ"));

        if (!notes.isEmpty()) {
            box.addView(label("สิ่งที่ AI จำได้เกี่ยวกับเรื่องนี้ (ตัวละคร/เนื้อเรื่อง)"));
            TextView nv = new TextView(this);
            nv.setText(notes);
            nv.setTextSize(13);
            nv.setTextColor(0xFF444444);
            nv.setPadding(0, dp(2), 0, dp(8));
            box.addView(nv);
        }

        final TextView result = new TextView(this);
        result.setTextSize(14);
        result.setTextColor(0xFF1F2328);
        result.setTextIsSelectable(true);
        result.setPadding(dp(10), dp(10), dp(10), dp(10));

        Button sumBtn = new Button(this);
        sumBtn.setText("📖 สรุปเรื่องย่อ (เท่าที่อ่าน)");
        sumBtn.setAllCaps(false);
        sumBtn.setOnClickListener(v -> askStory(sk, notes, gloss,
                "สรุปเนื้อเรื่องและตัวละครสำคัญของการ์ตูนเรื่องนี้แบบย่อ อ่านง่าย เป็นภาษาไทย", result));
        box.addView(sumBtn);

        box.addView(label("ถามเกี่ยวกับเรื่องนี้ (เช่น ตัวละครนี้คือใคร, สรุปตอนที่แล้ว)"));
        final EditText q = field("", false);
        q.setHint("พิมพ์คำถาม…");
        box.addView(q);
        Button askBtn = new Button(this);
        askBtn.setText("ถาม AI");
        askBtn.setAllCaps(false);
        askBtn.setOnClickListener(v -> {
            String qq = q.getText().toString().trim();
            if (qq.isEmpty()) { q.setError("พิมพ์คำถามก่อน"); return; }
            askStory(sk, notes, gloss, qq, result);
        });
        box.addView(askBtn);
        box.addView(result);

        new AlertDialog.Builder(this).setTitle("📝 เรื่องนี้").setView(sv).setPositiveButton("ปิด", null).show();
    }

    private void askStory(String sk, String notes, String gloss, String question, TextView result) {
        if (!aiReady()) { showStatus("ใส่คีย์ AI ก่อน (กด AI ⚙)"); return; }
        Ai.Config c = aiConfig(web.getUrl());
        if (c == null || c.endpoints.isEmpty()) { showStatus("ยังไม่พร้อมใช้ AI (ตรวจคีย์ใน AI ⚙)"); return; }
        if (notes.isEmpty() && gloss.isEmpty()) { showStatus("ยังไม่มีข้อมูลเรื่องนี้ ลองแปลสักตอนก่อน"); return; }
        result.setText("กำลังคิด…");
        final String sys = "You are a helpful assistant for a Thai manga reader. Answer in Thai. "
                + "Use ONLY the story notes and glossary provided below, which cover ONLY what the reader has read so far. "
                + "Do NOT invent facts and do NOT reveal anything beyond these notes (no spoilers of future chapters). "
                + "If the answer is not in the notes, say clearly that it isn't in what has been read yet.";
        final String user = "Story notes:\n" + (notes.isEmpty() ? "(none)" : notes)
                + "\n\nGlossary (names/terms):\n" + (gloss.isEmpty() ? "(none)" : gloss)
                + "\n\nRequest: " + question;
        new Thread(() -> {
            String out = null, err = "AI ไม่ตอบ";
            for (Ai.Endpoint ep : c.endpoints) {
                try { out = Ai.ask(ep, sys, user, engine.userAgent); break; }
                catch (Exception e) { err = e.getMessage() == null ? err : e.getMessage(); }
            }
            final String fout = out, ferr = err;
            ui.post(() -> result.setText(fout != null && !fout.isEmpty() ? fout : "ขอโทษค่ะ ตอบไม่ได้ตอนนี้: " + ferr));
        }).start();
    }

    private void openAiSettings(Button btnAi) {
        String page = web.getUrl();
        boolean onSeries = page != null && page.startsWith("http");
        String series = onSeries ? Ai.seriesKey(page) : null;

        // ค่าที่กำลังแก้ของทุกค่าย (เก็บไว้ก่อน กดบันทึกค่อยเขียนลงเครื่อง)
        final Map<String, String> keys = new HashMap<>(), models = new HashMap<>(), bases = new HashMap<>();
        for (String p : Ai.PROVIDERS) {
            keys.put(p, prefs.getString("key:" + p, ""));
            models.put(p, prefs.getString("model:" + p, ""));
            bases.put(p, prefs.getString("base:" + p, ""));
        }
        final String[] cur = {primaryProvider()};
        final boolean[] namesTaken = {false};

        ScrollView sv = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), dp(8));
        sv.addView(box);

        CheckBox on = new CheckBox(this);
        on.setText("ใช้ AI แปล (AI ดูภาพก่อนแปล รู้ว่าใครพูดกับใคร)");
        on.setChecked(prefs.getBoolean("aiOn", true));
        box.addView(on);
        box.addView(hint(usageText() + " (Gemini ฟรีมีโควต้าต่อวันจำกัด ถ้าเต็ม แอปจะสลับไปค่ายอื่นหรือ Google ให้เอง)"));

        box.addView(label("ค่าย AI หลัก"));
        Spinner provSpin = new Spinner(this);
        ArrayAdapter<String> pad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, Ai.PROVIDER_NAMES);
        pad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        provSpin.setAdapter(pad);
        for (int i = 0; i < Ai.PROVIDERS.length; i++) if (Ai.PROVIDERS[i].equals(cur[0])) provSpin.setSelection(i);
        box.addView(provSpin);

        TextView keyLbl = label("");
        box.addView(keyLbl);
        EditText key = field("", false);
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setHint("วางคีย์ที่นี่");
        box.addView(key);

        Button getKey = new Button(this);
        getKey.setAllCaps(false);
        box.addView(getKey);

        box.addView(label("รุ่น (โมเดล) ต้องเป็นรุ่นที่ดูภาพได้"));
        EditText model = field("", false);
        box.addView(model);

        TextView baseLbl = label("ที่อยู่ API (เช่น https://api.deepseek.com/v1 หรือ https://api.opentyphoon.ai/v1)");
        box.addView(baseLbl);
        EditText base = field("", false);
        base.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.addView(base);

        CheckBox failover = new CheckBox(this);
        failover.setText("ถ้าค่ายหลักใช้ไม่ได้ (โควต้าหมด/ล่ม) ให้ลองค่ายอื่นที่ใส่คีย์ไว้ ก่อนใช้ Google แปล");
        failover.setChecked(prefs.getBoolean("aiFailover", true));

        Runnable show = () -> {
            String p = cur[0];
            keyLbl.setText("คีย์ API ของ " + Ai.providerName(p) + (p.equals("custom") ? " (บางค่ายไม่ต้องใช้)" : ""));
            key.setText(keys.get(p));
            model.setText(models.get(p));
            model.setHint("ว่างไว้ = " + (Ai.defaultModel(p).isEmpty() ? "ต้องใส่เอง" : Ai.defaultModel(p)));
            base.setText(bases.get(p));
            boolean custom = p.equals("custom");
            baseLbl.setVisibility(custom ? View.VISIBLE : View.GONE);
            base.setVisibility(custom ? View.VISIBLE : View.GONE);
            String page2 = Ai.keyPage(p);
            getKey.setVisibility(page2 == null ? View.GONE : View.VISIBLE);
            getKey.setText("เปิดหน้ารับคีย์ " + Ai.providerName(p));
        };
        Runnable stash = () -> {
            keys.put(cur[0], key.getText().toString().trim());
            models.put(cur[0], model.getText().toString().trim());
            bases.put(cur[0], base.getText().toString().trim());
        };
        show.run();
        provSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> a, View v, int pos, long id) {
                if (Ai.PROVIDERS[pos].equals(cur[0])) return;
                stash.run();
                cur[0] = Ai.PROVIDERS[pos];
                show.run();
            }

            @Override
            public void onNothingSelected(AdapterView<?> a) { }
        });

        box.addView(failover);
        box.addView(label("คีย์สำรองเพิ่มเติม (ไม่บังคับ)"));
        box.addView(hint("วางคีย์เพิ่มได้ บรรทัดละ 1 คีย์ แอปดูค่ายจากรูปแบบคีย์ให้เอง (AIza… = Gemini, gsk_… = Groq, sk-or-… = OpenRouter, sk-ant-… = Claude, xai-… = Grok, sk-…32 ตัว = DeepSeek, sk-… = OpenAI) "
                + "ถ้าคีย์ข้างบนโควต้าหมดจะลองคีย์เหล่านี้ตามลำดับก่อนใช้ Google แปล\n"
                + "ระบุรุ่นเฉพาะคีย์ได้ด้วย | เช่น sk-ant-xxx|claude-haiku-5-5 (ใช้ค่ายเดียวกันหลายรุ่นคู่กันได้) "
                + "ถ้าแอปเดาค่ายไม่ได้ ใส่ชื่อค่ายนำหน้า เช่น custom:คีย์|รุ่น"));
        EditText extraKeysF = field(prefs.getString("keyExtra", ""), true);
        extraKeysF.setHint("AIza…\nAIza…");
        extraKeysF.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        box.addView(extraKeysF);
        box.addView(hint("ใส่คีย์ได้หลายค่าย: เลือกค่ายในช่องด้านบน วางคีย์ แล้วเลือกค่ายถัดไป คีย์ที่ใส่ไว้จะถูกจำทั้งหมด "
                + "Gemini มีโควต้าฟรีทุกวัน ค่ายอื่นต้องเติมเงินในบัญชีของค่ายนั้น"));

        CheckBox prefetch = new CheckBox(this);
        prefetch.setText("แปลตอนถัดไปเตรียมไว้ล่วงหน้า เมื่ออ่านในโหมดอ่านเกินครึ่งตอน (กดตอนถัดไปแล้วเห็นภาษาไทยทันที แต่ใช้โควต้าเพิ่ม)");
        prefetch.setChecked(prefs.getBoolean("prefetch", true));
        box.addView(prefetch);
        CheckBox aiOcr = new CheckBox(this);
        aiOcr.setText("ให้ AI หาตัวอักษรเองในภาพที่ตัวอ่านในเครื่องหาไม่เจอ (เช่น ฟอนต์แปลก ตัวเอียง แต่ใช้โควต้าเพิ่ม)");
        aiOcr.setChecked(prefs.getBoolean("aiOcr", false));
        box.addView(aiOcr);
        box.addView(hint("ภาพที่ตัวอ่านเจอตัวอักษรอยู่แล้ว AI จะตรวจหาข้อความที่หลุดไปให้ด้วยเสมอ ไม่ต้องเปิดตัวเลือกนี้"));

        box.addView(label("ตัวอักษรคำแปล"));
        Spinner fontSpin = new Spinner(this);
        ArrayAdapter<String> fad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, FONT_NAMES);
        fad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        fontSpin.setAdapter(fad);
        fontSpin.setSelection(Math.max(0, Math.min(FONT_NAMES.length - 1, prefs.getInt("fontSize", 1))));
        box.addView(fontSpin);
        box.addView(label("แบบอักษร"));
        Spinner fontFam = new Spinner(this);
        ArrayAdapter<String> ffad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, FONT_FAM_NAMES);
        ffad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        fontFam.setAdapter(ffad);
        String curFam = prefs.getString("font", "default");
        int famSel = 0;
        for (int i = 0; i < FONT_FAM_CODES.length; i++) if (FONT_FAM_CODES[i].equals(curFam)) famSel = i;
        fontFam.setSelection(famSel);
        box.addView(fontFam);
        box.addView(hint("ฟอนต์สวยๆ โหลดจากอินเทอร์เน็ตตอนเปิดแอป ถ้าออฟไลน์จะใช้ฟอนต์ในเครื่องแทน"));
        CheckBox bold = new CheckBox(this);
        bold.setText("ตัวหนา");
        bold.setChecked(prefs.getBoolean("fontBold", true));
        box.addView(bold);
        CheckBox outline = new CheckBox(this);
        outline.setText("ขอบตัวอักษร (อ่านง่ายขึ้นบนพื้นที่มีลาย)");
        outline.setChecked(prefs.getBoolean("outline", false));
        box.addView(outline);

        box.addView(label("เสียงอ่าน (ปุ่ม 🔊 ในโหมดอ่าน ใช้เสียงภาษาไทยที่มากับเครื่อง)"));
        Spinner rateSpin = new Spinner(this);
        String[] rateNames = {"ช้า", "ค่อนข้างช้า", "ปกติ", "ค่อนข้างเร็ว", "เร็ว"};
        final int[] rateVals = {7, 9, 10, 13, 16};
        ArrayAdapter<String> rad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, rateNames);
        rad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        rateSpin.setAdapter(rad);
        int curRate = prefs.getInt("ttsRate", 10), rsel = 2;
        for (int i = 0; i < rateVals.length; i++) if (rateVals[i] == curRate) rsel = i;
        rateSpin.setSelection(rsel);
        box.addView(rateSpin);

        box.addView(label("แหล่งเสียงอ่าน"));
        Spinner srcSpin = new Spinner(this);
        ArrayAdapter<String> srcad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, CloudTts.SOURCE_NAMES);
        srcad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        srcSpin.setAdapter(srcad);
        String curSrc = prefs.getString("ttsSource", "device");
        for (int i = 0; i < CloudTts.SOURCES.length; i++) if (CloudTts.SOURCES[i].equals(curSrc)) srcSpin.setSelection(i);
        box.addView(srcSpin);
        final TextView ttsKeyHint = hint("");
        box.addView(ttsKeyHint);
        final EditText ttsKey = field(prefs.getString("ttsKey", ""), false);
        ttsKey.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        box.addView(ttsKey);
        final TextView ttsExtraHint = hint("เสียงสำรอง (ไม่บังคับ) บรรทัดละ 1 อัน รูปแบบ ค่าย:คีย์ เช่น gemini:AIza… หรือ gcloud:AIza… หรือ openai:sk-… "
                + "ค่ายเดียวกันใส่หลายคีย์ได้ ถ้าตัวแรกโควต้าเต็ม/คีย์ผิด จะสลับไปตัวถัดไป และถ้าหมดทุกตัวจะอ่านต่อด้วยเสียงในเครื่อง");
        box.addView(ttsExtraHint);
        final EditText ttsExtra = field(prefs.getString("ttsExtra", ""), true);
        ttsExtra.setHint("gemini:AIza…\ngcloud:AIza…");
        ttsExtra.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        box.addView(ttsExtra);
        Runnable showTtsKey = () -> {
            String src = CloudTts.SOURCES[srcSpin.getSelectedItemPosition()];
            boolean cloud = !"device".equals(src);
            ttsKeyHint.setVisibility(cloud ? View.VISIBLE : View.GONE);
            ttsKey.setVisibility(cloud ? View.VISIBLE : View.GONE);
            ttsExtraHint.setVisibility(cloud ? View.VISIBLE : View.GONE);
            ttsExtra.setVisibility(cloud ? View.VISIBLE : View.GONE);
            if (cloud) ttsKeyHint.setText(CloudTts.keyHint(src));
        };
        showTtsKey.run();
        srcSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> a, View v, int pos, long id) { showTtsKey.run(); }

            @Override
            public void onNothingSelected(AdapterView<?> a) { }
        });
        box.addView(hint("เสียงคลาวด์จะแยกเสียงชาย/หญิง/บรรยาย ตามตัวละครที่ AI ตรวจได้ แต่ใช้เน็ตและคิดเงินตามการใช้ของค่ายนั้น"));

        CheckBox mascotCb = new CheckBox(this);
        mascotCb.setText("แสดงน้องมาสคอต (หน้าแรก และตอนแปลในโหมดอ่าน)");
        mascotCb.setChecked(prefs.getBoolean("mascotOn", true));
        box.addView(mascotCb);
        box.addView(hint("หลังทักทาย น้องจะหุบตัวเล็กไปมุมจอ ไม่บังข้อความ แตะเพื่อให้โผล่มาคุย กด ✕ เพื่อซ่อน"));
        LinearLayout mrow = new LinearLayout(this);
        mrow.setOrientation(LinearLayout.HORIZONTAL);
        Spinner mSizeSpin = new Spinner(this);
        ArrayAdapter<String> msa = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, new String[]{"เล็ก", "กลาง", "ใหญ่"});
        msa.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        mSizeSpin.setAdapter(msa);
        mSizeSpin.setSelection(Math.max(0, Math.min(2, prefs.getInt("mascotSize", 1))));
        Spinner mCornerSpin = new Spinner(this);
        ArrayAdapter<String> mca = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, new String[]{"มุมขวา", "มุมซ้าย"});
        mca.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        mCornerSpin.setAdapter(mca);
        mCornerSpin.setSelection("left".equals(prefs.getString("mascotCorner", "right")) ? 1 : 0);
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        mrow.addView(mSizeSpin, half);
        mrow.addView(mCornerSpin, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        box.addView(mrow);

        box.addView(label("สไตล์การแปล"));
        Spinner styleSpin = new Spinner(this);
        ArrayAdapter<String> sad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, Ai.STYLE_NAMES);
        sad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        styleSpin.setAdapter(sad);
        String curStyle = prefs.getString("aiStyle", "natural");
        for (int i = 0; i < Ai.STYLE_CODES.length; i++) if (Ai.STYLE_CODES[i].equals(curStyle)) styleSpin.setSelection(i);
        box.addView(styleSpin);

        Ai.Genre curG = Ai.genre(genre);
        box.addView(label("แนวของฉัน: อธิบายสำนวนที่อยากได้ (ใช้เมื่อเลือกแนว \"แนวของฉัน\")"));
        EditText custom = field(prefs.getString("customGuide", ""), true);
        custom.setHint("เช่น แปลแบบนิยายกำลังภายในยุคเก่า ใช้ ข้า เจ้า ท่าน ตัวร้ายพูดเหี้ยมๆ คำบรรยายสั้นกระชับ");
        box.addView(custom);

        box.addView(label("กฎคำของแนว: " + curG.name + " (ใช้เมื่อเปิดปุ่ม 🔒 บังคับสำนวน)"));
        box.addView(hint("คำต้องห้าม: ถ้า AI เผลอใช้ แอปจะส่งกลับไปให้ AI แก้อีกรอบ (คั่นด้วยเว้นวรรค)"));
        EditText banned = field(bannedFor(genre), false);
        box.addView(banned);
        box.addView(hint("เปลี่ยนคำอัตโนมัติ: บรรทัดละคู่ คำเดิม=คำใหม่ (ใช้กับคำแปล Google ด้วย คำอย่าง คุณธรรม ขอบคุณ เส้นผม ข้าว จะไม่ถูกแตะ)"));
        EditText replace = field(replaceFor(genre), true);
        box.addView(replace);
        Button resetRules = new Button(this);
        resetRules.setText("คืนค่าเริ่มต้นของกฎคำแนวนี้");
        resetRules.setAllCaps(false);
        resetRules.setOnClickListener(v -> {
            banned.setText(curG.banned);
            replace.setText(curG.replace);
        });
        box.addView(resetRules);

        EditText gloss = null, notes = null;
        if (onSeries) {
            box.addView(label("เรื่องนี้: " + series));
            box.addView(label("ชื่อตัวละคร / คำเฉพาะ (บรรทัดละคำ เช่น Lin Feng = หลินเฟิง หรือ Senior Brother = ศิษย์พี่)"));
            gloss = field(prefs.getString("gloss:" + series, ""), true);
            box.addView(gloss);
            box.addView(label("สิ่งที่ AI จำเกี่ยวกับเรื่องนี้ (แก้ไขได้)"));
            notes = field(prefs.getString("notes:" + series, ""), true);
            box.addView(notes);
            Button clearNotes = new Button(this);
            clearNotes.setText("ล้างความจำของเรื่องนี้");
            clearNotes.setAllCaps(false);
            final EditText notesRef = notes;
            clearNotes.setOnClickListener(v -> notesRef.setText(""));
            box.addView(clearNotes);

            // ชื่อเฉพาะที่ AI เจอระหว่างแปล รอให้ผู้ใช้ยืนยัน
            JSONObject pend;
            try { pend = new JSONObject(prefs.getString("names:" + series, "{}")); } catch (Exception ex) { pend = new JSONObject(); }
            if (pend.length() > 0) {
                StringBuilder lines = new StringBuilder();
                java.util.Iterator<String> it = pend.keys();
                while (it.hasNext()) { String k = it.next(); lines.append(k).append(" = ").append(pend.optString(k)).append("\n"); }
                box.addView(label("AI เจอชื่อเฉพาะใหม่ " + pend.length() + " ชื่อ (แก้ได้หลังกดเพิ่ม)"));
                box.addView(hint(lines.toString().trim()));
                Button addNames = new Button(this);
                addNames.setText("เพิ่มทั้งหมดเข้ารายชื่อคำเฉพาะ");
                addNames.setAllCaps(false);
                final EditText glossRef = gloss;
                addNames.setOnClickListener(v -> {
                    String g = glossRef.getText().toString().trim();
                    glossRef.setText((g.isEmpty() ? "" : g + "\n") + lines.toString().trim());
                    namesTaken[0] = true;
                    v.setEnabled(false);
                });
                box.addView(addNames);
                Button skipNames = new Button(this);
                skipNames.setText("ไม่เอาชื่อพวกนี้");
                skipNames.setAllCaps(false);
                skipNames.setOnClickListener(v -> { namesTaken[0] = true; v.setEnabled(false); });
                box.addView(skipNames);
            }
        } else {
            box.addView(label("เปิดหน้าการ์ตูนก่อน แล้วกดปุ่มนี้อีกครั้ง เพื่อตั้งชื่อตัวละครของเรื่องนั้น"));
        }

        box.addView(label("ซิงก์กับ Google Sheet (ไม่บังคับ)"));
        box.addView(hint("ใช้ Apps Script ตัวเดียวกับตัวกลางดึงภาพของเว็บแอป (proxy/Code.gs) เก็บประวัติการอ่าน "
                + "รายชื่อคำเฉพาะ และความจำของ AI ไว้ในชีทของคุณ ใช้ร่วมกันได้ทุกเครื่องและเว็บแอป"));
        EditText syncUrl = field(prefs.getString("syncUrl", ""), false);
        syncUrl.setHint("https://script.google.com/macros/s/…/exec");
        syncUrl.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.addView(syncUrl);
        EditText syncKey = field(prefs.getString("syncKey", ""), false);
        syncKey.setHint("รหัสลับ (ถ้าตั้งไว้ในสคริปต์)");
        box.addView(syncKey);

        final EditText glossF = gloss, notesF = notes;
        AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle("แปลด้วย AI")
                .setView(sv)
                .setNegativeButton("ยกเลิก", null)
                .setPositiveButton("บันทึก", (d, w) -> {
                    stash.run();
                    SharedPreferences.Editor e = prefs.edit();
                    e.putBoolean("aiOn", on.isChecked());
                    e.putString("aiProvider", cur[0]);
                    e.putBoolean("aiFailover", failover.isChecked());
                    e.putString("keyExtra", extraKeysF.getText().toString().trim());
                    e.putBoolean("prefetch", prefetch.isChecked());
                    e.putBoolean("aiOcr", aiOcr.isChecked());
                    e.putInt("fontSize", fontSpin.getSelectedItemPosition());
                    e.putString("font", FONT_FAM_CODES[Math.max(0, Math.min(FONT_FAM_CODES.length - 1, fontFam.getSelectedItemPosition()))]);
                    e.putBoolean("fontBold", bold.isChecked());
                    e.putBoolean("outline", outline.isChecked());
                    e.putInt("ttsRate", rateVals[rateSpin.getSelectedItemPosition()]);
                    e.putString("ttsSource", CloudTts.SOURCES[srcSpin.getSelectedItemPosition()]);
                    e.putString("ttsKey", ttsKey.getText().toString().trim());
                    e.putString("ttsExtra", ttsExtra.getText().toString().trim());
                    e.putBoolean("mascotOn", mascotCb.isChecked());
                    e.putInt("mascotSize", mSizeSpin.getSelectedItemPosition());
                    e.putString("mascotCorner", mCornerSpin.getSelectedItemPosition() == 1 ? "left" : "right");
                    e.putString("syncUrl", syncUrl.getText().toString().trim());
                    e.putString("syncKey", syncKey.getText().toString().trim());
                    if (namesTaken[0]) e.remove("names:" + series);
                    for (String p : Ai.PROVIDERS) {
                        e.putString("key:" + p, keys.get(p));
                        e.putString("model:" + p, models.get(p));
                        e.putString("base:" + p, bases.get(p));
                    }
                    e.putString("aiStyle", Ai.STYLE_CODES[styleSpin.getSelectedItemPosition()]);
                    e.putString("banned:" + genre, banned.getText().toString().trim());
                    e.putString("replace:" + genre, replace.getText().toString().trim());
                    e.putString("customGuide", custom.getText().toString().trim());
                    if (glossF != null && notesF != null) {
                        String ng = glossF.getText().toString(), nn = notesF.getText().toString();
                        if (!ng.equals(prefs.getString("gloss:" + series, "")) || !nn.equals(prefs.getString("notes:" + series, "")))
                            e.putLong("seriesAt:" + series, System.currentTimeMillis());
                        e.putString("gloss:" + series, ng);
                        e.putString("notes:" + series, nn);
                    }
                    e.apply();
                    if (Sync.configured(prefs)) syncNow(true);
                    engine.resetPauses();
                    setOn(btnAi, aiReady());
                    retranslate();
                    showStatus(aiReady() ? "ใช้ " + Ai.providerName(cur[0]) + " แปล กำลังแปลใหม่…" : "ใช้ Google แปล");
                })
                .create();
        getKey.setOnClickListener(v -> {
            String u = Ai.keyPage(cur[0]);
            if (u == null) return;
            stash.run();
            dlg.dismiss();
            load(u);
        });
        dlg.show();
    }

    private void go(String input) {
        String t = input.trim();
        if (t.isEmpty()) return;
        String url;
        if (t.matches("(?i)^https?://.*")) url = t;
        else if (!t.contains(" ") && t.contains(".")) url = "https://" + t;
        else url = "https://www.google.com/search?q=" + Uri.encode(t);
        urlBar.clearFocus();
        InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(urlBar.getWindowToken(), 0);
        load(url);
    }

    private void load(String url) {
        web.loadUrl(url);
    }

    // ===================================================================
    // บันทึกเว็บ (บุ๊กมาร์ก) + หน้าแรก
    private JSONArray bookmarks() {
        try {
            return new JSONArray(prefs.getString("bookmarks", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private boolean isBookmarked(String url) {
        JSONArray b = bookmarks();
        for (int i = 0; i < b.length(); i++) if (url.equals(b.optJSONObject(i).optString("u"))) return true;
        return false;
    }

    private void toggleBookmark() {
        String url = web.getUrl();
        if (url == null || !url.startsWith("http")) return;
        JSONArray b = bookmarks(), nb = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < b.length(); i++) {
            JSONObject o = b.optJSONObject(i);
            if (url.equals(o.optString("u"))) removed = true; else nb.put(o);
        }
        if (!removed) {
            try {
                JSONObject o = new JSONObject();
                o.put("u", url);
                String title = web.getTitle();
                o.put("t", title == null || title.isEmpty() ? url : title);
                nb.put(o);
            } catch (Exception ignored) { }
        }
        prefs.edit().putString("bookmarks", nb.toString()).apply();
        btnStar.setText(removed ? "☆" : "★");
        Toast.makeText(this, removed ? "ลบออกจากที่บันทึกแล้ว" : "บันทึกเว็บนี้แล้ว (ดูได้ที่ปุ่ม ⌂)", Toast.LENGTH_SHORT).show();
    }

    // ===================================================================
    // อัปเดตแอป: ดูรุ่นล่าสุดใน GitHub Releases ของ repository ที่สร้างแอปนี้
    private String webAppUrl() {
        String repo = BuildConfig.REPO;
        int slash = repo.indexOf('/');
        if (slash <= 0) return null;
        return "https://" + repo.substring(0, slash).toLowerCase(java.util.Locale.US) + ".github.io/" + repo.substring(slash + 1) + "/";
    }

    private void checkUpdate(boolean manual) {
        final String repo = BuildConfig.REPO;
        if (repo == null || repo.isEmpty()) {
            if (manual) showStatus("แอปนี้ไม่ได้สร้างจาก GitHub จึงเช็กอัปเดตไม่ได้");
            return;
        }
        long now = System.currentTimeMillis();
        if (!manual && now - prefs.getLong("updChecked", 0) < 6 * 3600_000L) return;
        prefs.edit().putLong("updChecked", now).apply();
        if (manual) showStatus("กำลังเช็กอัปเดต…");
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://api.github.com/repos/" + repo + "/releases/latest").openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(15000);
                c.setRequestProperty("Accept", "application/vnd.github+json");
                int code = c.getResponseCode();
                if (code == 404) throw new IOException("ไม่พบ Releases (repository ต้องเป็น Public)");
                if (code != 200) throw new IOException("GitHub ตอบกลับ " + code);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                }
                JSONObject j = new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
                String digits = j.optString("tag_name", "").replaceAll("\\D", "");
                final int remote = digits.isEmpty() ? 0 : Integer.parseInt(digits);
                String apk = null;
                JSONArray assets = j.optJSONArray("assets");
                if (assets != null) for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.optJSONObject(i);
                    if (a != null && a.optString("name").endsWith(".apk")) apk = a.optString("browser_download_url");
                }
                final String url = apk != null ? apk : j.optString("html_url");
                ui.post(() -> {
                    if (remote > BuildConfig.BUILD_NO && (manual || remote != prefs.getInt("updSkip", -1))) showUpdate(remote, url);
                    else if (manual) showStatus("เป็นเวอร์ชันล่าสุดแล้ว (รุ่น " + BuildConfig.BUILD_NO + ")");
                });
            } catch (Exception e) {
                if (manual) ui.post(() -> showStatus("เช็กอัปเดตไม่ได้: " + e.getMessage()));
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private void showUpdate(int remote, String url) {
        new AlertDialog.Builder(this)
                .setTitle("มีเวอร์ชันใหม่ (รุ่น " + remote + ")")
                .setMessage("ตอนนี้ใช้รุ่น " + BuildConfig.BUILD_NO + "\n\nกด อัปเดต เพื่อดาวน์โหลด แล้วแตะไฟล์ที่โหลดเสร็จเพื่อติดตั้งทับ "
                        + "คีย์ AI และเว็บที่บันทึกไว้ไม่หาย")
                .setPositiveButton("อัปเดต", (d, w) -> openExternal(url))
                .setNeutralButton("ข้ามรุ่นนี้", (d, w) -> prefs.edit().putInt("updSkip", remote).apply())
                .setNegativeButton("ไว้ทีหลัง", null)
                .show();
    }

    private void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            load(url);
        }
    }

    // ===================================================================
    // ประวัติการอ่าน: จำตอนล่าสุดของแต่ละเรื่อง ไว้กด "อ่านต่อ" จากหน้าแรก
    private JSONArray history() {
        try {
            return new JSONArray(prefs.getString("history", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private void saveHistory(String url, String title) {
        if (url == null || !url.startsWith("http")) return;
        String k = Ai.seriesKey(url);
        JSONArray old = history(), nh = new JSONArray();
        try {
            JSONObject o = new JSONObject();
            o.put("k", k);
            o.put("u", url);
            o.put("t", title == null || title.trim().isEmpty() ? k : title.trim());
            o.put("at", System.currentTimeMillis());
            nh.put(o);
            for (int i = 0; i < old.length() && nh.length() < 20; i++) {
                JSONObject e = old.optJSONObject(i);
                if (e != null && !k.equals(e.optString("k"))) nh.put(e);
            }
        } catch (Exception ignored) { }
        prefs.edit().putString("history", nh.toString()).apply();
        Library.upsert(prefs, k, url, title, "reading");     // เพิ่มเข้าคลังอัตโนมัติเมื่อเริ่มอ่าน
        if (!url.equals(prefs.getString("lastCh", "")))      // นับจำนวนตอนที่เปิดอ่าน (ไม่นับซ้ำตอนเดิมติดกัน)
            prefs.edit().putString("lastCh", url).putInt("chaptersTotal", prefs.getInt("chaptersTotal", 0) + 1).apply();
    }

    private static String ago(long t) {
        long m = (System.currentTimeMillis() - t) / 60000;
        if (m < 1) return "เมื่อสักครู่";
        if (m < 60) return m + " นาทีที่แล้ว";
        if (m < 1440) return (m / 60) + " ชั่วโมงที่แล้ว";
        return (m / 1440) + " วันที่แล้ว";
    }

    private void handleAppLink(Uri u) {
        if ("clearhistory".equals(u.getHost())) { prefs.edit().remove("history").apply(); showHome(); return; }
        if ("home".equals(u.getHost())) { showHome(); return; }
        if ("aisettings".equals(u.getHost())) { openAiSettings(btnAiMain); return; }
        if ("backup".equals(u.getHost())) { startBackup(); return; }
        if ("restore".equals(u.getHost())) { startRestore(); return; }
        if ("lib".equals(u.getHost())) { libFilter = u.getQueryParameter("f"); showHome(); return; }
        if ("libset".equals(u.getHost())) {
            Library.setStatus(prefs, u.getQueryParameter("k"), u.getQueryParameter("s"));
            showHome();
            return;
        }
        if ("libdel".equals(u.getHost())) { Library.remove(prefs, u.getQueryParameter("k")); showHome(); return; }
        if ("retry".equals(u.getHost())) { String r = u.getQueryParameter("u"); if (r != null) load(r); return; }
        if ("chrome".equals(u.getHost())) { String r = u.getQueryParameter("u"); if (r != null) openExternal(r); return; }
        if ("sync".equals(u.getHost())) { syncNow(true); return; }
        if ("offline".equals(u.getHost())) { openOffline(u.getQueryParameter("id")); return; }
        if ("deloffline".equals(u.getHost())) {
            java.io.File d = Offline.dir(this, u.getQueryParameter("id"));
            if (d != null) Offline.delete(d);
            showHome();
            return;
        }
        if ("forget".equals(u.getHost())) {
            String k = u.getQueryParameter("k");
            JSONArray old = history(), nh = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject e = old.optJSONObject(i);
                if (e != null && !e.optString("k").equals(k)) nh.put(e);
            }
            prefs.edit().putString("history", nh.toString()).apply();
            showHome();
            return;
        }
        if ("update".equals(u.getHost())) { checkUpdate(true); return; }
        if ("webapp".equals(u.getHost())) { String w = webAppUrl(); if (w != null) openExternal(w); return; }
        if ("remove".equals(u.getHost())) {
            String target = u.getQueryParameter("u");
            JSONArray b = bookmarks(), nb = new JSONArray();
            for (int i = 0; i < b.length(); i++) {
                JSONObject o = b.optJSONObject(i);
                if (!o.optString("u").equals(target)) nb.put(o);
            }
            prefs.edit().putString("bookmarks", nb.toString()).apply();
            showHome();
        }
    }

    private static String esc(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }

    private void showHome() {
        boolean mascot = prefs.getBoolean("mascotOn", true);
        int msz = prefs.getInt("mascotSize", 1);
        int mW = msz == 0 ? 90 : msz == 2 ? 128 : 108;          // ขนาดน้องมาสคอต
        boolean mLeft = "left".equals(prefs.getString("mascotCorner", "right"));
        String mSide = mLeft ? "left" : "right", mOpp = mLeft ? "right" : "left";
        StringBuilder h = new StringBuilder();
        h.append("<!doctype html><html><head><meta charset='utf-8'>")
         .append("<meta name='viewport' content='width=device-width,initial-scale=1'>")
         .append("<style>")
         .append("*{box-sizing:border-box}")
         .append("body{font-family:sans-serif;margin:0;padding:16px 16px 160px;color:#f3e3e8;")
         .append("background:#0e0a0f;background-image:radial-gradient(120% 60% at 50% -10%,#3a0d1c 0%,#1a0a12 45%,#0c0709 100%);min-height:100vh}")
         .append("a{color:#ff9fb0}")
         .append(".logo{font-size:26px;font-weight:800;letter-spacing:.5px;margin:2px 0 0}")
         .append(".logo b{color:#ff2f4d}")
         .append(".tag{color:#caa7b2;margin:2px 0 14px;font-size:14px}")
         .append("h3{margin:20px 0 8px;color:#ff6b84;font-size:16px}")
         .append(".card{background:rgba(32,16,23,.72);border:1px solid rgba(224,46,78,.35);border-radius:16px;")
         .append("box-shadow:0 2px 14px rgba(0,0,0,.45),inset 0 0 20px rgba(224,46,78,.06)}")
         .append(".bm{display:flex;align-items:center;padding:12px;margin:8px 0}")
         .append(".bm a{flex:1;color:#f3e3e8;text-decoration:none;font-weight:600;overflow:hidden;text-overflow:ellipsis}")
         .append(".bm small{display:block;color:#a98a95;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}")
         .append(".del{color:#ff5a74;text-decoration:none;padding:4px 8px;font-size:13px}")
         .append(".stats{display:flex;gap:10px;margin:10px 0}")
         .append(".stat{flex:1;text-align:center;padding:14px 6px}")
         .append(".stat .n{font-size:24px;font-weight:800;color:#ff2f4d}")
         .append(".stat .l{font-size:12px;color:#b89aa3;margin-top:2px}")
         .append(".feat{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}")
         .append(".feat a{flex:1 1 28%;min-width:96px;text-align:center;padding:12px 6px;text-decoration:none;color:#f3e3e8;font-size:13px}")
         .append(".feat a .i{font-size:20px;display:block;margin-bottom:4px}")
         .append(".prog{height:7px;background:rgba(255,255,255,.12);border-radius:5px;overflow:hidden;margin:7px 0 2px}")
         .append(".prog>i{display:block;height:100%;background:linear-gradient(90deg,#ff2f4d,#ff6b84)}")
         .append(".chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}")
         .append(".chip{background:rgba(224,46,78,.14);color:#ff9fb0;text-decoration:none;padding:5px 12px;border-radius:16px;font-size:13px;border:1px solid rgba(224,46,78,.3)}")
         .append(".chip.on{background:#e0213a;color:#fff;border-color:#e0213a}")
         .append(".acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}")
         .append(".acts a{font-size:12px;color:#ff9fb0;text-decoration:none;background:rgba(224,46,78,.12);padding:3px 8px;border-radius:10px}")
         .append(".acts a.d{color:#ff6a6a;background:rgba(255,80,80,.14)}")
         .append(".st{display:inline-block;font-size:11px;color:#fff;background:rgba(224,46,78,.55);border-radius:8px;padding:1px 7px;margin-left:6px;vertical-align:middle}")
         .append(".pct{color:#ff6b84;font-weight:600}")
         .append(".tip{padding:12px 16px;margin-top:16px}.tip li{margin:6px 0;color:#cdb4bc}.tip b{color:#ff9fb0}")
         .append(".tsec{padding:10px 14px 12px}")
         .append(".tbl{width:100%;border-collapse:collapse;font-size:13px}")
         .append(".tbl th{text-align:left;color:#ff6b84;font-weight:700;padding:7px 6px;border-bottom:1px solid rgba(224,46,78,.32)}")
         .append(".tbl td{padding:9px 6px;border-bottom:1px solid rgba(224,46,78,.14);color:#e8d3da;vertical-align:top}")
         .append(".tbl tr:last-child td{border-bottom:0}")
         .append(".tbl a{color:#ff9fb0}")
         .append(".badge{display:inline-block;background:#e0213a;color:#fff;font-size:10px;padding:1px 6px;border-radius:7px;margin-left:4px;vertical-align:middle}")
         .append(".note{color:#caa7b2;font-size:12px;margin-bottom:8px;line-height:1.4}")
         .append(".foot{text-align:center;color:#8d7580;font-size:13px;margin-top:18px}")
         .append(".hero{position:relative;margin:4px 0 16px;border:1px solid #b96a70;border-radius:24px;overflow:hidden;")
         .append("background:radial-gradient(circle at 15% 10%,#a61743,#190a13 70%);box-shadow:0 0 28px #d7194540}")
         .append(".hero .art{height:260px;background-size:cover;background-position:center 44%;")
         .append("-webkit-mask-image:linear-gradient(#000 78%,transparent);mask-image:linear-gradient(#000 78%,transparent)}")
         .append(".hero .ttl{text-align:center;margin-top:-38px;position:relative;padding:0 12px 18px}")
         .append(".logo{font:italic 700 42px Georgia,'Times New Roman',serif;text-shadow:0 0 18px #ff2858;margin:0;letter-spacing:0}")
         .append(".logo b{color:#ff2858;font-weight:700}")
         .append(".tag{letter-spacing:1px;color:#eeb5b9;margin:4px 0 0;font-size:14px}")
         .append(".card{background:linear-gradient(145deg,#30121f,#130b12 65%);border:1px solid #ad6570;")
         .append("box-shadow:inset 0 0 0 3px #190b14,0 8px 22px #0006}")
         .append("h3{color:#ffc0ca;font-size:17px}")
         .append(".feat{padding:10px;margin-top:24px}")
         .append(".feat a{border:1px solid #94445a;border-radius:12px;background:#1b1019;font-weight:600}")
         .append(".feat a:active{background:#790b2b;box-shadow:0 0 14px #ed174b66}")
         .append(".stat .n{text-shadow:0 0 12px #ff285899}")
         .append(".chip.on{background:linear-gradient(#ff335c,#970021);border-color:#ff9da7;box-shadow:0 0 12px #ed174b66}")
         .append(".badge{background:linear-gradient(#ff335c,#970021)}")
         .append(".ic{width:26px;height:26px;fill:none;stroke:#ff2858;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;")
         .append("filter:drop-shadow(0 0 5px #ff285899)}")
         .append("h3 .ic{width:19px;height:19px;vertical-align:-3px;margin-right:7px}")
         .append("h3{display:flex;align-items:center;margin:24px 0 10px;letter-spacing:.3px}")
         .append("h3:after{content:'';flex:1;height:1px;margin-left:10px;background:linear-gradient(90deg,#ad657088,transparent)}")
         .append(".feat a .i{display:flex;justify-content:center;margin-bottom:7px}")
         .append(".stats,.feat,.tsec,.tip{position:relative}")
         .append(".stats:before,.feat:before,.tsec:before,.tip:before,.stats:after,.feat:after,.tsec:after,.tip:after{content:'\\2766';position:absolute;color:#e68c91;font-size:21px;pointer-events:none}")
         .append(".stats:before,.feat:before,.tsec:before,.tip:before{top:-12px;left:10px}")
         .append(".stats:after,.feat:after,.tsec:after,.tip:after{bottom:-12px;right:10px;transform:rotate(180deg)}")
         .append(".stat+.stat{border-left:1px solid rgba(224,46,78,.22)}")
         .append(".ed{letter-spacing:3px;font-size:11px;color:#eeb5b9;opacity:.85;margin-bottom:6px}")
         .append(".hero:after{content:'';position:absolute;inset:0;border-radius:24px;box-shadow:inset 0 0 0 3px #190b14;pointer-events:none}")
         .append("#mwrap{position:fixed;" + mSide + ":6px;bottom:6px;width:" + mW + "px;z-index:60;animation:br 3.2s ease-in-out infinite}")
         .append("@keyframes br{50%{transform:translateY(-5px)}}")
         .append("#mascot{width:100%;display:block;cursor:pointer;filter:drop-shadow(0 6px 14px #000b);transition:transform .35s ease,opacity .35s;transform-origin:bottom " + mSide + "}")
         .append("#mascot.tuck{transform:scale(.52);opacity:.92}")
         .append("#mascot.bo{animation:bo .5s ease}@keyframes bo{50%{transform:translateY(-16px)}}")
         .append("#mclose{position:absolute;top:-4px;" + mOpp + ":-4px;width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;border:1px solid rgba(255,255,255,.55);font:13px/20px sans-serif;text-align:center;cursor:pointer;display:none;z-index:2}")
         .append("#bubble{position:absolute;" + mSide + ":0;bottom:calc(100% + 8px);width:min(210px,74vw);text-align:left;line-height:1.35;background:rgba(22,13,18,.92);")
         .append("border:2px solid rgba(255,255,255,.92);color:#fff;border-radius:16px;padding:9px 12px;font-size:13px;")
         .append("box-shadow:0 0 12px rgba(255,255,255,.55),0 0 4px #fff,0 3px 10px #000a}")
         .append(".heart{position:absolute;" + mSide + ":30px;bottom:66px;color:#ff5c7c;pointer-events:none;font-size:20px;animation:fh .8s forwards}")
         .append("@keyframes fh{to{transform:translateY(-70px) scale(1.6);opacity:0}}")
         .append("@media(prefers-reduced-motion:reduce){#mwrap,#mascot{animation:none}}")
         .append("</style></head><body>")
         .append("<div class='hero'><div class='art' style=\"background-image:url(").append(assetDataUri("hero.webp", "image/webp")).append(")\"></div>")
         .append("<div class='ttl'><div class='ed'>✦ BLOOD MOON EDITION ✦</div><div class='logo'>Manga<b>Thai</b></div>")
         .append("<div class='tag'>อ่าน ✦ แปล ✦ จัดเก็บ ✦ ครบในที่เดียว</div></div></div>");

        // สถิติจริงของผู้ใช้
        h.append("<div class='card stats' id='stats'>")
         .append("<div class='stat'><div class='n'>").append(Library.all(prefs).length()).append("</div><div class='l'>เรื่องในคลัง</div></div>")
         .append("<div class='stat'><div class='n'>").append(prefs.getInt("chaptersTotal", 0)).append("</div><div class='l'>ตอนที่อ่าน</div></div>")
         .append("<div class='stat'><div class='n'>").append(prefs.getInt("imgTotal", 0)).append("</div><div class='l'>แปลสะสม (ภาพ)</div></div>")
         .append("</div>");

        // ปุ่มลัดฟีเจอร์ (เฉพาะที่ใช้งานได้จริง)
        h.append("<div class='card feat'>")
         .append("<a href='mtt://aisettings'><span class='i'>").append(ic("cpu")).append("</span>ตั้งค่า AI</a>")
         .append("<a href='#stats'><span class='i'>").append(ic("bars")).append("</span>สถิติการอ่าน</a>")
         .append("<a href='mtt://backup'><span class='i'>").append(ic("save")).append("</span>สำรองข้อมูล</a>")
         .append("<a href='mtt://restore'><span class='i'>").append(ic("undo")).append("</span>กู้คืน</a>");
        if (webAppUrl() != null) h.append("<a href='mtt://webapp'><span class='i'>").append(ic("book")).append("</span>คู่มือ / เว็บแอป</a>");
        if (Sync.configured(prefs)) h.append("<a href='mtt://sync'><span class='i'>").append(ic("sync")).append("</span>ซิงค์</a>");
        h.append("</div>");

        JSONArray hist = history();
        if (hist.length() > 0) {
            h.append("<h3>").append(ic("play")).append("อ่านต่อ</h3>");
            for (int i = 0; i < hist.length() && i < 10; i++) {
                JSONObject o = hist.optJSONObject(i);
                if (o == null) continue;
                String pu = o.optString("u");
                double fr = 0;
                try { fr = Double.parseDouble(prefs.getString("prog:" + pu, "0")); } catch (Exception ignored) { }
                h.append("<div class='card bm'><div style='flex:1;overflow:hidden'><a href=\"").append(esc(pu)).append("\" style='text-decoration:none;color:#f3e3e8;font-weight:600'>")
                 .append(esc(o.optString("t")))
                 .append("<small>").append(esc(ago(o.optLong("at"))));
                if (fr >= 0.03 && fr < 0.97) h.append(" · <span class='pct'>อ่านค้าง ").append((int) Math.round(fr * 100)).append("%</span>");
                h.append("</small>");
                if (fr >= 0.03 && fr < 0.97) h.append("<div class='prog'><i style='width:").append((int) Math.round(fr * 100)).append("%'></i></div>");
                h.append("</a></div><a class='del' href=\"mtt://forget?k=").append(esc(Uri.encode(o.optString("k")))).append("\">✕</a></div>");
            }
        }

        // 📚 คลังของฉัน
        java.util.List<JSONObject> lib = Library.list(prefs, libFilter);
        if (Library.all(prefs).length() > 0) {
            h.append("<h3>").append(ic("shelf")).append("คลังของฉัน</h3><div class='chips'>");
            String[] fc = {"", "reading", "fav", "hold", "finished"};
            String[] fn = {"ทั้งหมด", "กำลังอ่าน", "โปรด", "พักไว้", "อ่านจบ"};
            for (int i = 0; i < fc.length; i++) {
                boolean on = fc[i].equals(libFilter == null ? "" : libFilter);
                h.append("<a class='chip").append(on ? " on" : "").append("' href=\"mtt://lib?f=").append(fc[i]).append("\">").append(fn[i]).append("</a>");
            }
            h.append("</div>");
            for (JSONObject o : lib) {
                String ku = Uri.encode(o.optString("k"));
                h.append("<div class='card bm'><div style='flex:1;overflow:hidden'><a href=\"").append(esc(o.optString("u"))).append("\" style='font-weight:600;color:#f3e3e8;text-decoration:none'>")
                 .append(esc(o.optString("t"))).append("<span class='st'>").append(Library.label(o.optString("status"))).append("</span></a>")
                 .append("<div class='acts'>");
                String[] ss = {"reading", "fav", "hold", "finished"};
                String[] sl = {"กำลังอ่าน", "โปรด", "พักไว้", "อ่านจบ"};
                for (int i = 0; i < ss.length; i++) {
                    if (ss[i].equals(o.optString("status"))) continue;
                    h.append("<a href=\"mtt://libset?k=").append(esc(ku)).append("&s=").append(ss[i]).append("\">").append(sl[i]).append("</a>");
                }
                h.append("<a class='d' href=\"mtt://libdel?k=").append(esc(ku)).append("\">ลบ</a></div></div></div>");
            }
        }

        java.util.List<JSONObject> offl = Offline.list(this);
        if (!offl.isEmpty()) {
            h.append("<h3>").append(ic("disk")).append("อ่านออฟไลน์</h3>");
            for (JSONObject o : offl) {
                h.append("<div class='card bm'><a href=\"mtt://offline?id=").append(esc(o.optString("id"))).append("\" style='text-decoration:none;color:#f3e3e8'>")
                 .append(esc(o.optString("title", "ไม่มีชื่อ")))
                 .append("<small>").append(o.optInt("n")).append(" ภาพ · ").append(o.optDouble("mb")).append(" MB · ")
                 .append(esc(ago(o.optLong("at")))).append("</small></a>")
                 .append("<a class='del' href=\"mtt://deloffline?id=").append(esc(o.optString("id"))).append("\">✕</a></div>");
            }
        }

        JSONArray b = bookmarks();
        if (b.length() > 0) {
            h.append("<h3>").append(ic("star")).append("เว็บที่บันทึกไว้</h3>");
            for (int i = b.length() - 1; i >= 0; i--) {
                JSONObject o = b.optJSONObject(i);
                String u2 = o.optString("u"), t = o.optString("t");
                h.append("<div class='card bm'><a href=\"").append(esc(u2)).append("\" style='text-decoration:none;color:#f3e3e8'>").append(esc(t))
                 .append("<small>").append(esc(u2)).append("</small></a>")
                 .append("<a class='del' href=\"mtt://remove?u=").append(esc(Uri.encode(u2))).append("\">✕</a></div>");
            }
        }

        // 🔑 สมัครคีย์ AI ได้ที่ไหน
        h.append("<h3>").append(ic("key")).append("สมัครคีย์ AI ได้ที่ไหน</h3>")
         .append("<div class='card tsec'><table class='tbl'>")
         .append("<tr><th>ค่าย</th><th>สมัครคีย์</th><th>หมายเหตุ</th></tr>")
         .append("<tr><td>Claude<span class='badge'>แนะนำ</span></td><td><a href='https://console.anthropic.com/settings/keys'>console.anthropic.com</a></td><td>สำนวนสวยที่สุด</td></tr>")
         .append("<tr><td>Gemini</td><td><a href='https://aistudio.google.com/apikey'>aistudio.google.com</a></td><td>มีโควตาฟรี ไม่ต้องใช้บัตร</td></tr>")
         .append("<tr><td>GPT</td><td><a href='https://platform.openai.com/api-keys'>platform.openai.com</a></td><td>จ่ายตามที่ใช้</td></tr>")
         .append("<tr><td>OpenRouter</td><td><a href='https://openrouter.ai/keys'>openrouter.ai</a></td><td>คีย์เดียวหลายค่าย บางรุ่นฟรี</td></tr>")
         .append("</table></div>");

        // 💰 ค่าใช้จ่ายโดยประมาณ (คำนวณจากโทเคน)
        h.append("<h3>").append(ic("coin")).append("ค่าใช้จ่ายโดยประมาณ (ต่อ 1 ตอน)</h3>")
         .append("<div class='card tsec'>")
         .append("<div class='note'>คิดจาก 1 ตอน = 150 ภาพ ราว 100 กล่องข้อความ · ราคาประมาณ ดูตัวเลขล่าสุดและวิธีประหยัดในคู่มือ (เว็บแอป)</div>")
         .append("<table class='tbl'>")
         .append("<tr><th>รุ่น</th><th>ต่อตอน</th></tr>")
         .append("<tr><td>Claude Haiku 5.5<span class='badge'>ถูกสุด</span></td><td>~฿1.3</td></tr>")
         .append("<tr><td>DeepSeek</td><td>~฿2.5</td></tr>")
         .append("<tr><td>Gemini Flash-Lite</td><td>~฿4.2</td></tr>")
         .append("<tr><td>GPT-5.4 mini</td><td>~฿12</td></tr>")
         .append("<tr><td>Gemini 3.5 Flash</td><td>~฿19</td></tr>")
         .append("<tr><td>Claude Sonnet 5.5</td><td>~฿27</td></tr>")
         .append("<tr><td>Gemini / Groq / OpenRouter (โควตาฟรี)</td><td>ฟรี (จำกัดต่อวัน)</td></tr>")
         .append("</table></div>");

        h.append("<div class='card tip'><b>วิธีใช้</b><ul>")
         .append("<li>พิมพ์ชื่อเว็บการ์ตูนด้านบน เข้าตอนที่อ่าน แล้วกด <b>⚡ แปลทั้งตอน</b> หรือ <b>📖 โหมดอ่าน</b></li>")
         .append("<li>ในโหมดอ่านมี ▶ เลื่อนอัตโนมัติ · 🔊 อ่านออกเสียง · 💾 เก็บไว้อ่านออฟไลน์</li>")
         .append("<li><b>กดค้าง</b>ที่กล่องคำแปล เพื่อแก้คำแปลเอง หรือเพิ่มชื่อตัวละคร</li>")
         .append("<li><b>AI ⚙</b>: ใส่คีย์ AI เลือกแนวเรื่อง และเปิด 🔒 บังคับสำนวนได้</li>")
         .append("</ul></div>")
         .append("<div class='foot'>MangaThai รุ่น ").append(BuildConfig.BUILD_NO)
         .append(" · <a href='mtt://update'>เช็กอัปเดต</a><br>").append(esc(usageText()))
         .append("<br>จัดทำโดย Suphason.w</div>");

        if (mascot) {
            h.append("<div id='mwrap'><div id='mclose'>\u2715</div><div id='bubble'></div><img id='mascot' alt=''></div>")
             .append("<script>(function(){var A=window.MTTAndroid;if(!A||!A.getSticker)return;")
             .append("var M={welcome:[1,7,27],idle:[11,16,19],sleep:[9,22,40]};")
             .append("var msg=['\u0e2d\u0e48\u0e32\u0e19\u0e2a\u0e19\u0e38\u0e01\u0e19\u0e30\u0e04\u0e30 \u2665','\u0e27\u0e31\u0e19\u0e19\u0e35\u0e49\u0e2d\u0e48\u0e32\u0e19\u0e2d\u0e30\u0e44\u0e23\u0e14\u0e35\u0e19\u0e49\u0e32~','\u0e21\u0e35\u0e40\u0e23\u0e37\u0e48\u0e2d\u0e07\u0e43\u0e2b\u0e21\u0e48\u0e21\u0e32\u0e2d\u0e48\u0e32\u0e19\u0e01\u0e31\u0e19\u0e40\u0e16\u0e2d\u0e30!','\u0e2a\u0e39\u0e49\u0e46 \u0e19\u0e30\u0e04\u0e30 \u2665','\u0e41\u0e1b\u0e25\u0e43\u0e2b\u0e49\u0e40\u0e1e\u0e25\u0e34\u0e19\u0e46 \u0e40\u0e25\u0e22\u0e04\u0e48\u0e30'];")
             .append("var img=document.getElementById('mascot'),bub=document.getElementById('bubble'),wrap=document.getElementById('mwrap'),cl=document.getElementById('mclose');")
             .append("function pk(a){return a[Math.floor(Math.random()*a.length)]}")
             .append("function show(n){var d=A.getSticker(n);if(d)img.src=d}")
             // หุบตัวเล็กไปมุมจอ ไม่ให้บังข้อความ
             .append("function tuck(){img.classList.add('tuck');bub.style.display='none';cl.style.display='none'}")
             .append("function wake(st,t){img.classList.remove('tuck');show(pk(M[st]||M.idle));if(t){bub.textContent=t;bub.style.display='block'}else bub.style.display='none';cl.style.display='block'}")
             .append("wake('welcome','\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35\u0e04\u0e48\u0e30! \u0e21\u0e35\u0e2d\u0e30\u0e44\u0e23\u0e43\u0e2b\u0e49\u0e0a\u0e48\u0e27\u0e22\u0e44\u0e2b\u0e21\u0e04\u0e30 \u2665');")
             .append("var tuckT=setTimeout(tuck,5000),sleepT;")
             .append("function rs(){clearTimeout(sleepT);sleepT=setTimeout(function(){show(pk(M.sleep));tuck()},60000)}rs();")
             // \u0e25\u0e32\u0e01\u0e02\u0e22\u0e31\u0e1a\u0e19\u0e49\u0e2d\u0e07\u0e44\u0e1b\u0e44\u0e27\u0e49\u0e15\u0e23\u0e07\u0e44\u0e2b\u0e19\u0e01\u0e47\u0e44\u0e14\u0e49 (\u0e08\u0e33\u0e15\u0e33\u0e41\u0e2b\u0e19\u0e48\u0e07\u0e44\u0e27\u0e49)
             .append("var DR=false,sx,sy,ox,oy,mv=false;")
             .append("try{var sp=localStorage.getItem('mttMasPos');if(sp){var a=sp.split('|');wrap.style.left=a[0];wrap.style.top=a[1];wrap.style.right='auto';wrap.style.bottom='auto';wrap.style.animation='none'}}catch(e){}")
             .append("function gp(e){var t=e.touches?e.touches[0]:e;return[t.clientX,t.clientY]}")
             .append("img.addEventListener('pointerdown',function(e){DR=true;mv=false;var p=gp(e);sx=p[0];sy=p[1];var r=wrap.getBoundingClientRect();ox=r.left;oy=r.top});")
             .append("document.addEventListener('pointermove',function(e){if(!DR)return;var p=gp(e),dx=p[0]-sx,dy=p[1]-sy;if(!mv&&Math.abs(dx)+Math.abs(dy)<7)return;mv=true;wrap.style.animation='none';var nx=Math.max(0,Math.min(innerWidth-wrap.offsetWidth,ox+dx)),ny=Math.max(0,Math.min(innerHeight-wrap.offsetHeight,oy+dy));wrap.style.left=nx+'px';wrap.style.top=ny+'px';wrap.style.right='auto';wrap.style.bottom='auto'});")
             .append("document.addEventListener('pointerup',function(){if(DR&&mv){try{localStorage.setItem('mttMasPos',wrap.style.left+'|'+wrap.style.top)}catch(e){}}DR=false});")
             .append("img.addEventListener('click',function(){if(mv){mv=false;return;}clearTimeout(tuckT);var tk=img.classList.contains('tuck');wake('idle',tk?null:pk(msg));if(tk)wake('idle','\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35\u0e04\u0e48\u0e30 \u2665');")
             .append("img.classList.remove('bo');void img.offsetWidth;img.classList.add('bo');")
             .append("var p=document.createElement('span');p.className='heart';p.textContent='\u2665';wrap.appendChild(p);setTimeout(function(){p.remove()},800);")
             .append("rs();tuckT=setTimeout(tuck,4000)});")
             .append("cl.addEventListener('click',function(e){e.stopPropagation();wrap.style.display='none'});")
             .append("})();</script>");
        }
        h.append("</body></html>");
        web.loadDataWithBaseURL(null, h.toString(), "text/html", "UTF-8", null);
        urlBar.setText("");
    }

    /** ไอคอนเส้นสีแดง (SVG) ใช้แทนอีโมจิในหน้าแรก ให้เข้าธีมดำ-แดง */
    private static String ic(String name) {
        String d;
        switch (name) {
            case "cpu": d = "<rect x='4' y='4' width='16' height='16' rx='2'/><rect x='9' y='9' width='6' height='6'/><path d='M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3'/>"; break;
            case "bars": d = "<path d='M12 20V10M18 20V4M6 20v-6'/>"; break;
            case "save": d = "<path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3'/>"; break;
            case "undo": d = "<path d='M1 4v6h6'/><path d='M3.51 15a9 9 0 1 0 2.13-9.36L1 10'/>"; break;
            case "book": d = "<path d='M4 19.5A2.5 2.5 0 0 1 6.5 17H20'/><path d='M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'/>"; break;
            case "sync": d = "<path d='M23 4v6h-6M1 20v-6h6'/><path d='M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15'/>"; break;
            case "play": d = "<circle cx='12' cy='12' r='10'/><path d='M10 8l6 4-6 4z'/>"; break;
            case "shelf": d = "<path d='M21 8v13H3V8M1 3h22v5H1zM10 12h4'/>"; break;
            case "disk": d = "<path d='M22 12H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'/><path d='M6 16h.01M10 16h.01'/>"; break;
            case "star": d = "<polygon points='12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2'/>"; break;
            case "key": d = "<circle cx='7.5' cy='15.5' r='4.5'/><path d='M10.7 12.3L21 2M16 7l3 3M14 9l2 2'/>"; break;
            case "coin": d = "<circle cx='12' cy='12' r='10'/><path d='M15 9.5c0-1.4-1.3-2.5-3-2.5s-3 1.1-3 2.5 1.3 2.2 3 2.5 3 1.1 3 2.5-1.3 2.5-3 2.5-3-1.1-3-2.5M12 5v2M12 17v2'/>"; break;
            default: d = ""; break;
        }
        return "<svg class='ic' viewBox='0 0 24 24'>" + d + "</svg>";
    }

    /** อ่านไฟล์รูปใน assets เป็น data URI (ใช้ใส่ภาพหัวหน้าแรก) */
    private String assetDataUri(String name, String mime) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int r;
            while ((r = in.read(b)) != -1) o.write(b, 0, r);
            return "data:" + mime + ";base64," + android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return "";
        }
    }

    // ===================================================================
    // ส่งผลกลับให้หน้าเว็บ (Engine.Callback)
    @Override
    public String currentLang() {
        return lang;
    }

    @Override
    public Ai.Config aiConfig(String pageUrl) {
        if (!aiReady()) return null;
        Ai.Config c = new Ai.Config();
        String primary = primaryProvider();
        java.util.List<String> order = new java.util.ArrayList<>();
        order.add(primary);
        if (prefs.getBoolean("aiFailover", true)) for (String p : Ai.PROVIDERS) if (!p.equals(primary)) order.add(p);
        java.util.List<Ai.Endpoint> eps = new java.util.ArrayList<>();
        for (String p : order) {
            if (!usable(p)) continue;
            Ai.Endpoint e = new Ai.Endpoint(p, prefs.getString("key:" + p, ""),
                    prefs.getString("model:" + p, ""), prefs.getString("base:" + p, ""));
            eps.add(e);
            // Gemini: ถ้ารุ่นหลักโควต้าหมด ลองรุ่นเบาของ Gemini ก่อนไปค่ายอื่น
            if (p.equals("gemini") && !e.model.equals(Ai.GEMINI_LITE))
                eps.add(new Ai.Endpoint(p, e.key, Ai.GEMINI_LITE, ""));
        }
        for (String[] x : extraKeys()) {
            boolean own = !x[2].isEmpty();   // ระบุรุ่นเฉพาะคีย์นี้
            Ai.Endpoint e = new Ai.Endpoint(x[0], x[1], own ? x[2] : prefs.getString("model:" + x[0], ""), prefs.getString("base:" + x[0], ""));
            eps.add(e);
            if (!own && x[0].equals("gemini") && !e.model.equals(Ai.GEMINI_LITE))
                eps.add(new Ai.Endpoint(x[0], x[1], Ai.GEMINI_LITE, ""));
        }
        c.endpoints = Ai.dedupe(eps);
        if (c.endpoints.isEmpty()) return null;
        c.genre = genre;
        c.style = prefs.getString("aiStyle", "natural");
        c.seriesKey = Ai.seriesKey(pageUrl);
        c.glossary = prefs.getString("gloss:" + c.seriesKey, "");
        c.notes = prefs.getString("notes:" + c.seriesKey, "");
        c.strict = strict();
        c.banned = bannedFor(genre);
        c.replace = replaceFor(genre);
        c.customGuide = prefs.getString("customGuide", "");
        c.aiOcr = prefs.getBoolean("aiOcr", false);
        return c;
    }

    @Override
    public String replaceRules() {
        return strict() ? replaceFor(genre) : null;
    }

    @Override
    public String cacheTag() {
        String strict = strict() ? "-s" + Integer.toHexString((bannedFor(genre) + replaceFor(genre)).hashCode()) : "";
        if (genre.equals("custom")) strict += "-c" + Integer.toHexString(prefs.getString("customGuide", "").hashCode());
        if (!aiReady()) return "v2-google" + strict;
        String p = primaryProvider();
        return "v2-ai-" + p + "-" + prefs.getString("model:" + p, "") + "-" + genre + "-"
                + prefs.getString("aiStyle", "natural") + strict;
    }

    @Override
    public void saveNotes(String seriesKey, String notes) {
        prefs.edit().putString("notes:" + seriesKey, notes).putLong("seriesAt:" + seriesKey, System.currentTimeMillis()).apply();
    }

    @Override
    public synchronized void count(String what) {
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        JSONObject u;
        try { u = new JSONObject(prefs.getString("usage", "{}")); } catch (Exception e) { u = new JSONObject(); }
        try {
            if (!today.equals(u.optString("d"))) { u = new JSONObject(); u.put("d", today); }
            u.put(what, u.optInt(what, 0) + 1);
        } catch (Exception ignored) { }
        SharedPreferences.Editor ed = prefs.edit().putString("usage", u.toString());
        if ("img".equals(what)) ed.putInt("imgTotal", prefs.getInt("imgTotal", 0) + 1);   // แปลสะสมตลอดกาล
        ed.apply();
    }

    @Override
    public synchronized void countTokens(String key, long in, long out) {
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        JSONObject u;
        try { u = new JSONObject(prefs.getString("usage", "{}")); } catch (Exception e) { u = new JSONObject(); }
        try {
            if (!today.equals(u.optString("d"))) { u = new JSONObject(); u.put("d", today); }
            u.put("ti:" + key, u.optLong("ti:" + key, 0) + in);
            u.put("to:" + key, u.optLong("to:" + key, 0) + out);
        } catch (Exception ignored) { }
        prefs.edit().putString("usage", u.toString()).apply();
    }

    /** สรุปการใช้งานวันนี้ */
    private String usageText() {
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        JSONObject u;
        try { u = new JSONObject(prefs.getString("usage", "{}")); } catch (Exception e) { u = new JSONObject(); }
        if (!today.equals(u.optString("d"))) return "วันนี้ยังไม่ได้แปล";
        StringBuilder sb = new StringBuilder("วันนี้แปลแล้ว " + u.optInt("img") + " ภาพ");
        for (String p : Ai.PROVIDERS) {
            int n = u.optInt("ai:" + p);
            if (n > 0) {
                String name = Ai.providerName(p);
                int cut = name.indexOf(" (");
                sb.append(" · ").append(cut > 0 ? name.substring(0, cut) : name).append(" ").append(n).append(" ครั้ง");
            }
        }
        if (u.optInt("google") > 0) sb.append(" · Google แปล ").append(u.optInt("google")).append(" ภาพ");
        long tin = 0, tout = 0;
        for (java.util.Iterator<String> it = u.keys(); it.hasNext(); ) {
            String k = it.next();
            if (k.startsWith("ti:")) tin += u.optLong(k);
            else if (k.startsWith("to:")) tout += u.optLong(k);
        }
        if (tin + tout > 0) sb.append(" · โทเคนจริง เข้า ").append(String.format(java.util.Locale.US, "%,d", tin)).append(" ออก ").append(String.format(java.util.Locale.US, "%,d", tout));
        return sb.toString();
    }

    @Override
    public synchronized void suggestNames(String seriesKey, java.util.List<String[]> names) {
        String gloss = prefs.getString("gloss:" + seriesKey, "").toLowerCase(java.util.Locale.ROOT);
        JSONObject pend;
        try { pend = new JSONObject(prefs.getString("names:" + seriesKey, "{}")); } catch (Exception e) { pend = new JSONObject(); }
        int before = pend.length();
        for (String[] n : names) {
            String low = n[0].toLowerCase(java.util.Locale.ROOT);
            if (gloss.contains(low + " =") || gloss.contains(low + "=") || pend.has(n[0])) continue;
            try { pend.put(n[0], n[1]); } catch (Exception ignored) { }
        }
        if (pend.length() == before) return;
        prefs.edit().putString("names:" + seriesKey, pend.toString()).apply();
        final int total = pend.length();
        ui.post(() -> showStatus("AI เจอชื่อเฉพาะใหม่ " + total + " ชื่อ กด AI ⚙ เพื่อตรวจแล้วเพิ่มเข้ารายชื่อ"));
    }

    @Override
    public void status(String message) {
        ui.post(() -> showStatus(message));
    }

    @Override
    public void deliverResult(String id, String json) {
        ui.post(() -> js("window.__mtt&&__mtt.onResult(" + JSONObject.quote(id) + "," + json + ")"));
    }

    @Override
    public void deliverError(String id, String message) {
        ui.post(() -> js("window.__mtt&&__mtt.onError(" + JSONObject.quote(id) + ","
                + JSONObject.quote(message == null ? "" : message) + ")"));
    }

    /** ช่องทางที่สคริปต์ในหน้าเว็บใช้คุยกับแอป */
    private class Bridge {
        @JavascriptInterface
        public String getConfig() {
            return configJson();
        }

        @JavascriptInterface
        public void setStatus(String msg) {
            ui.post(() -> showStatus(msg));
        }

        @JavascriptInterface
        public void translateUrl(String id, String url, String pageUrl, String lg) {
            engine.submitUrl(id, url, pageUrl, lg);
        }

        @JavascriptInterface
        public void translateData(String id, String dataUrl, String pageUrl, String lg) {
            engine.submitData(id, dataUrl, pageUrl, lg);
        }

        /** หน้าเว็บเปิด/ปิดโหมดอ่าน ("" = ปิด) */
        @JavascriptInterface
        public void onReader(String mode) {
            ui.post(() -> {
                readerOpen = mode != null && !mode.isEmpty();
                prefs.edit().remove("readerKeep").apply();
                if (readerOpen) {
                    saveHistory(web.getUrl(), web.getTitle());
                    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    stopSpeak();
                }
                setBars(!readerOpen);
                if (readerOpen) showStatus("แตะกลางจอ = แสดง/ซ่อนเมนู · ปุ่มเสียง = เลื่อนหน้า · ย้อนกลับ = ออก");
            });
        }

        /** กด "ตอนถัดไป" ในโหมดอ่าน: จำไว้ว่าหน้าใหม่ต้องเปิดโหมดอ่านต่อ */
        @JavascriptInterface
        public void keepReader(String mode) {
            prefs.edit().putString("readerKeep", mode == null ? "" : mode).commit();
        }

        /** กดค้างที่กล่องคำแปล: แก้คำแปลเอง */
        @JavascriptInterface
        public void editLine(String src, int idx, String s, String t, String who) {
            ui.post(() -> showEditLine(src, idx, s, t, who));
        }

        /** ตำแหน่งที่อ่านค้างไว้ของตอนนี้ (0..1) ให้หน้าเว็บเลื่อนกลับไปจุดเดิม */
        @JavascriptInterface
        public String getProgress(String url) {
            if (url == null || !url.startsWith("http")) return "0";
            return prefs.getString("prog:" + url, "0");
        }

        /** บันทึกตำแหน่งที่อ่านถึง */
        @JavascriptInterface
        public void saveProgress(String url, double frac) {
            if (url == null || !url.startsWith("http") || frac < 0 || frac > 1) return;
            prefs.edit().putString("prog:" + url, String.valueOf(Math.round(frac * 1000) / 1000.0)).apply();
            Library.setProgress(prefs, Ai.seriesKey(url), url, frac);
        }

        /** รูปมาสคอตหมายเลข n (1-40) เป็น data URI ใช้ได้ทั้งหน้าโฮมและในหน้าเว็บ */
        @JavascriptInterface
        public String getSticker(int n) {
            if (n < 1 || n > 40) return "";
            try (InputStream in = getAssets().open(String.format(java.util.Locale.US, "mascot/sticker_%02d.png", n))) {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                int r;
                while ((r = in.read(b)) != -1) o.write(b, 0, r);
                return "data:image/png;base64," + android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            }
        }

        /** อ่านออกเสียงคำแปลในตอนนี้ (รับข้อความเรียงตามลำดับการอ่าน) */
        @JavascriptInterface
        public void speak(String jsonLines) {
            ui.post(() -> startSpeak(jsonLines));
        }

        @JavascriptInterface
        public void stopSpeak() {
            ui.post(() -> MainActivity.this.stopSpeak());
        }

        /** เก็บตอนนี้ไว้อ่านออฟไลน์ */
        @JavascriptInterface
        public void saveOffline(String json) {
            final String lg = lang;
            new Thread(() -> Offline.save(MainActivity.this, engine, json, lg, msg -> ui.post(() -> showStatus(msg)))).start();
        }

        @JavascriptInterface
        public void setAutoSpeed(int n) {
            prefs.edit().putInt("autoSpeed", Math.max(1, Math.min(10, n))).apply();
        }

        @JavascriptInterface
        public void toggleBars() {
            ui.post(() -> setBars(barsHidden));
        }
    }
}
