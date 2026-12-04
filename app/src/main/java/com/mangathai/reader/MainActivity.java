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
import java.io.IOException;
import java.io.InputStream;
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
    private static final int BLUE = 0xFF3B5BDB;

    private WebView web;
    private EditText urlBar;
    private TextView status;
    private ProgressBar progress;
    private Button btnStar, btnAuto, btnTap, btnHide, btnRead, btnAiMain;
    private View row1View, row2View;
    private boolean readerOpen, barsHidden;
    private String watchUrl;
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
        web.destroy();
        super.onDestroy();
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
        b.setBackground(pill(on ? BLUE : 0xFF868E96));
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(Color.WHITE);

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
        field.setColor(0xFFF1F3F5);
        field.setCornerRadius(dp(18));
        urlBar.setBackground(field);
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
            o.put("fontScale", fontScale());
            o.put("fontBold", prefs.getBoolean("fontBold", true));
            o.put("outline", prefs.getBoolean("outline", false));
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

    private boolean aiReady() {
        if (!prefs.getBoolean("aiOn", true)) return false;
        if (usable(primaryProvider())) return true;
        if (!prefs.getBoolean("aiFailover", true)) return false;
        for (String p : Ai.PROVIDERS) if (usable(p)) return true;
        return false;
    }

    private static final String[] FONT_NAMES = {"เล็ก", "ปกติ", "ใหญ่", "ใหญ่มาก"};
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
        CheckBox bold = new CheckBox(this);
        bold.setText("ตัวหนา");
        bold.setChecked(prefs.getBoolean("fontBold", true));
        box.addView(bold);
        CheckBox outline = new CheckBox(this);
        outline.setText("ขอบตัวอักษร (อ่านง่ายขึ้นบนพื้นที่มีลาย)");
        outline.setChecked(prefs.getBoolean("outline", false));
        box.addView(outline);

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
                    e.putBoolean("prefetch", prefetch.isChecked());
                    e.putBoolean("aiOcr", aiOcr.isChecked());
                    e.putInt("fontSize", fontSpin.getSelectedItemPosition());
                    e.putBoolean("fontBold", bold.isChecked());
                    e.putBoolean("outline", outline.isChecked());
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
        StringBuilder h = new StringBuilder();
        h.append("<!doctype html><html><head><meta charset='utf-8'>")
         .append("<meta name='viewport' content='width=device-width,initial-scale=1'>")
         .append("<style>body{font-family:sans-serif;margin:0;padding:18px;color:#222;background:#f8f9fa}")
         .append("h2{margin:4px 0 4px;color:#3b5bdb}p{color:#555;line-height:1.5}")
         .append(".bm{display:flex;align-items:center;background:#fff;border-radius:12px;padding:12px;margin:8px 0;box-shadow:0 1px 3px rgba(0,0,0,.1)}")
         .append(".bm a{flex:1;color:#222;text-decoration:none;font-weight:600;overflow:hidden;text-overflow:ellipsis}")
         .append(".bm small{display:block;color:#888;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}")
         .append(".del{color:#e03131;text-decoration:none;padding:4px 8px;font-size:14px}")
         .append(".tip{background:#fff;border-radius:12px;padding:12px 14px;margin-top:16px}")
         .append(".tip li{margin:6px 0;color:#444}</style></head><body>")
         .append("<h2>อ่านการ์ตูนแปลไทย</h2>")
         .append("<p>พิมพ์ชื่อเว็บการ์ตูนในช่องด้านบน แล้วเลือกภาษาของเรื่อง ภาพจะถูกแปลเป็นไทยระหว่างที่เลื่อนอ่าน</p>");

        JSONArray hist = history();
        if (hist.length() > 0) {
            h.append("<h3>📖 อ่านต่อ</h3>");
            for (int i = 0; i < hist.length() && i < 10; i++) {
                JSONObject o = hist.optJSONObject(i);
                if (o == null) continue;
                h.append("<div class='bm'><a href=\"").append(esc(o.optString("u"))).append("\">").append(esc(o.optString("t")))
                 .append("<small>").append(esc(ago(o.optLong("at")))).append(" · ").append(esc(o.optString("k"))).append("</small></a>")
                 .append("<a class='del' href=\"mtt://forget?k=").append(esc(Uri.encode(o.optString("k")))).append("\">ลบ</a></div>");
            }
        }

        java.util.List<JSONObject> offl = Offline.list(this);
        if (!offl.isEmpty()) {
            h.append("<h3>💾 อ่านออฟไลน์</h3>");
            for (JSONObject o : offl) {
                h.append("<div class='bm'><a href=\"mtt://offline?id=").append(esc(o.optString("id"))).append("\">")
                 .append(esc(o.optString("title", "ไม่มีชื่อ")))
                 .append("<small>").append(o.optInt("n")).append(" ภาพ · ").append(o.optDouble("mb")).append(" MB · ")
                 .append(esc(ago(o.optLong("at")))).append("</small></a>")
                 .append("<a class='del' href=\"mtt://deloffline?id=").append(esc(o.optString("id"))).append("\">ลบ</a></div>");
            }
        }

        JSONArray b = bookmarks();
        if (b.length() > 0) {
            h.append("<h3>เว็บที่บันทึกไว้</h3>");
            for (int i = b.length() - 1; i >= 0; i--) {
                JSONObject o = b.optJSONObject(i);
                String u = o.optString("u"), t = o.optString("t");
                h.append("<div class='bm'><a href=\"").append(esc(u)).append("\">").append(esc(t))
                 .append("<small>").append(esc(u)).append("</small></a>")
                 .append("<a class='del' href=\"mtt://remove?u=").append(esc(Uri.encode(u))).append("\">ลบ</a></div>");
            }
        }
        h.append("<div class='tip'><b>วิธีใช้</b><ul>")
         .append("<li><b>⚡ แปลทั้งตอน</b>: กดครั้งเดียว แปลทุกภาพในตอนนั้น ตัวอักษรเดิมถูกระบายทับแล้วใส่ภาษาไทยแทน</li>")
         .append("<li><b>📖 โหมดอ่าน</b>: ดึงภาพทั้งตอนมาเรียง เลื่อนยาวแนวตั้ง หรือปัดซ้าย-ขวาทีละหน้า มีปุ่มตอนถัดไปท้ายตอน</li>")
         .append("<li>ในโหมดอ่าน: แปลตอนถัดไปเตรียมไว้ให้เมื่ออ่านเกินครึ่ง · ปุ่มเสียงใช้เลื่อนหน้า · จอไม่ดับเอง</li>")
         .append("<li>ในโหมดอ่าน: ปุ่ม ▶ เลื่อนอัตโนมัติ (กด − + ปรับความเร็ว) · ปุ่ม 💾 เก็บตอนนี้ไว้อ่านออฟไลน์</li>")
         .append("<li><b>กดค้าง</b>ที่กล่องคำแปล เพื่อแก้คำแปลเอง หรือเพิ่มชื่อตัวละครเข้ารายชื่อคำเฉพาะ</li>")
         .append("<li>แปลไปแล้วจะจำไว้ในเครื่อง เปิดตอนเดิมซ้ำไม่ต้องแปลใหม่ ไม่เสียโควต้า</li>")
         .append("<li><b>แปลอัตโนมัติ</b> (สีน้ำเงิน = เปิด): แปลเองเมื่อเลื่อนถึงภาพ</li>")
         .append("<li><b>แตะเพื่อแปล</b>: แตะภาพไหน แปลภาพนั้น</li>")
         .append("<li>ภาพที่กำลังแปลจะมีกรอบประสีส้ม</li>")
         .append("<li>แตะกล่องคำแปล เพื่อดูข้อความต้นฉบับ และ AI คิดว่าใครพูดกับใคร</li>")
         .append("<li>กด ☆ เพื่อบันทึกเว็บไว้เปิดจากหน้านี้</li>")
         .append("<li><b>AI ⚙</b>: ใส่คีย์ AI (Gemini, ChatGPT, Claude, Grok, OpenRouter ฯลฯ) ให้ AI ดูภาพแล้วแปลให้เข้ากับแนวเรื่อง</li>")
         .append("<li><b>แนว: จีนกำลังภายใน (บังคับ)</b>: ใช้ ข้า เจ้า ท่าน ศิษย์พี่ ห้าม ครับ/ค่ะ/คุณ</li>")
         .append("<li>แชร์ลิงก์จากแอปอื่นมาที่แอปนี้ เพื่อเปิดได้เลย</li>")
         .append("</ul></div>")
         .append("<p style='text-align:center;color:#888;font-size:13px;margin-top:18px'>MangaThai รุ่น ").append(BuildConfig.BUILD_NO)
         .append(" · <a href='mtt://update'>เช็กอัปเดต</a>");
        if (webAppUrl() != null) h.append(" · <a href='mtt://webapp'>เปิดเว็บแอป</a>");
        if (Sync.configured(prefs)) h.append(" · <a href='mtt://sync'>ซิงก์ตอนนี้</a>");
        h.append("<br>").append(esc(usageText()));
        h.append("<br>จัดทำโดย Suphason.w</p></body></html>");
        web.loadDataWithBaseURL(null, h.toString(), "text/html", "UTF-8", null);
        urlBar.setText("");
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
