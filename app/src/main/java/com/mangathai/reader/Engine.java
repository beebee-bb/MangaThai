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
import java.util.Locale;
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
        /** กฎเปลี่ยนคำของโหมดบังคับสำนวน หรือ null ถ้าไม่ได้บังคับ (ใช้กับคำแปล Google ด้วย) */
        String replaceRules();
        /** นับการใช้งานรายวัน: "img" = แปล 1 ภาพ, "ai:<ค่าย>" = เรียก AI 1 ครั้ง, "google" = ใช้ Google แปล */
        void count(String what);
        /** นับโทเคนที่ใช้จริงของค่าย|รุ่น (เข้า, ออก) จากที่ AI รายงานกลับมา */
        void countTokens(String key, long in, long out);
        /** AI เจอชื่อเฉพาะใหม่ (ต้นฉบับ, ไทย) ให้ผู้ใช้กดยืนยันก่อนเพิ่มเข้ารายชื่อคำเฉพาะ */
        void suggestNames(String seriesKey, List<String[]> names);
    }

    /** ที่เก็บคำแปลถาวรในเครื่อง (อ่านตอนเดิมซ้ำไม่ต้องแปลใหม่ ไม่เสียโควต้า) */
    volatile java.io.File diskDir;

    private java.io.File diskFile(String key) {
        if (diskDir == null) return null;
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-1");
            StringBuilder sb = new StringBuilder();
            for (byte x : md.digest(key.getBytes(StandardCharsets.UTF_8))) sb.append(String.format(Locale.US, "%02x", x));
            return new java.io.File(diskDir, sb + ".json");
        } catch (Exception e) {
            return null;
        }
    }

    private String diskGet(String key) {
        java.io.File f = diskFile(key);
        if (f == null || !f.exists()) return null;
        try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
            String s = new String(readAll(in, MAX_BYTES), StandardCharsets.UTF_8);
            f.setLastModified(System.currentTimeMillis());
            return s;
        } catch (Exception e) {
            return null;
        }
    }

    private void diskPut(String key, String json) {
        java.io.File f = diskFile(key);
        if (f == null) return;
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) {
            out.write(json.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }

    /** ล้างคำแปลเก่าที่ไม่ได้เปิดนานเกิน 90 วัน และเก็บไม่เกิน 5,000 ภาพ */
    void trimDisk() {
        java.io.File d = diskDir;
        if (d == null) return;
        java.io.File[] fs = d.listFiles();
        if (fs == null) return;
        long old = System.currentTimeMillis() - 90L * 24 * 3600_000L;
        java.util.Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = 0; i < fs.length; i++) if (i >= 5000 || fs[i].lastModified() < old) fs[i].delete();
    }

    /** คืนผลที่เคยแปลไว้ (ในหน่วยความจำหรือในเครื่อง) หรือ null */
    String cached(String lang, String url) {
        String key = cb.cacheTag() + "|" + lang + "|" + url;
        String c = results.get(key);
        if (c == null) {
            c = diskGet(key);
            if (c != null) results.put(key, c);
        }
        return c;
    }

    /** ผู้ใช้แก้คำแปลเอง: บันทึกทับในแคช ครั้งหน้าเปิดภาพนี้ได้คำที่แก้แล้ว */
    void editCached(String lang, String url, int idx, String text) {
        String key = cb.cacheTag() + "|" + lang + "|" + url;
        String c = cached(lang, url);
        if (c == null) return;
        try {
            JSONObject j = new JSONObject(c);
            JSONObject it = j.getJSONArray("items").getJSONObject(idx);
            it.put("t", text);
            it.put("edited", true);
            String out = j.toString();
            results.put(key, out);
            diskPut(key, out);
        } catch (Exception ignored) { }
    }

    /** แปลภาพแบบรอผล (ใช้ตอนเก็บไว้อ่านออฟไลน์) */
    String translateNow(byte[] bytes, String lang, String url, String pageUrl) throws Exception {
        String c = cached(lang, url);
        if (c != null) return c;
        String json = process(bytes, lang, pageUrl);
        String key = cb.cacheTag() + "|" + lang + "|" + url;
        results.put(key, json);
        diskPut(key, json);
        return json;
    }

    byte[] download(String url, String pageUrl) throws IOException {
        return fetch(url, pageUrl);
    }

    private static final class Batch {
        String jpeg;
        int from, to;
        float offY, srcH;
    }

    // หยุดใช้ AI ตัวไหนชั่วคราว (เช่น โควต้าหมด คีย์ผิด) จนถึงเวลาเท่าไร
    private final Map<String, Long> pausedUntil = new java.util.concurrent.ConcurrentHashMap<>();
    // บทพูดล่าสุดของแต่ละเรื่อง ใช้ให้ AI แปลต่อเนื่องข้ามหน้า
    private final Map<String, java.util.LinkedList<String>> recentLines = new HashMap<>();
    private String lastAiNotice = "";

    private List<Ai.Endpoint> chain(Ai.Config ai) {
        List<Ai.Endpoint> usable = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (Ai.Endpoint e : ai.endpoints) {
            Long until = pausedUntil.get(e.id());
            if (until == null || until < now) usable.add(e);
        }
        return usable;
    }

    /** เรียกหลังผู้ใช้แก้การตั้งค่า AI ให้ลองทุกตัวใหม่ */
    void resetPauses() {
        pausedUntil.clear();
        lastAiNotice = "";
    }

    private void noticeOnce(String msg) {
        if (msg.equals(lastAiNotice)) return;
        lastAiNotice = msg;
        cb.status(msg);
    }

    private final Callback cb;
    private final ExecutorService download = Executors.newFixedThreadPool(2);
    private final ExecutorService ocr = Executors.newFixedThreadPool(2);   // 2 ภาพพร้อมกัน: ภาพหนึ่งรอ AI อีกภาพอ่านตัวอักษรไปก่อน
    private final ExecutorService net = Executors.newFixedThreadPool(3);
    private final LruCache<String, String> results = new LruCache<>(300);
    private final LruCache<String, String> translations = new LruCache<>(3000);
    private final Map<String, TextRecognizer> recognizers = new HashMap<>();
    volatile String userAgent;

    /** เก็บโทเคนของการเรียก AI ล่าสุดในเธรดนี้ (ต้องเรียกทันทีหลังเรียก ก่อนมีการเรียกอื่นทับ) */
    private void noteTokens(Ai.Endpoint ep) {
        long[] u = Ai.LAST_USAGE.get();
        if (u != null && ep != null) cb.countTokens(ep.provider + "|" + ep.model, u[0], u[1]);
    }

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
                String disk = diskGet(key);
                if (disk != null) {
                    results.put(key, disk);
                    cb.deliverResult(id, disk);
                    return;
                }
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
            if (key != null) { results.put(key, json); diskPut(key, json); }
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
        Ai.Config ai = pageUrl == null ? null : cb.aiConfig(pageUrl);
        if (ai != null && chain(ai).isEmpty()) ai = null;     // ทุกตัวใช้ไม่ได้ชั่วคราว → ใช้ Google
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
        boolean needGoogle = false;
        for (JSONObject o : items) if (!o.has("t")) { needGoogle = true; break; }
        translateAll(items, lang);
        if (!items.isEmpty()) cb.count("img");
        if (needGoogle) cb.count("google");
        String rules = cb.replaceRules();
        if (rules != null) {
            for (JSONObject o : items) {
                String t = o.optString("t", "");
                if (!t.isEmpty()) o.put("t", Ai.applyReplace(t, rules));
            }
        }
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
        float k = (float) tile.getWidth() / input.getWidth();   // พิกเซลภาพที่อ่าน → พิกเซลของ tile
        Text text = Tasks.await(rec.process(InputImage.fromBitmap(input, 0)), 90, TimeUnit.SECONDS);
        if (input != tile) input.recycle();

        // 1) เก็บก้อนข้อความทั้งหมดก่อน แล้วรวมก้อนที่อยู่ในกรอบคำพูดเดียวกัน
        //    (ตัวอ่านมักแบ่งข้อความในกรอบเดียวเป็นหลายก้อน ทำให้กล่องคำแปลทับกัน)
        List<float[]> boxes = new ArrayList<>();   // {l, t, r, b, ความสูงบรรทัด} หน่วยภาพที่อ่าน
        List<String> texts = new ArrayList<>();
        for (Text.TextBlock block : text.getTextBlocks()) {
            Rect r = block.getBoundingBox();
            if (r == null) continue;
            String s = clean(block.getText(), lang);
            if (!looksValid(s, lang)) continue;
            int lines = Math.max(1, block.getLines().size());
            boolean vertical = (lang.equals("ja") || lang.equals("zh")) && r.height() > r.width() * 1.5f;
            float lineH = vertical ? (float) r.width() / lines : (float) r.height() / lines;
            boxes.add(new float[]{r.left, r.top, r.right, r.bottom, lineH});
            texts.add(s);
        }
        mergeBlocks(boxes, texts, lang);

        for (int i = 0; i < boxes.size(); i++) {
            float[] bx = boxes.get(i);
            String s = texts.get(i);
            Rect r = new Rect(Math.round(bx[0]), Math.round(bx[1]), Math.round(bx[2]), Math.round(bx[3]));
            float y0 = r.top / f + offsetY, y1 = r.bottom / f + offsetY;
            float cy = (y0 + y1) / 2f;
            if (cy < acceptFrom || cy >= acceptTo) continue;
            JSONObject o = new JSONObject();
            o.put("s", s);
            o.put("x0", r.left / f);
            o.put("x1", r.right / f);
            o.put("y0", y0);
            o.put("y1", y1);
            sampleColors(tile, r, k, o);
            growErase(tile, r, k, f, offsetY, o);
            floodBubble(tile, r, k, f, offsetY, o);
            shapeBubble(tile, r, k, f, offsetY, o);
            frameBubble(tile, r, k, f, offsetY, o);                  // ตัวสำรอง: กล่องที่มีเส้นขอบสี่เหลี่ยมจริง
            items.add(o);
        }

        // เก็บภาพช่วงนี้ไว้ให้ AI ดูประกอบการแปล
        // (ถ้าเปิด "ให้ AI ตรวจภาพที่ไม่เจอตัวอักษร" ก็ส่งช่วงที่ตัวอ่านในเครื่องหาไม่เจอไปให้ AI หาเองด้วย)
        boolean found = items.size() > firstIndex;
        if (ai != null && (found || (ai.aiOcr && tile.getHeight() >= 300 && tile.getWidth() >= 300))) {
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
            } catch (Exception e) {
                continue;
            }

            java.util.LinkedList<String> recent;
            synchronized (recentLines) {
                recent = recentLines.get(ai.seriesKey);
                if (recent == null) { recent = new java.util.LinkedList<>(); recentLines.put(ai.seriesKey, recent); }
                ai.previous = String.join("\n", recent);
            }

            Ai.Result r = null;
            Ai.Endpoint used = null;
            String lastErr = null;
            List<Ai.Endpoint> ch = chain(ai);
            for (int n = 0; n < ch.size(); n++) {
                Ai.Endpoint ep = ch.get(n);
                try {
                    r = Ai.translate(ep, ai, b.jpeg, texts, centers, lang, userAgent);
                    noteTokens(ep);
                    used = ep;
                    if (n > 0) noticeOnce("ตัวหลักใช้ไม่ได้ (" + lastErr + ") ตอนนี้แปลด้วย " + ep.label());
                    else lastAiNotice = "";
                    break;
                } catch (Ai.QuotaException q) {
                    lastErr = q.getMessage();
                    pausedUntil.put(ep.id(), System.currentTimeMillis() + (q.daily ? 60 * 60_000L : 60_000L));
                } catch (IOException e) {
                    lastErr = e.getMessage() == null ? "ผิดพลาด" : e.getMessage();
                    // คีย์ผิด/ไม่มีรุ่นนี้ → พักตัวนี้ไว้ก่อน (แก้การตั้งค่าแล้วจะลองใหม่ทันที)
                    // ส่วนปัญหาเฉพาะภาพนี้ (เช่น ถูกกรองเนื้อหา) แค่ข้ามไปตัวถัดไป
                    if (lastErr.startsWith("คีย์") || lastErr.startsWith("ไม่พบโมเดล") || lastErr.contains("ดูภาพไม่ได้")
                            || lastErr.startsWith("ยังไม่ได้ใส่"))
                        pausedUntil.put(ep.id(), System.currentTimeMillis() + 10 * 60_000L);
                }
            }
            if (r == null) {
                noticeOnce("AI ใช้ไม่ได้ตอนนี้ (" + lastErr + ") ใช้ Google แปลแทนไปก่อน");
                return;
            }

            // โหมดบังคับสำนวน: บรรทัดไหนยังมีคำต้องห้าม ส่งให้ AI แก้อีกรอบ
            if (ai.strict) {
                Map<Integer, String[]> bad = new java.util.LinkedHashMap<>();
                for (int i = b.from; i < b.to; i++) {
                    String th = r.lines.get(i - b.from);
                    if (th == null || Ai.findBanned(th, ai.banned).isEmpty()) continue;
                    String src = "";
                    try { src = items.get(i).getString("s"); } catch (Exception ignored) { }
                    bad.put(i - b.from, new String[]{src, th, r.who.get(i - b.from)});
                }
                if (!bad.isEmpty()) {
                    try {
                        Map<Integer, String> fixed = Ai.repair(used, ai, bad, userAgent);
                        noteTokens(used);
                        for (Map.Entry<Integer, String> en : fixed.entrySet())
                            if (bad.containsKey(en.getKey()) && en.getValue() != null && !en.getValue().trim().isEmpty())
                                r.lines.put(en.getKey(), en.getValue());
                    } catch (IOException ignored) { }   // แก้ไม่ได้ก็ใช้กฎเปลี่ยนคำอัตโนมัติต่อ
                }
            }

            try {
                for (int i = b.from; i < b.to; i++) {
                    String th = r.lines.get(i - b.from);
                    if (th == null) continue;                 // AI ไม่ได้แปลข้อนี้ → ใช้ Google
                    th = th.trim();
                    JSONObject o = items.get(i);
                    if (th.isEmpty()) { o.put("drop", true); continue; }   // ไม่ใช่ข้อความจริง
                    o.put("t", th);
                    o.put("ai", true);
                    String who = r.who.get(i - b.from);
                    if (who != null) o.put("who", who);
                    synchronized (recentLines) {
                        recent.add((who != null ? "(" + who + ") " : "") + o.getString("s") + " => " + th);
                        while (recent.size() > 16) recent.removeFirst();
                    }
                }
            } catch (Exception ignored) { }
            cb.count("ai:" + used.provider);

            // ข้อความที่ตัวอ่านในเครื่องพลาดไป แต่ AI มองเห็นในภาพ
            if (!r.extra.isEmpty()) {
                Bitmap small = null;
                try {
                    byte[] jb = Base64.decode(b.jpeg, Base64.DEFAULT);
                    small = BitmapFactory.decodeByteArray(jb, 0, jb.length);
                } catch (Exception ignored) { }
                for (JSONObject x : r.extra) {
                    try {
                        JSONArray box = x.getJSONArray("box");
                        double y0 = box.getDouble(0), x0 = box.getDouble(1), y1 = box.getDouble(2), x1 = box.getDouble(3);
                        if (y1 < y0) { double t = y0; y0 = y1; y1 = t; }
                        if (x1 < x0) { double t = x0; x0 = x1; x1 = t; }
                        String th = x.optString("th", "").trim();
                        if (th.isEmpty() || x1 - x0 < 5 || y1 - y0 < 5) continue;
                        JSONObject o = new JSONObject();
                        o.put("s", x.optString("src", ""));
                        o.put("x0", x0 / 1000 * W);
                        o.put("x1", x1 / 1000 * W);
                        o.put("y0", b.offY + y0 / 1000 * b.srcH);
                        o.put("y1", b.offY + y1 / 1000 * b.srcH);
                        o.put("t", th);
                        o.put("ai", true);
                        o.put("extra", true);
                        if (!x.optString("who", "").isEmpty()) o.put("who", x.optString("who"));
                        if (small != null) {
                            float kk = (float) small.getWidth() / W;
                            Rect rr = new Rect((int) (x0 / 1000 * W), (int) (y0 / 1000 * b.srcH),
                                    (int) (x1 / 1000 * W), (int) (y1 / 1000 * b.srcH));
                            sampleColors(small, rr, kk, o);
                        }
                        items.add(o);
                    } catch (Exception ignored) { }
                }
                if (small != null) small.recycle();
            }
            if (!r.names.isEmpty()) cb.suggestNames(ai.seriesKey, r.names);

            if (r.notes != null && !r.notes.trim().isEmpty()) {
                ai.notes = r.notes.trim();
                cb.saveNotes(ai.seriesKey, ai.notes);
            }
        }
    }

    /**
     * ดูสีพื้นช่องคำพูดรอบๆ ข้อความ และสีตัวอักษร เพื่อให้กล่องคำแปลกลืนไปกับภาพ
     * เหมือนลบตัวอักษรเดิมออกแล้วเขียนภาษาไทยลงไปแทน
     */
    private static void sampleColors(Bitmap tile, Rect r, float k, JSONObject o) {
        try {
            int tw = tile.getWidth(), th = tile.getHeight();
            int L = Math.round(r.left * k), T = Math.round(r.top * k), R = Math.round(r.right * k), B = Math.round(r.bottom * k);
            int m = Math.max(3, Math.round(Math.min(R - L, B - T) * 0.12f));
            int l2 = Math.max(0, L - m), t2 = Math.max(0, T - m), r2 = Math.min(tw - 1, R + m), b2 = Math.min(th - 1, B + m);
            if (r2 - l2 < 4 || b2 - t2 < 4) return;

            int[] cnt = new int[4096];
            long[] rs = new long[4096], gs = new long[4096], bs = new long[4096];
            List<Integer> ring = new ArrayList<>();
            int stepX = Math.max(1, (r2 - l2) / 60), stepY = Math.max(1, (b2 - t2) / 60);
            for (int x = l2; x <= r2; x += stepX) { ring.add(tile.getPixel(x, t2)); ring.add(tile.getPixel(x, b2)); }
            for (int y = t2; y <= b2; y += stepY) { ring.add(tile.getPixel(l2, y)); ring.add(tile.getPixel(r2, y)); }
            for (int p : ring) {
                int rr = (p >> 16) & 255, gg = (p >> 8) & 255, bb = p & 255;
                int q = ((rr >> 4) << 8) | ((gg >> 4) << 4) | (bb >> 4);
                cnt[q]++; rs[q] += rr; gs[q] += gg; bs[q] += bb;
            }
            int best = 0;
            for (int i = 1; i < 4096; i++) if (cnt[i] > cnt[best]) best = i;
            if (cnt[best] == 0) return;
            int br = (int) (rs[best] / cnt[best]), bg = (int) (gs[best] / cnt[best]), bb = (int) (bs[best] / cnt[best]);
            int near = 0;
            for (int p : ring) if (dist(p, br, bg, bb) < 48) near++;
            float uniform = (float) near / ring.size();
            // กรอบจาก OCR/AI อาจใหญ่กว่าช่องจริง จนวงแหวนรอบกรอบหลุดไปนอกช่อง → ดูสีพื้น "ข้างใน" กรอบด้วย
            if (uniform < 0.6f) {
                int[] ci = new int[4096];
                long[] rsi = new long[4096], gsi = new long[4096], bsi = new long[4096];
                int n = 0;
                int ix = Math.max(1, (R - L) / 40), iy = Math.max(1, (B - T) / 20);
                for (int y = Math.max(0, T); y < Math.min(th, B); y += iy)
                    for (int x = Math.max(0, L); x < Math.min(tw, R); x += ix) {
                        int p = tile.getPixel(x, y);
                        int rr = (p >> 16) & 255, gg = (p >> 8) & 255, b0 = p & 255;
                        int qk = ((rr >> 4) << 8) | ((gg >> 4) << 4) | (b0 >> 4);
                        ci[qk]++; rsi[qk] += rr; gsi[qk] += gg; bsi[qk] += b0; n++;
                    }
                int bi = 0;
                for (int i = 1; i < 4096; i++) if (ci[i] > ci[bi]) bi = i;
                if (n > 0 && ci[bi] > 0) {
                    float share = (float) ci[bi] / n;
                    int ir = (int) (rsi[bi] / ci[bi]), ig = (int) (gsi[bi] / ci[bi]), ib = (int) (bsi[bi] / ci[bi]);
                    float lum = (ir * 299 + ig * 587 + ib * 114) / 255000f;
                    if (share >= 0.5f && (lum > 0.75f || lum < 0.2f)) {
                        br = ir; bg = ig; bb = ib;
                        uniform = Math.max(0.6f, share);
                    }
                }
            }

            // สีตัวอักษร: จุดในกรอบข้อความที่ต่างจากพื้นมากที่สุดกลุ่มใหญ่สุด
            int[] c2 = new int[4096];
            long[] r3 = new long[4096], g3 = new long[4096], b3 = new long[4096];
            int sx = Math.max(1, (R - L) / 40), sy = Math.max(1, (B - T) / 20);
            for (int y = Math.max(0, T); y < Math.min(th, B); y += sy)
                for (int x = Math.max(0, L); x < Math.min(tw, R); x += sx) {
                    int p = tile.getPixel(x, y);
                    if (dist(p, br, bg, bb) < 90) continue;
                    int rr = (p >> 16) & 255, gg = (p >> 8) & 255, b0 = p & 255;
                    int q = ((rr >> 4) << 8) | ((gg >> 4) << 4) | (b0 >> 4);
                    c2[q]++; r3[q] += rr; g3[q] += gg; b3[q] += b0;
                }
            int fb = 0;
            for (int i = 1; i < 4096; i++) if (c2[i] > c2[fb]) fb = i;
            int fr, fg, fbb;
            if (c2[fb] > 0) { fr = (int) (r3[fb] / c2[fb]); fg = (int) (g3[fb] / c2[fb]); fbb = (int) (b3[fb] / c2[fb]); }
            else {
                boolean light = (br * 299 + bg * 587 + bb * 114) / 1000 > 128;
                fr = fg = fbb = light ? 17 : 245;
            }
            o.put("bg", String.format(Locale.US, "#%02x%02x%02x", br, bg, bb));
            o.put("fg", String.format(Locale.US, "#%02x%02x%02x", fr, fg, fbb));
            o.put("u", Math.round(uniform * 100) / 100.0);
        } catch (Exception ignored) { }
    }

    /** รวมก้อนข้อความที่อยู่ติดกันในกรอบเดียวกัน (บรรทัดต่อกัน ซ้อนกันในแนวนอน) */
    private static void mergeBlocks(List<float[]> boxes, List<String> texts, String lang) {
        boolean cjk = lang.equals("ja") || lang.equals("zh");
        boolean changed = true;
        while (changed) {
            changed = false;
            outer:
            for (int i = 0; i < boxes.size(); i++) {
                for (int j = i + 1; j < boxes.size(); j++) {
                    float[] a = boxes.get(i), b = boxes.get(j);
                    float wa = a[2] - a[0], wb = b[2] - b[0], ha = a[3] - a[1], hb = b[3] - b[1];
                    float lh = Math.max(a[4], b[4]);
                    float ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);     // ซ้อนกันแนวนอน
                    float oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);     // ซ้อนกันแนวตั้ง
                    boolean stacked = ox > 0.25f * Math.min(wa, wb) && -oy < 0.9f * lh;      // บรรทัดบน-ล่าง
                    boolean columns = cjk && oy > 0.25f * Math.min(ha, hb) && -ox < 0.9f * lh   // คอลัมน์ตัวตั้ง
                            && ha > wa && hb > wb;
                    if (!stacked && !columns) continue;
                    String ta = texts.get(i), tb = texts.get(j);
                    String joined;
                    if (columns) joined = (a[0] > b[0]) ? ta + tb : tb + ta;     // ญี่ปุ่น/จีนตัวตั้ง อ่านขวาไปซ้าย
                    else {
                        String sep = cjk ? "" : " ";
                        joined = (a[1] <= b[1]) ? ta + sep + tb : tb + sep + ta;
                    }
                    boxes.set(i, new float[]{Math.min(a[0], b[0]), Math.min(a[1], b[1]),
                            Math.max(a[2], b[2]), Math.max(a[3], b[3]), lh});
                    texts.set(i, joined);
                    boxes.remove(j);
                    texts.remove(j);
                    changed = true;
                    break outer;
                }
            }
        }
    }

    /**
     * ขยายพื้นที่ลบตัวอักษรเดิมออกไปจนเกือบชนขอบช่องคำพูด (กรอบที่ตัวอ่านให้มามักแคบกว่าตัวอักษรจริงนิดหน่อย
     * ทำให้เห็นเศษตัวอักษรเดิมโผล่ที่ขอบ) ใช้เฉพาะช่องที่พื้นเป็นสีเรียบ
     */
    private static void growErase(Bitmap tile, Rect r, float k, float f, int offsetY, JSONObject o) {
        try {
            if (!o.has("bg") || o.optDouble("u", 0) < 0.6) return;
            int[] bg = rgb(o.getString("bg")), fg = rgb(o.getString("fg"));
            int tw = tile.getWidth(), th = tile.getHeight();
            int L = Math.round(r.left * k), T = Math.round(r.top * k), R = Math.round(r.right * k), B = Math.round(r.bottom * k);
            int w = R - L, h = B - T;
            if (w < 4 || h < 4) return;
            int mx = Math.round(h * 1.2f + w * 0.3f), my = Math.round(h * 0.8f) + 8;
            int minX = Math.max(0, L - mx), maxX = Math.min(tw - 1, R + mx);
            int minY = Math.max(0, T - my), maxY = Math.min(th - 1, B + my);
            int l = Math.max(minX, L), rr = Math.min(maxX, R), t = Math.max(minY, T), b = Math.min(maxY, B);
            // ขยายซ้าย-ขวาก่อน (ดูเฉพาะแถวที่มีตัวอักษร) แล้วค่อยบน-ล่าง
            while (l - 2 >= minX && lineOk(tile, l - 2, t, l - 2, b, bg, fg)) l -= 2;
            while (rr + 2 <= maxX && lineOk(tile, rr + 2, t, rr + 2, b, bg, fg)) rr += 2;
            while (t - 2 >= minY && lineOk(tile, l, t - 2, rr, t - 2, bg, fg)) t -= 2;
            while (b + 2 <= maxY && lineOk(tile, l, b + 2, rr, b + 2, bg, fg)) b += 2;
            int m = 3;                                       // ถอยจากเส้นขอบช่องเล็กน้อย
            if (l < L - m) l += m;
            if (rr > R + m) rr -= m;
            if (t < T - m) t += m;
            if (b > B + m) b -= m;
            o.put("ex0", l / k / f);
            o.put("ex1", rr / k / f);
            o.put("ey0", t / k / f + offsetY);
            o.put("ey1", b / k / f + offsetY);
        } catch (Exception ignored) { }
    }

    /**
     * สแกนหา "รูปทรงจริง" ของช่องคำพูด: flood fill จากพื้นสีเดียวรอบๆ ตัวอักษร
     * ไหลออกไปจนชนเส้นขอบช่อง แล้วเอากรอบสี่เหลี่ยมที่หุ้มพื้นที่นั้นพอดีมาเป็นขอบเขตลบ/ลงสี
     * แม่นกว่าการไล่ขยายทีละเส้น ทำให้คำแปลมีพื้นรองเต็มช่องจริง ไม่หลุดไปอยู่บนภาพ
     */
    private static void floodBubble(Bitmap tile, Rect r, float k, float f, int offsetY, JSONObject o) {
        try {
            if (!o.has("bg") || o.optDouble("u", 0) < 0.6) return;
            int[] bg = rgb(o.getString("bg"));
            int tw = tile.getWidth(), th = tile.getHeight();
            int L = Math.round(r.left * k), T = Math.round(r.top * k), R = Math.round(r.right * k), B = Math.round(r.bottom * k);
            int w = R - L, h = B - T;
            if (w < 6 || h < 6) return;
            int mx = Math.round(w * 1.1f + h * 0.7f), my = Math.round(h * 1.5f + w * 0.2f);
            int minX = Math.max(0, L - mx), maxX = Math.min(tw - 1, R + mx);
            int minY = Math.max(0, T - my), maxY = Math.min(th - 1, B + my);
            int ww = maxX - minX + 1, hh = maxY - minY + 1;
            if (ww < 8 || hh < 8) return;
            int step = Math.max(1, (int) Math.sqrt((double) ww * hh / 24000.0));   // จำกัดจุดสแกน ~24k
            int gw = (ww + step - 1) / step, gh = (hh + step - 1) / step;
            int tol = 60;                                             // ระยะสีที่ถือว่ายังเป็น "พื้นช่อง"
            boolean[] seen = new boolean[gw * gh];
            int[] qx = new int[gw * gh], qy = new int[gw * gh];
            int head = 0, tail = 0;
            // เมล็ด: จุดภายในกรอบตัวอักษรที่เป็นสีพื้น (เลี่ยงตรงตัวอักษร)
            for (int gy = 0; gy < gh; gy++) {
                int py = minY + gy * step;
                if (py < T || py > B || py >= th) continue;
                for (int gx = 0; gx < gw; gx++) {
                    int px = minX + gx * step;
                    if (px < L || px > R || px >= tw) continue;
                    if (dist(tile.getPixel(px, py), bg[0], bg[1], bg[2]) < 50) {
                        int id = gy * gw + gx;
                        if (!seen[id]) { seen[id] = true; qx[tail] = gx; qy[tail] = gy; tail++; }
                    }
                }
            }
            if (tail == 0) return;                                    // หาเมล็ดพื้นไม่เจอ
            int fx0 = gw, fx1 = -1, fy0 = gh, fy1 = -1;
            while (head < tail) {
                int cx = qx[head], cy = qy[head]; head++;
                if (cx < fx0) fx0 = cx;
                if (cx > fx1) fx1 = cx;
                if (cy < fy0) fy0 = cy;
                if (cy > fy1) fy1 = cy;
                for (int dir = 0; dir < 4; dir++) {
                    int nx = cx + (dir == 0 ? 1 : dir == 1 ? -1 : 0);
                    int ny = cy + (dir == 2 ? 1 : dir == 3 ? -1 : 0);
                    if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
                    int id = ny * gw + nx;
                    if (seen[id]) continue;
                    seen[id] = true;
                    int px = minX + nx * step, py = minY + ny * step;
                    if (px >= tw || py >= th) continue;
                    if (dist(tile.getPixel(px, py), bg[0], bg[1], bg[2]) < tol) {
                        qx[tail] = nx; qy[tail] = ny; tail++;
                    }
                }
            }
            if (fx1 < 0) return;
            // รั่ว: พื้นที่ไหลชนขอบหน้าต่างค้นหา = เส้นขอบช่องมีรู หรือพื้นช่องสีเดียวกับภาพ → ไม่เชื่อถือ
            boolean leak = (fx0 == 0 && minX > 0) || (fy0 == 0 && minY > 0)
                    || (fx1 == gw - 1 && maxX < tw - 1) || (fy1 == gh - 1 && maxY < th - 1);
            int rx0 = minX + fx0 * step, rx1 = minX + fx1 * step, ry0 = minY + fy0 * step, ry1 = minY + fy1 * step;
            // ต้องครอบกรอบตัวอักษรเดิมไว้เกือบหมด ไม่งั้นถือว่าสแกนพลาด
            boolean covers = rx0 <= L + 2 * step && rx1 >= R - 2 * step && ry0 <= T + 2 * step && ry1 >= B - 2 * step;
            if (leak || !covers) return;                             // ใช้ค่าจาก growErase เดิมแทน
            int m = 2;
            rx0 = Math.min(rx0 + m, L); rx1 = Math.max(rx1 - m, R);
            ry0 = Math.min(ry0 + m, T); ry1 = Math.max(ry1 - m, B);
            o.put("ex0", rx0 / k / f);
            o.put("ex1", rx1 / k / f);
            o.put("ey0", ry0 / k / f + offsetY);
            o.put("ey1", ry1 / k / f + offsetY);
            o.put("fb", 1);                                          // ตรวจเจอรูปทรงช่องจริง
        } catch (Exception ignored) { }
    }

    private static float at(float[] a, int i) {
        int n = a.length;
        return a[((i % n) + n) % n];
    }

    /**
     * หารูปทรงจริงของช่องคำพูดแบบละเอียด (ใช้ทำกล่องคำแปลให้ตรงช่อง): flood fill จากพื้นสีเดียว (cell จะผ่านได้เมื่อทุกพิกเซลใน cell เป็นสีพื้น
     * เส้นขอบบางจึงไม่หลุด) ถมรูตัวอักษร แล้วยิงรังสีหาขอบ ผลที่ใส่ใน o:
     *   shape = "rect" (ช่องสี่เหลี่ยม ใช้ ex0..ey1) หรือ "poly" (poly = [x,y,...] โพลีกอนเรียบ, sk = เส้นขอบที่ต้องลากทับ, oc = สีเส้นขอบ, lw = ความหนา)
     * ไม่ใส่อะไรเลยถ้ารั่ว/ไม่ใช่ช่องปิด (ฝั่งหน้าเว็บจะวาดช่องใหม่ทับแทน)
     */
    private static void shapeBubble(Bitmap tile, Rect r, float k, float f, int offsetY, JSONObject o) {
        try {
            if (!o.has("bg") || o.optDouble("u", 0) < 0.6) return;
            int[] bg = rgb(o.getString("bg"));
            int tw = tile.getWidth(), th = tile.getHeight();
            int tl = Math.round(r.left * k), tt = Math.round(r.top * k), tr = Math.round(r.right * k), tb = Math.round(r.bottom * k);
            int w = tr - tl, h = tb - tt;
            if (w < 6 || h < 6) return;
            int mx = Math.round(w * 1.1f + h * 0.7f), my = Math.round(h * 1.5f + w * 0.2f);
            int L = Math.max(0, tl - mx), T = Math.max(0, tt - my), R = Math.min(tw - 1, tr + mx), B = Math.min(th - 1, tb + my);
            int ww = R - L + 1, hh = B - T + 1;
            if (ww < 8 || hh < 8) return;
            int[] d = new int[ww * hh];
            tile.getPixels(d, 0, ww, L, T, ww, hh);
            final int TOL = 60;
            int step = Math.max(1, (int) Math.sqrt((double) ww * hh / 24000.0));
            int gw = (ww + step - 1) / step, gh = (hh + step - 1) / step;
            boolean[] ok = new boolean[gw * gh];
            for (int gy = 0; gy < gh; gy++)
                for (int gx = 0; gx < gw; gx++) {
                    boolean good = true;
                    int y1 = Math.min(hh, (gy + 1) * step), x1 = Math.min(ww, (gx + 1) * step);
                    for (int yy = gy * step; yy < y1 && good; yy++)
                        for (int xx = gx * step; xx < x1; xx++)
                            if (dist(d[yy * ww + xx], bg[0], bg[1], bg[2]) >= TOL) { good = false; break; }
                    ok[gy * gw + gx] = good;
                }
            boolean[] inn = new boolean[gw * gh];
            int[] q = new int[gw * gh];
            int head = 0, tail = 0;
            int gx0 = Math.max(0, (int) Math.floor((tl - L) / (float) step)), gx1 = Math.min(gw - 1, (int) Math.floor((tr - L) / (float) step));
            int gy0 = Math.max(0, (int) Math.floor((tt - T) / (float) step)), gy1 = Math.min(gh - 1, (int) Math.floor((tb - T) / (float) step));
            for (int gy = gy0; gy <= gy1; gy++)
                for (int gx = gx0; gx <= gx1; gx++) {
                    int id = gy * gw + gx;
                    if (ok[id] && !inn[id]) { inn[id] = true; q[tail++] = id; }
                }
            if (tail == 0) return;
            while (head < tail) {
                int id = q[head++], cx = id % gw, cy = id / gw;
                if (cx + 1 < gw && ok[id + 1] && !inn[id + 1]) { inn[id + 1] = true; q[tail++] = id + 1; }
                if (cx > 0 && ok[id - 1] && !inn[id - 1]) { inn[id - 1] = true; q[tail++] = id - 1; }
                if (cy + 1 < gh && ok[id + gw] && !inn[id + gw]) { inn[id + gw] = true; q[tail++] = id + gw; }
                if (cy > 0 && ok[id - gw] && !inn[id - gw]) { inn[id - gw] = true; q[tail++] = id - gw; }
            }
            // รั่ว: ไหลชนขอบหน้าต่าง (ที่ไม่ใช่ขอบภาพ) เป็นแนวกว้าง (หางช่องแคบๆ ไม่นับ)
            int bc = 0, per = 0;
            if (T > 0) { per += gw; for (int gx = 0; gx < gw; gx++) if (inn[gx]) bc++; }
            if (B < th - 1) { per += gw; for (int gx = 0; gx < gw; gx++) if (inn[(gh - 1) * gw + gx]) bc++; }
            if (L > 0) { per += gh; for (int gy = 0; gy < gh; gy++) if (inn[gy * gw]) bc++; }
            if (R < tw - 1) { per += gh; for (int gy = 0; gy < gh; gy++) if (inn[gy * gw + gw - 1]) bc++; }
            if (per > 0 && bc > Math.max(4, per * 0.06)) return;
            // ถมรูตัวอักษร
            boolean[] out = new boolean[gw * gh];
            head = 0; tail = 0;
            for (int gx = 0; gx < gw; gx++) {
                int a = gx, b = (gh - 1) * gw + gx;
                if (!inn[a] && !out[a]) { out[a] = true; q[tail++] = a; }
                if (!inn[b] && !out[b]) { out[b] = true; q[tail++] = b; }
            }
            for (int gy = 0; gy < gh; gy++) {
                int a = gy * gw, b = gy * gw + gw - 1;
                if (!inn[a] && !out[a]) { out[a] = true; q[tail++] = a; }
                if (!inn[b] && !out[b]) { out[b] = true; q[tail++] = b; }
            }
            while (head < tail) {
                int id = q[head++], cx = id % gw, cy = id / gw;
                int[] nb = {cx + 1 < gw ? id + 1 : -1, cx > 0 ? id - 1 : -1, cy + 1 < gh ? id + gw : -1, cy > 0 ? id - gw : -1};
                for (int n : nb) if (n >= 0 && !inn[n] && !out[n]) { out[n] = true; q[tail++] = n; }
            }
            long area = 0;
            int mx0 = gw, mx1 = -1, my0 = gh, my1 = -1;
            for (int gy = 0; gy < gh; gy++)
                for (int gx = 0; gx < gw; gx++)
                    if (!out[gy * gw + gx]) {
                        area++;
                        if (gx < mx0) mx0 = gx;
                        if (gx > mx1) mx1 = gx;
                        if (gy < my0) my0 = gy;
                        if (gy > my1) my1 = gy;
                    }
            if (mx1 < 0) return;
            double areaPx = (double) area * step * step;
            if (areaPx > 0.6 * tw * th || areaPx < 0.5 * w * h) return;
            if (L + mx0 * step > tl + 2 * step || L + (mx1 + 1) * step < tr - 2 * step
                    || T + my0 * step > tt + 2 * step || T + (my1 + 1) * step < tb - 2 * step) return;     // ต้องครอบข้อความเดิม
            float cx = Math.min(gw - 1f, Math.max(0f, ((tl + tr) / 2f - L) / step));
            float cy = Math.min(gh - 1f, Math.max(0f, ((tt + tb) / 2f - T) / step));
            if (out[(int) Math.floor(cy) * gw + (int) Math.floor(cx)]) {
                cx = (mx0 + mx1 + 1) / 2f; cy = (my0 + my1 + 1) / 2f;
                if (out[(int) Math.floor(cy) * gw + (int) Math.floor(cx)]) return;
            }
            // ช่องสี่เหลี่ยม: เต็มกรอบเกือบหมด → กล่องสี่เหลี่ยมทึบ ไม่ต้องใช้โพลีกอน
            if (area >= 0.88 * (mx1 - mx0 + 1) * (my1 - my0 + 1)) {
                int rx0 = L + mx0 * step + 2, ry0 = T + my0 * step + 2, rx1 = L + (mx1 + 1) * step - 2, ry1 = T + (my1 + 1) * step - 2;
                o.put("shape", "rect");
                o.put("ex0", rx0 / k / f);
                o.put("ex1", rx1 / k / f);
                o.put("ey0", ry0 / k / f + offsetY);
                o.put("ey1", ry1 / k / f + offsetY);
                return;
            }
            final int N = 120;
            float px0 = L + cx * step, py0 = T + cy * step;
            float[] raw = new float[N];
            for (int i = 0; i < N; i++) {
                double a = i * 2 * Math.PI / N, dx = Math.cos(a), dy = Math.sin(a);
                float rr = 0;
                while (true) {
                    int gx = (int) Math.floor(cx + dx * (rr + 0.5)), gy = (int) Math.floor(cy + dy * (rr + 0.5));
                    if (gx < 0 || gy < 0 || gx >= gw || gy >= gh || out[gy * gw + gx]) break;
                    rr += 0.5f;
                }
                float rp = Math.max(0f, rr * step - 1.5f * step);
                float lim = rr * step + 1.5f * step;
                while (rp < lim) {
                    int xx = Math.round((float) (px0 + dx * (rp + 0.5))) - L, yy = Math.round((float) (py0 + dy * (rp + 0.5))) - T;
                    if (xx < 0 || yy < 0 || xx >= ww || yy >= hh) break;
                    if (dist(d[yy * ww + xx], bg[0], bg[1], bg[2]) >= TOL) break;
                    rp += 0.5f;
                }
                raw[i] = rp;
            }
            float[] rf = new float[N], rs = new float[N], ra = new float[N], rmed = new float[N];
            for (int i = 0; i < N; i++)
                rf[i] = Math.min(Math.min(Math.min(at(raw, i - 2), at(raw, i - 1)), Math.min(raw[i], at(raw, i + 1))), at(raw, i + 2));
            for (int i = 0; i < N; i++) rs[i] = (at(rf, i - 1) + rf[i] + at(rf, i + 1)) / 3f;
            for (int i = 0; i < N; i++) ra[i] = (at(raw, i - 2) + at(raw, i - 1) + raw[i] + at(raw, i + 1) + at(raw, i + 2)) / 5f;
            float[] win = new float[13];
            for (int i = 0; i < N; i++) {
                for (int kk = -6; kk <= 6; kk++) win[kk + 6] = at(raw, i + kk);
                java.util.Arrays.sort(win);
                rmed[i] = win[6];
            }
            boolean[] good = new boolean[N];
            for (int i = 0; i < N; i++) good[i] = raw[i] - rmed[i] <= Math.max(4f, Math.max(step * 1.5f, rmed[i] * 0.03f));
            float lw = Math.max(2.2f, tw * 0.0035f);
            List<Float> devs = new ArrayList<>();
            for (int i = 0; i < N; i++) if (good[i] && raw[i] > ra[i]) devs.add(raw[i] - ra[i]);
            if (!devs.isEmpty()) {
                java.util.Collections.sort(devs);
                lw = Math.max(lw, Math.min(8f, devs.get((int) (devs.size() * 0.9)) * 1.25f + 1.2f));
            }
            // สีเส้นขอบ: พิกเซลเข้มสุดในแถบนอกขอบ ถ้าเข้มสม่ำเสมอค่อยลากเส้นทับ
            List<int[]> samp = new ArrayList<>();
            for (int i = 0; i < N; i += 2) {
                if (!good[i]) continue;
                double a = i * 2 * Math.PI / N, dx = Math.cos(a), dy = Math.sin(a);
                int best = -1;
                float bl = 1e9f;
                for (int t = 0; t <= 4 + step; t++) {
                    int xx = Math.round((float) (px0 + dx * (raw[i] + t))) - L, yy = Math.round((float) (py0 + dy * (raw[i] + t))) - T;
                    if (xx < 0 || yy < 0 || xx >= ww || yy >= hh) break;
                    int p = d[yy * ww + xx];
                    float lm = ((p >> 16) & 255) * 0.299f + ((p >> 8) & 255) * 0.587f + (p & 255) * 0.114f;
                    if (lm < bl) { bl = lm; best = p; }
                }
                if (best != -1) samp.add(new int[]{(best >> 16) & 255, (best >> 8) & 255, best & 255});
            }
            String oc = null;
            if (samp.size() >= 12) {
                int[] med = new int[3];
                for (int c = 0; c < 3; c++) {
                    int[] vals = new int[samp.size()];
                    for (int i = 0; i < vals.length; i++) vals[i] = samp.get(i)[c];
                    java.util.Arrays.sort(vals);
                    med[c] = vals[vals.length >> 1];
                }
                int dark = 0;
                for (int[] sp : samp) if (sp[0] * 0.299 + sp[1] * 0.587 + sp[2] * 0.114 < 110) dark++;
                if (dark >= 0.6 * samp.size() && med[0] * 0.299 + med[1] * 0.587 + med[2] * 0.114 < 110)
                    oc = String.format(Locale.US, "#%02x%02x%02x", med[0], med[1], med[2]);
            }
            JSONArray poly = new JSONArray();
            float bx0 = 1e9f, by0 = 1e9f, bx1 = -1e9f, by1 = -1e9f;
            for (int i = 0; i < N; i++) {
                double a = i * 2 * Math.PI / N;
                float rad = ((oc != null && good[i]) ? ra[i] : rs[i]) + 0.3f;
                float x = (float) (px0 + Math.cos(a) * rad), y = (float) (py0 + Math.sin(a) * rad);
                bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
                poly.put(Math.round(x / k / f * 10) / 10.0);
                poly.put(Math.round((y / k / f + offsetY) * 10) / 10.0);
            }
            JSONArray sk = new JSONArray();
            if (oc != null) {
                int start = -1;
                for (int i = 0; i <= 2 * N; i++) {
                    boolean g = good[i % N];
                    if (g && start < 0) start = i;
                    if ((!g || i == 2 * N) && start >= 0) {
                        if (i - start >= 6 && start < N) {
                            JSONArray run = new JSONArray();
                            for (int kk = start; kk < Math.min(i, start + N); kk++) {
                                int j = kk % N;
                                double a = j * 2 * Math.PI / N;
                                float rad = ra[j] + lw * 0.45f;
                                run.put(Math.round((px0 + Math.cos(a) * rad) / k / f * 10) / 10.0);
                                run.put(Math.round(((py0 + Math.sin(a) * rad) / k / f + offsetY) * 10) / 10.0);
                            }
                            sk.put(run);
                        }
                        start = -1;
                    }
                }
                o.put("oc", oc);
            }
            o.put("shape", "poly");
            o.put("poly", poly);
            o.put("sk", sk);
            o.put("lw", Math.round(lw / k / f * 10) / 10.0);
            o.put("ex0", bx0 / k / f);
            o.put("ex1", bx1 / k / f);
            o.put("ey0", by0 / k / f + offsetY);
            o.put("ey1", by1 / k / f + offsetY);
        } catch (Exception ignored) { }
    }

    /**
     * ตัวสำรองเมื่อ floodBubble/shapeBubble ไม่เจอรูปทรง (เช่น กล่องบรรยายสี่เหลี่ยมที่มีเส้นขอบวางบนภาพวาด):
     * ไล่สแกนออกไปจากข้อความทั้ง 4 ด้านจนเจอ "เส้นขอบเข้มต่อเนื่อง" แล้วเอาพื้นที่ในกรอบนั้นเป็นช่องจริง
     * ต้องเจอครบ 4 ด้าน เส้นขอบตรงยาวเต็มด้าน และในกรอบเป็นสีพื้นเป็นส่วนใหญ่ ไม่งั้นไม่ทำอะไร
     * ผลที่ใส่ใน o: shape="rect", ex0..ey1 = พื้นที่ในกรอบ (ไม่รวมเส้นขอบ จึงไม่ทับเส้นขอบเดิมของภาพ)
     */
    private static void frameBubble(Bitmap tile, Rect r, float k, float f, int offsetY, JSONObject o) {
        try {
            if (o.has("shape")) return;
            int tw = tile.getWidth(), th = tile.getHeight();
            int L = Math.max(0, Math.round(r.left * k)), T = Math.max(0, Math.round(r.top * k));
            int R = Math.min(tw - 1, Math.round(r.right * k)), B = Math.min(th - 1, Math.round(r.bottom * k));
            int w = R - L, h = B - T;
            if (w < 8 || h < 8) return;
            // สีพื้นกรอบ = สีที่พบมากสุดในกรอบข้อความ (ตัวอักษรเป็นส่วนน้อย)
            int[] cnt = new int[4096];
            long[] rs = new long[4096], gs = new long[4096], bs = new long[4096];
            int n = 0, sx = Math.max(1, w / 50), sy = Math.max(1, h / 25);
            for (int y = T; y <= B; y += sy)
                for (int x = L; x <= R; x += sx) {
                    int p = tile.getPixel(x, y);
                    int rr = (p >> 16) & 255, gg = (p >> 8) & 255, bb = p & 255;
                    int q = ((rr >> 4) << 8) | ((gg >> 4) << 4) | (bb >> 4);
                    cnt[q]++; rs[q] += rr; gs[q] += gg; bs[q] += bb; n++;
                }
            int best = 0;
            for (int i = 1; i < 4096; i++) if (cnt[i] > cnt[best]) best = i;
            if (n == 0 || cnt[best] < 0.4f * n) return;
            int br = (int) (rs[best] / cnt[best]), bg = (int) (gs[best] / cnt[best]), bb0 = (int) (bs[best] / cnt[best]);
            int maxD = Math.max(w, h) + 24;
            int dl = scanFrame(tile, L, T, R, B, 0, br, bg, bb0, maxD);
            int dr = scanFrame(tile, L, T, R, B, 1, br, bg, bb0, maxD);
            int dt = scanFrame(tile, L, T, R, B, 2, br, bg, bb0, maxD);
            int db = scanFrame(tile, L, T, R, B, 3, br, bg, bb0, maxD);
            if (dl < 0 || dr < 0 || dt < 0 || db < 0) return;
            int bx0 = L - dl, bx1 = R + dr, by0 = T - dt, by1 = B + db;          // ตำแหน่งเส้นขอบ (พิกเซลแรกที่เจอ)
            if (bx0 < 0 || by0 < 0 || bx1 >= tw || by1 >= th) return;
            if ((double) (bx1 - bx0) * (by1 - by0) > 0.6 * tw * th) return;
            // เส้นขอบต้องตรงยาวเต็มด้าน (ไม่ใช่แค่จุดเข้มๆ ในภาพวาด)
            int ex = Math.max(2, (bx1 - bx0) / 20), ey = Math.max(2, (by1 - by0) / 20);
            if (borderFrac(tile, bx0 + ex, by0, bx1 - ex, by0, 0, 1, br, bg, bb0) < 0.85f) return;
            if (borderFrac(tile, bx0 + ex, by1, bx1 - ex, by1, 0, -1, br, bg, bb0) < 0.85f) return;
            if (borderFrac(tile, bx0, by0 + ey, bx0, by1 - ey, 1, 0, br, bg, bb0) < 0.85f) return;
            if (borderFrac(tile, bx1, by0 + ey, bx1, by1 - ey, -1, 0, br, bg, bb0) < 0.85f) return;
            // ในกรอบต้องเป็นสีพื้นเป็นส่วนใหญ่ (ที่เหลือคือตัวอักษร)
            int near = 0, tot = 0, ix = Math.max(1, (bx1 - bx0) / 50), iy = Math.max(1, (by1 - by0) / 25);
            for (int y = by0 + 4; y < by1 - 3; y += iy)
                for (int x = bx0 + 4; x < bx1 - 3; x += ix) {
                    tot++;
                    if (dist(tile.getPixel(x, y), br, bg, bb0) < 60) near++;
                }
            if (tot < 12 || near < 0.6f * tot) return;
            int m = 3;                                                          // ถอยจากเส้นขอบ ไม่ทับเส้น
            int rx0 = bx0 + m, rx1 = bx1 - m, ry0 = by0 + m, ry1 = by1 - m;
            rx0 = Math.min(rx0, L); rx1 = Math.max(rx1, R); ry0 = Math.min(ry0, T); ry1 = Math.max(ry1, B);
            o.put("shape", "rect");
            o.put("ex0", rx0 / k / f);
            o.put("ex1", rx1 / k / f);
            o.put("ey0", ry0 / k / f + offsetY);
            o.put("ey1", ry1 / k / f + offsetY);
            o.put("bg", String.format(Locale.US, "#%02x%02x%02x", br, bg, bb0));
            o.put("u", 0.95);
            o.put("fb", 1);
        } catch (Exception ignored) { }
    }

    /** เส้นตรงนี้เป็นเส้นขอบไหม: สัดส่วนจุดที่ต่างจากสีพื้นมาก (เข้มชัด) */
    private static float borderFrac(Bitmap tile, int x1, int y1, int x2, int y2, int ix, int iy, int br, int bg, int bb) {
        int steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
        if (steps < 1) return 0f;
        int st = Math.max(1, steps / 80), n = 0, hit = 0;
        for (int s = 0; s <= steps; s += st) {
            int x = x1 + (x2 - x1) * s / steps, y = y1 + (y2 - y1) * s / steps;
            n++;
            boolean any = false;
            // เส้นขอบอาจเอียง/หนา 1-3 พิกเซล: ดูเพื่อนบ้านข้างๆ ด้วย
            for (int d = -1; d <= 1 && !any; d++) {
                int xx = (y1 == y2) ? x : x + d, yy = (y1 == y2) ? y + d : y;
                if (xx < 0 || yy < 0 || xx >= tile.getWidth() || yy >= tile.getHeight()) continue;
                if (dist(tile.getPixel(xx, yy), br, bg, bb) >= 150) any = true;
            }
            // ด้านในของเส้นขอบ (ห่างเข้าไป 4 พิกเซล) ต้องเป็นสีพื้นกรอบด้วย ไม่งั้นเป็นแค่ส่วนมืดของภาพนอกวงคำพูดโค้งๆ
            int px = x + 4 * ix, py = y + 4 * iy;
            if (any && px >= 0 && py >= 0 && px < tile.getWidth() && py < tile.getHeight()
                    && dist(tile.getPixel(px, py), br, bg, bb) < 60) hit++;
        }
        return (float) hit / n;
    }

    /**
     * ไล่ออกจากกรอบข้อความไปทิศหนึ่ง (0=ซ้าย 1=ขวา 2=บน 3=ล่าง) จนเจอเส้นขอบเข้มต่อเนื่อง
     * คืนระยะจากกรอบข้อความถึงเส้นขอบ หรือ -1 ถ้าก่อนถึงเส้นขอบเจอพื้นไม่ใช่สีพื้นกรอบ (ทะลุไปในภาพวาด)
     */
    private static int scanFrame(Bitmap tile, int L, int T, int R, int B, int dir, int br, int bg, int bb, int maxD) {
        int tw = tile.getWidth(), th = tile.getHeight(), bad = 0;
        for (int off = 2; off <= maxD; off++) {
            int x1, y1, x2, y2;
            if (dir == 0) { x1 = x2 = L - off; y1 = T; y2 = B; }
            else if (dir == 1) { x1 = x2 = R + off; y1 = T; y2 = B; }
            else if (dir == 2) { y1 = y2 = T - off; x1 = L; x2 = R; }
            else { y1 = y2 = B + off; x1 = L; x2 = R; }
            if (x1 < 0 || y1 < 0 || x2 >= tw || y2 >= th || x1 >= tw || y1 >= th) return -1;
            int steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)), st = Math.max(1, steps / 40), n = 0, edge = 0, near = 0;
            for (int s = 0; s <= steps; s += st) {
                int x = x1 + (steps == 0 ? 0 : (x2 - x1) * s / steps), y = y1 + (steps == 0 ? 0 : (y2 - y1) * s / steps);
                int d = dist(tile.getPixel(x, y), br, bg, bb);
                n++;
                if (d >= 150) edge++; else if (d < 60) near++;
            }
            if (n > 0 && edge >= 0.8f * n) return off;                 // เจอเส้นขอบ
            if (n > 0 && near < 0.35f * n) { if (++bad > 4) return -1; } else bad = 0;   // ทะลุไปเจอภาพวาด
        }
        return -1;
    }

    private static int[] rgb(String hex) {
        int v = Integer.parseInt(hex.substring(1), 16);
        return new int[]{(v >> 16) & 255, (v >> 8) & 255, v & 255};
    }

    /** เส้นนี้อยู่ในช่องคำพูดไหม: เกือบทุกจุดเป็นสีพื้น หรือสีตัวอักษร หรือสีระหว่างสองสีนี้ (ขอบตัวอักษรที่เกลี่ยสี) */
    private static boolean lineOk(Bitmap tile, int x1, int y1, int x2, int y2, int[] bg, int[] fg) {
        int steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
        int st = Math.max(1, steps / 80);
        int vx = fg[0] - bg[0], vy = fg[1] - bg[1], vz = fg[2] - bg[2];
        int vv = Math.max(1, vx * vx + vy * vy + vz * vz);
        int n = 0, ok = 0, bgN = 0;
        for (int s = 0; s <= steps; s += st) {
            int x = x1 + (steps == 0 ? 0 : (x2 - x1) * s / steps), y = y1 + (steps == 0 ? 0 : (y2 - y1) * s / steps);
            int p = tile.getPixel(x, y);
            int w0 = ((p >> 16) & 255) - bg[0], w1 = ((p >> 8) & 255) - bg[1], w2 = (p & 255) - bg[2];
            float pos = Math.max(0f, Math.min(1f, (w0 * vx + w1 * vy + w2 * vz) / (float) vv));
            float off = Math.abs(w0 - pos * vx) + Math.abs(w1 - pos * vy) + Math.abs(w2 - pos * vz);
            n++;
            if (off < 70) { ok++; if (pos < 0.25f) bgN++; }
        }
        return n > 0 && ok >= 0.97f * n && bgN >= 0.15f * n;
    }

    private static int dist(int p, int r, int g, int b) {
        return Math.abs(((p >> 16) & 255) - r) + Math.abs(((p >> 8) & 255) - g) + Math.abs((p & 255) - b);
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
