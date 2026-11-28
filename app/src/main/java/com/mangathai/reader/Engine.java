package com.mangathai.reader;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapRegionDecoder;
import android.graphics.Rect;
import android.util.Base64;
import android.util.LruCache;
import android.webkit.CookieManager;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** อ่านตัวอักษรในภาพ (ML Kit ในเครื่อง) แล้วแปลเป็นไทย (Google Translate) */
class Engine {

    private static final int TILE = 2200;          // ตัดภาพยาว (เว็บตูน) เป็นช่วง
    private static final int OVERLAP = 220;        // ซ้อนกันเล็กน้อย กันช่องคำพูดโดนตัดกลาง
    private static final int MAX_BYTES = 40 * 1024 * 1024;

    interface Callback {
        String currentLang();
        void deliverResult(String id, String json);
        void deliverError(String id, String message);
        /** การตั้งค่า AI สำหรับหน้านี้ หรือ null ถ้าไม่ได้เปิดใช้ AI */
        Ai.Config aiConfig(String pageUrl);
        /** ป้ายสำหรับแคช (เปลี่ยนเมื่อเปลี่ยนแนวเรื่อง/เปิดปิด AI) */
        String cacheTag();
        void saveNotes(String seriesKey, String notes);
        void status(String message);
    }

    private static final class Batch {
        String jpeg;
        int from, to;
        float offY, srcH;
    }

    private volatile long aiPausedUntil = 0;

    private final Callback cb;
    private final ExecutorService download = Executors.newFixedThreadPool(2);
    private final ExecutorService ocr = Executors.newSingleThreadExecutor();
    private final ExecutorService net = Executors.newFixedThreadPool(3);
    private final LruCache<String, String> results = new LruCache<>(300);
    private final LruCache<String, String> translations = new LruCache<>(3000);
    private final Map<String, TextRecognizer> recognizers = new HashMap<>();
    volatile String userAgent;

    Engine(Callback cb) {
        this.cb = cb;
    }

    // ---------------- รับงาน ----------------

