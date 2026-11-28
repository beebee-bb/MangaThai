package com.mangathai.reader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** แปลด้วย Gemini: ให้ AI ดูภาพก่อน แล้วแปลให้เข้ากับแนวเรื่องและความสัมพันธ์ของตัวละคร */
final class Ai {

    private Ai() { }

    static final String[] GENRE_CODES = {"auto", "fantasy", "wuxia", "palace", "modern", "school", "action", "romance"};
    static final String[] GENRE_NAMES = {"ให้ AI ดูเอง", "แฟนตาซี/ขุนนางตะวันตก", "จีนกำลังภายใน/เซียน",
            "จีนย้อนยุค/ในวัง", "ยุคปัจจุบัน", "โรงเรียน/วัยรุ่น", "แอ็กชัน/ต่อสู้", "โรแมนติก"};

    /** การตั้งค่าที่ใช้ต่องานหนึ่งงาน */
    static final class Config {
        String key, model, genre, glossary, notes, seriesKey;
    }

    static final class Result {
        final Map<Integer, String> lines = new HashMap<>();
        String notes;
    }

    static final class QuotaException extends IOException {
        final boolean daily;
        QuotaException(String m, boolean daily) { super(m); this.daily = daily; }
    }

    private static String genreGuide(String g) {
        switch (g) {
            case "fantasy":
                return "แนวแฟนตาซี/ขุนนาง/ราชวงศ์ตะวันตก: ใช้สำนวนแบบนิยายแปลแฟนตาซีไทย เช่น ข้า เจ้า ท่าน ฝ่าบาท "
                        + "ท่านดยุค ท่านเคานต์ ท่านหญิง คุณหนู ท่านพี่ ท่านพ่อ ท่านแม่ ผู้ติดตามพูดกับเจ้านายใช้ กระผม/ข้าน้อย/หม่อมฉัน "
                        + "และลงท้าย ขอรับ/เจ้าค่ะ ตามฐานะ คนสนิทกันหรือคนธรรมดาพูดเป็นกันเองได้";
            case "wuxia":
                return "แนวจีนกำลังภายใน/เซียน/บำเพ็ญเพียร: ใช้ ข้า เจ้า ข้าน้อย ท่าน ผู้อาวุโส ศิษย์พี่ ศิษย์น้อง "
                        + "ศิษย์พี่ใหญ่ ท่านอาจารย์ เจ้าสำนัก ประมุข ใต้เท้า สหาย คุณชาย แม่นาง ชื่อวิชา/ระดับพลัง/สำนักแปลแบบนิยายจีนไทย "
                        + "(เช่น ปราณ ลมปราณ ขั้นรากฐาน) ชื่อคนใช้เสียงจีนกลางแบบที่นิยายแปลไทยใช้";
            case "palace":
                return "แนวจีนย้อนยุค/ในวัง/ราชสำนัก: ใช้ ฝ่าบาท เสด็จพ่อ เสด็จแม่ องค์ชาย องค์หญิง พระสนม ไทเฮา ฮองเฮา "
                        + "หม่อมฉัน กระหม่อม ข้าน้อย บ่าว นายท่าน ฮูหยิน คุณหนู ท่านแม่ทัพ ใต้เท้า ลงท้าย เพคะ/พ่ะย่ะค่ะ ตามฐานะ";
            case "modern":
                return "แนวยุคปัจจุบัน: ใช้ภาษาพูดไทยสมัยนี้ เลือกสรรพนามตามเพศ อายุ และความสนิท เช่น ผม/ฉัน/เรา "
                        + "คุณ/นาย/เธอ/แก ที่ทำงานใช้ คุณ+ชื่อ หรือ หัวหน้า ต่อท้ายแบบญี่ปุ่นอย่าง -ซัง -คุง -จัง "
                        + "แปลเป็น คุณ…/นาย…/…จัง หรือคงไว้เมื่อเป็นชื่อเล่น ลงท้าย ครับ/ค่ะ/นะ/จ้ะ ให้เป็นธรรมชาติ";
            case "school":
                return "แนวโรงเรียน/วัยรุ่น: ภาษาพูดวัยรุ่นไทย เป็นกันเอง เช่น เรา แก นาย ยัย ตัวเอง รุ่นพี่ รุ่นน้อง อาจารย์ "
                        + "คำลงท้าย อ่ะ นะ เนอะ ป่ะ ได้ คุยกับครูหรือรุ่นพี่ให้สุภาพขึ้น";
            case "action":
                return "แนวแอ็กชัน/ต่อสู้: ประโยคสั้น ห้วน ดุดัน ได้อารมณ์ ตัวร้ายหรือคนเถื่อนพูดหยาบได้ เช่น ข้า/แก กู/มึง "
                        + "ตามความรุนแรงของต้นฉบับ ท่าโจมตีและเสียงเอฟเฟกต์แปลให้สั้นและมีพลัง";
            case "romance":
                return "แนวโรแมนติก: สำนวนนุ่มนวล ละมุน แสดงอารมณ์ความรู้สึกชัด เลือกสรรพนามตามความสัมพันธ์ "
                        + "(เช่น คนรักอาจใช้ เค้า/ตัวเอง หรือ ผม/คุณ) และตามยุคสมัยในภาพ";
            default:
                return "ยังไม่รู้แนวเรื่อง: ดูจากภาพ (เสื้อผ้า ฉาก ยุคสมัย) และบันทึกเรื่อง แล้วเลือกสำนวนให้เหมาะ "
                        + "เช่น แฟนตาซีตะวันตกใช้ ข้า/เจ้า/ท่าน/ฝ่าบาท จีนกำลังภายในใช้ ศิษย์พี่/ศิษย์น้อง/ท่านอาจารย์ "
                        + "ยุคปัจจุบันใช้ ฉัน/ผม/คุณ/นาย/เธอ";
        }
    }

