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
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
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
    private Button btnStar, btnAuto, btnTap, btnHide;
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
        lang = prefs.getString("lang", "ja");
        auto = prefs.getBoolean("auto", true);
        genre = prefs.getString("genre", "auto");
        injectJs = readAsset("inject.js");
        engine = new Engine(this);

        buildUi();
        setupWeb();

        if (saved != null) {
            web.restoreState(saved);
        } else if (!handleIntent(getIntent())) {
            String last = prefs.getString("last", null);
            if (last != null) load(last); else showHome();
        }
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

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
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

        Button btnAi = smallButton("AI ⚙");
        setOn(btnAi, aiReady());
        btnAi.setOnClickListener(v -> openAiSettings(btnAi));
        row2.addView(btnAi);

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
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        engine.userAgent = s.getUserAgentString();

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
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                updateUrlBar(url);
                inject();
                if (url != null && url.startsWith("http")) prefs.edit().putString("last", url).apply();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
                if (p >= 60) inject();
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
    private boolean aiReady() {
        return prefs.getBoolean("aiOn", false) && !prefs.getString("aiKey", "").trim().isEmpty();
    }

    private TextView label(String t) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(14);
        v.setTextColor(0xFF333333);
        v.setPadding(0, dp(12), 0, dp(2));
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

    private void openAiSettings(Button btnAi) {
        String page = web.getUrl();
        boolean onSeries = page != null && page.startsWith("http");
        String series = onSeries ? Ai.seriesKey(page) : null;

        ScrollView sv = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), dp(8));
        sv.addView(box);

        CheckBox on = new CheckBox(this);
        on.setText("ใช้ AI แปล (ดูภาพก่อนแปล ให้เข้ากับแนวเรื่อง)");
        on.setChecked(prefs.getBoolean("aiOn", false));
        box.addView(on);

        box.addView(label("คีย์ Gemini API"));
        EditText key = field(prefs.getString("aiKey", ""), false);
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setHint("วางคีย์ที่นี่");
        box.addView(key);

        Button getKey = new Button(this);
        getKey.setText("เปิดหน้ารับคีย์ฟรี (Google AI Studio)");
        getKey.setAllCaps(false);
        box.addView(getKey);

        box.addView(label("โมเดล (ปกติไม่ต้องแก้)"));
        EditText model = field(prefs.getString("aiModel", "gemini-flash-lite-latest"), false);
        box.addView(model);

        EditText gloss = null, notes = null;
        if (onSeries) {
            box.addView(label("เรื่องนี้: " + series));
            box.addView(label("ชื่อตัวละคร / คำเฉพาะ (บรรทัดละคำ เช่น ルーク = ลุค หรือ 大师兄 = ศิษย์พี่ใหญ่)"));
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
        } else {
            box.addView(label("เปิดหน้าการ์ตูนก่อน แล้วกดปุ่มนี้อีกครั้ง เพื่อตั้งชื่อตัวละครของเรื่องนั้น"));
        }

        TextView note = label("ระดับฟรีมีโควต้าจำกัดต่อวัน แอปส่งให้ AI ประมาณ 1 ครั้งต่อภาพ "
                + "ถ้าโควต้าหมด แอปจะใช้ Google แปลแทนให้เอง");
        note.setTextSize(12);
        note.setTextColor(0xFF777777);
        box.addView(note);

        final EditText glossF = gloss, notesF = notes;
        AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle("แปลด้วย AI")
                .setView(sv)
                .setNegativeButton("ยกเลิก", null)
                .setPositiveButton("บันทึก", (d, w) -> {
                    SharedPreferences.Editor e = prefs.edit();
                    e.putBoolean("aiOn", on.isChecked());
                    e.putString("aiKey", key.getText().toString().trim());
                    String m = model.getText().toString().trim();
                    e.putString("aiModel", m.isEmpty() ? "gemini-flash-lite-latest" : m);
                    if (glossF != null) e.putString("gloss:" + series, glossF.getText().toString());
                    if (notesF != null) e.putString("notes:" + series, notesF.getText().toString());
                    e.apply();
                    setOn(btnAi, aiReady());
                    retranslate();
                    showStatus(aiReady() ? "เปิดใช้ AI แล้ว กำลังแปลใหม่…" : "ใช้ Google แปล");
                })
                .create();
        getKey.setOnClickListener(v -> {
            dlg.dismiss();
            load("https://aistudio.google.com/apikey");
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

    private void handleAppLink(Uri u) {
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
         .append("<li><b>แปลอัตโนมัติ</b> (สีน้ำเงิน = เปิด): แปลเองเมื่อเลื่อนถึงภาพ</li>")
         .append("<li><b>แตะเพื่อแปล</b>: แตะภาพไหน แปลภาพนั้น</li>")
         .append("<li>ภาพที่กำลังแปลจะมีกรอบประสีส้ม</li>")
         .append("<li>แตะกล่องคำแปล เพื่อดูข้อความต้นฉบับ</li>")
         .append("<li>กด ☆ เพื่อบันทึกเว็บไว้เปิดจากหน้านี้</li>")
         .append("<li><b>AI ⚙</b>: ใส่คีย์ Gemini เพื่อให้ AI ดูภาพแล้วแปลให้เข้ากับแนวเรื่อง เช่น ท่านดยุค ศิษย์พี่ ฯลฯ</li>")
         .append("<li>แชร์ลิงก์จากแอปอื่นมาที่แอปนี้ เพื่อเปิดได้เลย</li>")
         .append("</ul></div></body></html>");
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
        c.key = prefs.getString("aiKey", "");
        c.model = prefs.getString("aiModel", "gemini-flash-lite-latest");
        c.genre = genre;
        c.seriesKey = Ai.seriesKey(pageUrl);
        c.glossary = prefs.getString("gloss:" + c.seriesKey, "");
        c.notes = prefs.getString("notes:" + c.seriesKey, "");
        return c;
    }

    @Override
    public String cacheTag() {
        return aiReady() ? "ai-" + genre : "google";
    }

    @Override
    public void saveNotes(String seriesKey, String notes) {
        prefs.edit().putString("notes:" + seriesKey, notes).apply();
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
    }
}