    void submitUrl(String id, String url, String pageUrl, String lang) {
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            cb.deliverError(id, "ภาพนี้เปิดไม่ได้");
            return;
        }
        final String key = cb.cacheTag() + "|" + lang + "|" + url;
        String cached = results.get(key);
        if (cached != null) {
            cb.deliverResult(id, cached);
            return;
        }
        download.execute(() -> {
            try {
                byte[] bytes = fetch(url, pageUrl);
                ocr.execute(() -> runJob(id, key, bytes, lang, pageUrl));
            } catch (Exception e) {
                cb.deliverError(id, "โหลดภาพไม่ได้ (" + e.getMessage() + ")");
            }
        });
    }

    void submitData(String id, String dataUrl, String pageUrl, String lang) {
        download.execute(() -> {
            try {
                int comma = dataUrl.indexOf(',');
                byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                ocr.execute(() -> runJob(id, null, bytes, lang, pageUrl));
            } catch (Exception e) {
                cb.deliverError(id, "อ่านภาพนี้ไม่ได้");
            }
        });
    }

    void shutdown() {
        download.shutdownNow();
        ocr.shutdownNow();
        net.shutdownNow();
        for (TextRecognizer r : recognizers.values()) {
            try { r.close(); } catch (Exception ignored) { }
        }
    }

    private void runJob(String id, String key, byte[] bytes, String lang, String pageUrl) {
        try {
            if (!lang.equals(cb.currentLang())) {     // ผู้ใช้เปลี่ยนภาษาไปแล้ว
                cb.deliverError(id, "");
                return;
            }
            String json = process(bytes, lang, pageUrl);
            if (key != null) results.put(key, json);
            cb.deliverResult(id, json);
        } catch (Throwable t) {
            cb.deliverError(id, "แปลภาพนี้ไม่ได้");
        }
    }

    // ---------------- อ่านตัวอักษร ----------------

    private synchronized TextRecognizer recognizer(String lang) {
        TextRecognizer r = recognizers.get(lang);
        if (r != null) return r;
        switch (lang) {
            case "ja":
                r = TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build());
                break;
            case "ko":
                r = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
                break;
            case "zh":
                r = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
                break;
            default:
                r = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
        recognizers.put(lang, r);
        return r;
    }

    private String process(byte[] bytes, String lang, String pageUrl) throws Exception {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        final int W = bounds.outWidth, H = bounds.outHeight;
        if (W <= 0 || H <= 0) throw new IOException("bad image");

        int sample = 1;
        while (W / sample > 1600) sample *= 2;

        TextRecognizer rec = recognizer(lang);
        List<JSONObject> items = new ArrayList<>();
        Ai.Config ai = (System.currentTimeMillis() < aiPausedUntil || pageUrl == null) ? null : cb.aiConfig(pageUrl);
        List<Batch> batches = new ArrayList<>();

        BitmapRegionDecoder dec = null;
        try {
            dec = BitmapRegionDecoder.newInstance(bytes, 0, bytes.length, false);
        } catch (Exception ignored) { }

        if (dec != null && H > TILE) {
            int y = 0;
            while (y < H) {
                int end = Math.min(H, y + TILE);
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inSampleSize = sample;
                Bitmap tile = dec.decodeRegion(new Rect(0, y, W, end), o);
                if (tile != null) {
                    // รับเฉพาะข้อความที่จุดกลางอยู่ในส่วน "ของตัวเอง" ของช่วงนี้ (กันซ้ำตรงรอยต่อ)
                    float acceptFrom = (y == 0) ? 0 : y + OVERLAP / 2f;
                    float acceptTo = (end >= H) ? H : end - OVERLAP / 2f;
                    recognizeTile(rec, tile, W, y, acceptFrom, acceptTo, lang, items, ai, batches);
                    tile.recycle();
                }
                if (end >= H) break;
                y = end - OVERLAP;
            }
            dec.recycle();
        } else {
            if (dec != null) dec.recycle();
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inSampleSize = sample;
            Bitmap full = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, o);
            if (full == null) throw new IOException("decode failed");
            recognizeTile(rec, full, W, 0, 0, H, lang, items, ai, batches);
            full.recycle();
        }

        if (ai != null && !batches.isEmpty()) aiTranslate(ai, items, batches, W, lang);
        translateAll(items, lang);
        List<JSONObject> kept = new ArrayList<>();
        for (JSONObject o : items) if (!o.optBoolean("drop", false)) kept.add(o);
        items = kept;

        JSONObject out = new JSONObject();
        out.put("W", W);
        out.put("H", H);
        JSONArray arr = new JSONArray();
        for (JSONObject o : items) arr.put(o);
        out.put("items", arr);
        return out.toString();
    }

    private void recognizeTile(TextRecognizer rec, Bitmap tile, int W, int offsetY,
                               float acceptFrom, float acceptTo, String lang,
                               List<JSONObject> items, Ai.Config ai, List<Batch> batches) throws Exception {
        int firstIndex = items.size();
        Bitmap input = tile;
        if (tile.getWidth() < 700) {       // ภาพเล็ก ขยายให้อ่านง่ายขึ้น
            input = Bitmap.createScaledBitmap(tile, Math.round(tile.getWidth() * 1.5f),
                    Math.round(tile.getHeight() * 1.5f), true);
        }
        float f = (float) input.getWidth() / W;      // พิกเซลในภาพที่อ่าน ต่อ พิกเซลภาพจริง
        Text text = Tasks.await(rec.process(InputImage.fromBitmap(input, 0)), 90, TimeUnit.SECONDS);
        if (input != tile) input.recycle();

        for (Text.TextBlock block : text.getTextBlocks()) {
            Rect r = block.getBoundingBox();
            if (r == null) continue;
            String s = clean(block.getText(), lang);
            if (!looksValid(s, lang)) continue;
            float y0 = r.top / f + offsetY, y1 = r.bottom / f + offsetY;
            float cy = (y0 + y1) / 2f;
            if (cy < acceptFrom || cy >= acceptTo) continue;
            JSONObject o = new JSONObject();
            o.put("s", s);
            o.put("x0", r.left / f);
            o.put("x1", r.right / f);
            o.put("y0", y0);
            o.put("y1", y1);
            items.add(o);
        }

        // เก็บภาพช่วงนี้ไว้ให้ AI ดูประกอบการแปล
        if (ai != null && items.size() > firstIndex) {
            float scaleDown = Math.min(1f, 1600f / Math.max(tile.getWidth(), tile.getHeight()));
            Bitmap small = scaleDown < 1f
                    ? Bitmap.createScaledBitmap(tile, Math.max(1, Math.round(tile.getWidth() * scaleDown)),
                            Math.max(1, Math.round(tile.getHeight() * scaleDown)), true)
                    : tile;
            ByteArrayOutputStream jpg = new ByteArrayOutputStream();
            small.compress(Bitmap.CompressFormat.JPEG, 80, jpg);
            if (small != tile) small.recycle();
            Batch b = new Batch();
            b.jpeg = Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP);
            b.from = firstIndex;
            b.to = items.size();
            b.offY = offsetY;
            b.srcH = (float) tile.getHeight() * W / tile.getWidth();
            batches.add(b);
        }
    }

    private void aiTranslate(Ai.Config ai, List<JSONObject> items, List<Batch> batches, int W, String lang) {
        for (Batch b : batches) {
            List<String> texts = new ArrayList<>();
            List<float[]> centers = new ArrayList<>();
            try {
                for (int i = b.from; i < b.to; i++) {
                    JSONObject o = items.get(i);
                    texts.add(o.getString("s"));
                    float cx = (float) ((o.getDouble("x0") + o.getDouble("x1")) / 2 / W);
                    float cy = (float) (((o.getDouble("y0") + o.getDouble("y1")) / 2 - b.offY) / b.srcH);
                    centers.add(new float[]{cx, cy});
                }
                Ai.Result r = Ai.translate(ai, b.jpeg, texts, centers, lang, userAgent);
                for (int i = b.from; i < b.to; i++) {
                    String th = r.lines.get(i - b.from);
                    if (th == null) continue;                 // AI ไม่ได้แปลข้อนี้ → ใช้ Google
                    th = th.trim();
                    JSONObject o = items.get(i);
                    if (th.isEmpty()) o.put("drop", true);    // AI ดูแล้วว่าไม่ใช่ข้อความจริง
                    else { o.put("t", th); o.put("ai", true); }
                }
                if (r.notes != null && !r.notes.trim().isEmpty()) {
                    ai.notes = r.notes.trim();
                    cb.saveNotes(ai.seriesKey, ai.notes);
                }
            } catch (Ai.QuotaException q) {
                aiPausedUntil = System.currentTimeMillis() + (q.daily ? 30 * 60_000L : 60_000L);
                cb.status(q.getMessage() + " ใช้ Google แปลแทนไปก่อน");
                return;
            } catch (Exception e) {
                cb.status("AI: " + e.getMessage() + " ใช้ Google แปลแทน");
                return;
            }
        }
    }

    private static String clean(String t, String lang) {
        if (t == null) return "";
        if (lang.equals("ja") || lang.equals("zh")) return t.replaceAll("\\s+", "").trim();
        return t.replaceAll("\\s+", " ").trim();
    }

    private static boolean looksValid(String s, String lang) {
        if (s.length() < 2) return false;
        int cjk = 0, latin = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if ((c >= 0x3040 && c <= 0x30FF) || (c >= 0x3400 && c <= 0x9FFF) || (c >= 0xAC00 && c <= 0xD7AF)) cjk++;
            else if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) latin++;
        }
        if (lang.equals("en")) return latin >= 2;
        return cjk >= 1;
    }

    // ---------------- แปลภาษา ----------------

    private static String sourceLang(String lang) {
        switch (lang) {
            case "ja": return "ja";
            case "ko": return "ko";
            case "en": return "en";
            default: return "auto";   // จีนตัวย่อ/ตัวเต็ม ให้ Google เดาเอง
        }
    }

    private void translateAll(List<JSONObject> items, String lang) throws Exception {
        if (items.isEmpty()) return;
        String sl = sourceLang(lang);

        // ลองแปลทีเดียวทั้งภาพก่อน (ขอ Google ครั้งเดียว) ถ้าจำนวนบรรทัดไม่ตรงค่อยแปลทีละข้อความ
        List<JSONObject> todo = new ArrayList<>();
        for (JSONObject o : items) {
            if (o.has("t") || o.optBoolean("drop", false)) continue;
            String hit = translations.get(sl + "|" + o.getString("s"));
            if (hit != null) o.put("t", hit); else todo.add(o);
        }
        if (todo.isEmpty()) return;

        StringBuilder joined = new StringBuilder();
        for (int i = 0; i < todo.size(); i++) {
            if (i > 0) joined.append('\n');
            joined.append(todo.get(i).getString("s"));
        }
        String all = translate(joined.toString(), sl);
        if (all != null) {
            String[] lines = all.split("\n");
            if (lines.length == todo.size()) {
                for (int i = 0; i < lines.length; i++) {
                    JSONObject o = todo.get(i);
                    String t = lines[i].trim();
                    o.put("t", t);
                    translations.put(sl + "|" + o.getString("s"), t);
                }
                return;
            }
        }

        List<java.util.concurrent.Future<?>> futures = new ArrayList<>();
        for (JSONObject o : todo) {
            futures.add(net.submit(() -> {
                try {
                    String s = o.getString("s");
                    String t = translate(s, sl);
                    if (t != null) {
                        o.put("t", t.trim());
                        translations.put(sl + "|" + s, t.trim());
                    }
                } catch (Exception ignored) { }
            }));
        }
        for (java.util.concurrent.Future<?> fu : futures) {
            try { fu.get(30, TimeUnit.SECONDS); } catch (Exception ignored) { }
        }
    }

    private String translate(String text, String sl) {
        for (int attempt = 0; attempt < 2; attempt++) {
            HttpURLConnection c = null;
            try {
                String url = "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=" + sl
                        + "&tl=th&q=" + URLEncoder.encode(text, "UTF-8");
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(20000);
                if (userAgent != null) c.setRequestProperty("User-Agent", userAgent);
                if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
                String body = new String(readAll(c.getInputStream(), 5 * 1024 * 1024), StandardCharsets.UTF_8);
                JSONArray parts = new JSONArray(body).getJSONArray(0);
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < parts.length(); i++) {
                    JSONArray p = parts.optJSONArray(i);
                    if (p != null && !p.isNull(0)) sb.append(p.optString(0));
                }
                return sb.toString();
            } catch (Exception e) {
                try { Thread.sleep(600); } catch (InterruptedException ie) { return null; }
            } finally {
                if (c != null) c.disconnect();
            }
        }
        return null;
    }

    // ---------------- โหลดภาพ ----------------

    private byte[] fetch(String url, String pageUrl) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(true);
            if (userAgent != null) c.setRequestProperty("User-Agent", userAgent);
            if (pageUrl != null && pageUrl.startsWith("http")) c.setRequestProperty("Referer", pageUrl);
            c.setRequestProperty("Accept", "image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5");
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            int code = c.getResponseCode();
            if (code >= 400) throw new IOException("HTTP " + code);
            return readAll(c.getInputStream(), MAX_BYTES);
        } finally {
            c.disconnect();
        }
    }

    private static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n, total = 0;
        try {
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > max) throw new IOException("file too large");
                out.write(buf, 0, n);
            }
        } finally {
            in.close();
        }
        return out.toByteArray();
    }
}