    private static String langName(String lang) {
        switch (lang) {
            case "ja": return "Japanese";
            case "ko": return "Korean";
            case "zh": return "Chinese";
            default: return "English";
        }
    }

    private static final String SYSTEM =
            "You are a professional Thai translator of manga, manhwa, manhua and comics, writing like the best Thai "
          + "fan translators and licensed Thai publishers.\n"
          + "STEP 1 - Analyse the image first: setting and era, genre, who is speaking in each numbered bubble "
          + "(use bubble tails, position and faces), each speaker's gender, age, social rank, and how they relate to "
          + "the listener (master/disciple, noble/servant, siblings, lovers, rivals, friends, strangers). "
          + "The OCR text may contain mistakes or be split oddly: read the image to correct it.\n"
          + "STEP 2 - Translate every numbered text into natural, fluent Thai. Choose pronouns, honorifics and sentence "
          + "endings (ครับ/ค่ะ/ขอรับ/เจ้าค่ะ/เพคะ/นะ/จ้ะ ...) that fit the genre, the speaker and the relationship. "
          + "Stay consistent with the story notes and glossary (same names, same way characters address each other). "
          + "Keep each line about as short as the original so it fits the speech bubble. Translate sound effects "
          + "briefly (e.g. ตูม! ฟิ้ว). Never add explanations. If a text is not real text (noise), return an empty string.\n"
          + "STEP 3 - Update the story notes: a short Thai summary of genre/setting and the main characters "
          + "(Thai name, gender, role, how they address others and are addressed). Merge with the previous notes, "
          + "keep the important parts, max 900 characters.\n"
          + "Reply with JSON only: {\"notes\": \"...\", \"lines\": [{\"id\": 0, \"th\": \"...\"}]}";

    static Result translate(Config c, String jpegBase64, List<String> texts, List<float[]> centers,
                            String lang, String userAgent) throws IOException {
        StringBuilder u = new StringBuilder();
        u.append("Source language: ").append(langName(lang)).append("\n");
        u.append("Genre / style guide (Thai): ").append(genreGuide(c.genre == null ? "auto" : c.genre)).append("\n");
        if (c.glossary != null && !c.glossary.trim().isEmpty())
            u.append("Glossary - always use these (original = Thai):\n").append(c.glossary.trim()).append("\n");
        u.append("Story notes so far: ").append(c.notes == null || c.notes.trim().isEmpty() ? "(none yet)" : c.notes.trim()).append("\n");
        u.append("Texts found in the image (id, position as % from left/top, OCR text):\n");
        for (int i = 0; i < texts.size(); i++) {
            float[] p = centers.get(i);
            u.append(String.format(Locale.US, "[%d] (x%d%%, y%d%%) %s\n", i, Math.round(p[0] * 100), Math.round(p[1] * 100), texts.get(i)));
        }

        try {
            JSONObject body = new JSONObject();
            body.put("systemInstruction", new JSONObject().put("parts",
                    new JSONArray().put(new JSONObject().put("text", SYSTEM))));
            JSONArray parts = new JSONArray();
            parts.put(new JSONObject().put("inlineData",
                    new JSONObject().put("mimeType", "image/jpeg").put("data", jpegBase64)));
            parts.put(new JSONObject().put("text", u.toString()));
            body.put("contents", new JSONArray().put(new JSONObject().put("role", "user").put("parts", parts)));
            body.put("generationConfig", new JSONObject()
                    .put("temperature", 0.5)
                    .put("responseMimeType", "application/json"));

            String model = (c.model == null || c.model.trim().isEmpty()) ? "gemini-flash-lite-latest" : c.model.trim();
            URL url = new URL("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent");
            HttpURLConnection con = (HttpURLConnection) url.openConnection();
            try {
                con.setConnectTimeout(15000);
                con.setReadTimeout(90000);
                con.setDoOutput(true);
                con.setRequestMethod("POST");
                con.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                con.setRequestProperty("x-goog-api-key", c.key.trim());
                if (userAgent != null) con.setRequestProperty("User-Agent", userAgent);
                byte[] out = body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = con.getOutputStream()) { os.write(out); }

                int code = con.getResponseCode();
                InputStream es = code >= 400 ? con.getErrorStream() : con.getInputStream();
                String resp = es == null ? "" : new String(readAll(es), StandardCharsets.UTF_8);
                if (code == 429) {
                    boolean daily = resp.toLowerCase(Locale.US).contains("per day") || resp.contains("PerDay");
                    throw new QuotaException(daily ? "AI ใช้ครบโควต้าของวันนี้แล้ว" : "ส่งถี่เกินไป รอสักครู่", daily);
                }
                if (code == 400 && resp.contains("API_KEY")) throw new IOException("คีย์ Gemini ไม่ถูกต้อง");
                if (code == 403) throw new IOException("คีย์ Gemini ใช้ไม่ได้ (403)");
                if (code == 404) throw new IOException("ไม่พบโมเดล " + model);
                if (code != 200) throw new IOException("Gemini ตอบกลับ " + code);

                JSONObject j = new JSONObject(resp);
                JSONArray cands = j.optJSONArray("candidates");
                if (cands == null || cands.length() == 0) throw new IOException("Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)");
                JSONArray rp = cands.getJSONObject(0).getJSONObject("content").getJSONArray("parts");
                StringBuilder text = new StringBuilder();
                for (int i = 0; i < rp.length(); i++) {
                    JSONObject p = rp.getJSONObject(i);
                    if (!p.optBoolean("thought", false)) text.append(p.optString("text", ""));
                }
                String t = text.toString().trim();
                if (t.startsWith("```")) {
                    t = t.replaceFirst("^```[a-zA-Z]*", "");
                    int end = t.lastIndexOf("```");
                    if (end >= 0) t = t.substring(0, end);
                }
                int a = t.indexOf('{'), b = t.lastIndexOf('}');
                if (a < 0 || b <= a) throw new IOException("อ่านคำตอบ AI ไม่ได้");
                JSONObject r = new JSONObject(t.substring(a, b + 1));

                Result res = new Result();
                res.notes = r.optString("notes", null);
                JSONArray lines = r.optJSONArray("lines");
                if (lines != null) {
                    for (int i = 0; i < lines.length(); i++) {
                        JSONObject l = lines.optJSONObject(i);
                        if (l == null) continue;
                        res.lines.put(l.optInt("id", -1), l.optString("th", ""));
                    }
                }
                return res;
            } finally {
                con.disconnect();
            }
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("อ่านคำตอบ AI ไม่ได้");
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        try {
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        } finally {
            in.close();
        }
        return out.toByteArray();
    }

    /** ใช้แยกเรื่อง: เว็บ + 2 ส่วนแรกของที่อยู่ เช่น site.com/manga/one-piece */
    static String seriesKey(String pageUrl) {
        try {
            URL u = new URL(pageUrl);
            String[] seg = u.getPath().split("/");
            StringBuilder sb = new StringBuilder(u.getHost());
            int added = 0;
            for (String s : seg) {
                if (s.isEmpty()) continue;
                if (s.matches("(?i).*(chapter|ch|ep|episode|ตอน)[-_]?\\d+.*") || s.matches("\\d+")) break;
                sb.append('/').append(s);
                if (++added == 2) break;
            }
            return sb.toString();
        } catch (Exception e) {
            return "default";
        }
    }
}
