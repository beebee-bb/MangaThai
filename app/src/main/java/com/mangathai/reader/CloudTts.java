package com.mangathai.reader;

import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * เสียงอ่านจากคลาวด์ (ทางเลือก) คืนไฟล์เสียง MP3 เพื่อเล่นด้วย MediaPlayer
 * - openai: POST /v1/audio/speech
 * - gcloud: Google Cloud Text-to-Speech (มีเสียงไทยแบบ neural)
 * เลือกเสียงตามเพศผู้พูดที่ AI ตรวจได้ (m=ชาย, f=หญิง, n=บรรยาย)
 */
final class CloudTts {

    private CloudTts() { }

    /** รุ่น Gemini TTS ที่ลองตามลำดับ (3.1 Flash TTS พรีวิวมีชั้นฟรี, 2.5 เป็นรุ่นก่อนหน้า) */
    static final String[] GEMINI_MODELS = {"gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"};
    static final String[] SOURCES = {"device", "gemini", "openai", "gcloud"};
    static final String[] SOURCE_NAMES = {"เสียงในเครื่อง (ฟรี)", "เสียง Gemini (อารมณ์ + แยกตัวละคร)", "เสียงคลาวด์ OpenAI", "เสียงคลาวด์ Google Cloud (มีเสียงไทย)"};

    static String sourceName(String s) {
        for (int i = 0; i < SOURCES.length; i++) if (SOURCES[i].equals(s)) return SOURCE_NAMES[i];
        return SOURCE_NAMES[0];
    }

    /** ค่ายเสียงที่ใช้ในรายการสำรอง (ไม่รวมเสียงในเครื่อง) */
    static boolean isCloud(String s) { return "gemini".equals(s) || "openai".equals(s) || "gcloud".equals(s); }

    /** ข้อผิดพลาดที่ไม่ควรลองซ้ำกับคีย์นี้อีก (คีย์ผิด/โควต้าเต็ม) */
    static boolean isFatalKeyError(String msg) {
        return msg != null && (msg.contains("ไม่ถูกต้อง") || msg.contains("โควต้า") || msg.contains("ยังไม่ได้ใส่คีย์"));
    }

    static String keyHint(String source) {
        if ("gemini".equals(source)) return "เว้นว่าง = ใช้คีย์ Gemini ที่ตั้งไว้ในช่องแปล (โควตาฟรีของ Google AI Studio)";
        if ("openai".equals(source)) return "คีย์ OpenAI (เว้นว่าง = ใช้คีย์ OpenAI ที่ตั้งไว้ในช่องแปล)";
        if ("gcloud".equals(source)) return "คีย์ Google Cloud (เปิด Cloud Text-to-Speech API ก่อน) https://console.cloud.google.com";
        return "";
    }

    /** คืนไฟล์เสียง (MP3 หรือ WAV) ของข้อความหนึ่งบรรทัด */
    static byte[] synth(String source, String key, String text, char gender, String userAgent) throws IOException {
        if (text == null || text.trim().isEmpty()) return null;
        if ("gemini".equals(source)) return gemini(key, text, gender, userAgent);
        if ("gcloud".equals(source)) return gcloud(key, text, gender, userAgent);
        return openai(source, key, text, gender, userAgent);
    }

    /** Gemini TTS: ควบคุมอารมณ์ด้วย prompt + เลือกเสียงตามตัวละคร คืน WAV (จาก PCM 16-bit 24kHz) */
    private static byte[] gemini(String key, String text, char gender, String ua) throws IOException {
        if (key == null || key.trim().isEmpty()) throw new IOException("ยังไม่ได้ใส่คีย์ Gemini สำหรับเสียง");
        String voice = gender == 'm' ? "Charon" : gender == 'n' ? "Zephyr" : "Kore";
        String style = gender == 'n'
                ? "อ่านแบบผู้บรรยายนิยาย น้ำเสียงนุ่มนวลชวนติดตาม: "
                : "อ่านเป็นบทพูดของตัวละคร ใส่อารมณ์ให้เข้ากับประโยค: ";
        try {
            JSONObject part = new JSONObject().put("text", style + text);
            JSONObject content = new JSONObject().put("parts", new org.json.JSONArray().put(part));
            JSONObject voiceCfg = new JSONObject().put("prebuiltVoiceConfig", new JSONObject().put("voiceName", voice));
            JSONObject speechCfg = new JSONObject().put("voiceConfig", voiceCfg);
            JSONObject gen = new JSONObject()
                    .put("responseModalities", new org.json.JSONArray().put("AUDIO"))
                    .put("speechConfig", speechCfg);
            JSONObject body = new JSONObject()
                    .put("contents", new org.json.JSONArray().put(content))
                    .put("generationConfig", gen);
            // ลองรุ่นใหม่ก่อน ถ้าโควต้าเต็ม/ไม่พบรุ่น/คำขอไม่รองรับ ให้ลองรุ่นถัดไป (โควต้าแยกกันต่อรุ่น)
            String s = null;
            for (int mi = 0; mi < GEMINI_MODELS.length; mi++) {
                HttpURLConnection c = open("https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODELS[mi] + ":generateContent?key=" + key.trim(), ua);
                byte[] resp = send(c, body.toString());
                int code = c.getResponseCode();
                String txt = new String(resp, StandardCharsets.UTF_8);
                if (code == 200) { s = txt; break; }
                boolean last = mi == GEMINI_MODELS.length - 1;
                if (last || !(code == 404 || code == 429 || code == 400 || code == 503)) throw new IOException(err("Gemini", code, txt));
            }
            if (s == null) throw new IOException("Gemini ไม่ส่งเสียงกลับมา");
            JSONObject root = new JSONObject(s);
            String audio = root.getJSONArray("candidates").getJSONObject(0)
                    .getJSONObject("content").getJSONArray("parts").getJSONObject(0)
                    .getJSONObject("inlineData").optString("data", "");
            if (audio.isEmpty()) throw new IOException("Gemini ไม่ส่งเสียงกลับมา");
            return wav(Base64.decode(audio, Base64.DEFAULT), 24000);
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("เสียง Gemini ผิดพลาด");
        }
    }

    /** ห่อ PCM 16-bit mono เป็นไฟล์ WAV */
    private static byte[] wav(byte[] pcm, int rate) {
        int dataLen = pcm.length, ch = 1, bits = 16;
        int byteRate = rate * ch * bits / 8;
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(44 + dataLen);
        try {
            o.write(new byte[]{'R', 'I', 'F', 'F'});
            le(o, 36 + dataLen, 4);
            o.write(new byte[]{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '});
            le(o, 16, 4);
            le(o, 1, 2);
            le(o, ch, 2);
            le(o, rate, 4);
            le(o, byteRate, 4);
            le(o, ch * bits / 8, 2);
            le(o, bits, 2);
            o.write(new byte[]{'d', 'a', 't', 'a'});
            le(o, dataLen, 4);
            o.write(pcm);
        } catch (IOException ignored) { }
        return o.toByteArray();
    }

    private static void le(java.io.ByteArrayOutputStream o, int v, int n) {
        for (int i = 0; i < n; i++) o.write((v >> (8 * i)) & 0xFF);
    }

    private static byte[] openai(String source, String key, String text, char gender, String ua) throws IOException {
        if (key == null || key.trim().isEmpty()) throw new IOException("ยังไม่ได้ใส่คีย์ OpenAI สำหรับเสียง");
        String voice = gender == 'm' ? "onyx" : gender == 'n' ? "alloy" : "nova";
        try {
            JSONObject body = new JSONObject();
            body.put("model", "gpt-4o-mini-tts");
            body.put("voice", voice);
            body.put("input", text);
            body.put("response_format", "mp3");
            HttpURLConnection c = open("https://api.openai.com/v1/audio/speech", ua);
            c.setRequestProperty("Authorization", "Bearer " + key.trim());
            byte[] resp = send(c, body.toString());
            if (c.getResponseCode() != 200)
                throw new IOException(err("OpenAI", c.getResponseCode(), new String(resp, StandardCharsets.UTF_8)));
            return resp;
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("เสียง OpenAI ผิดพลาด");
        }
    }

    private static byte[] gcloud(String key, String text, char gender, String ua) throws IOException {
        if (key == null || key.trim().isEmpty()) throw new IOException("ยังไม่ได้ใส่คีย์ Google Cloud สำหรับเสียง");
        String g = gender == 'm' ? "MALE" : gender == 'n' ? "NEUTRAL" : "FEMALE";
        try {
            JSONObject body = new JSONObject();
            body.put("input", new JSONObject().put("text", text));
            body.put("voice", new JSONObject().put("languageCode", "th-TH").put("ssmlGender", g));
            body.put("audioConfig", new JSONObject().put("audioEncoding", "MP3"));
            HttpURLConnection c = open("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + key.trim(), ua);
            byte[] resp = send(c, body.toString());
            String s = new String(resp, StandardCharsets.UTF_8);
            if (c.getResponseCode() != 200) throw new IOException(err("Google Cloud", c.getResponseCode(), s));
            String audio = new JSONObject(s).optString("audioContent", "");
            if (audio.isEmpty()) throw new IOException("Google Cloud ไม่ส่งเสียงกลับมา");
            return Base64.decode(audio, Base64.DEFAULT);
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("เสียง Google Cloud ผิดพลาด");
        }
    }

    private static String err(String who, int code, String body) {
        String low = body.toLowerCase(java.util.Locale.US);
        if (code == 401 || code == 403 || low.contains("api key") || low.contains("permission"))
            return "คีย์ " + who + " ไม่ถูกต้อง หรือยังไม่ได้เปิดบริการเสียง";
        if (code == 429) return who + " ใช้เกินโควต้า/ส่งถี่เกินไป";
        return who + " ตอบกลับ " + code;
    }

    private static HttpURLConnection open(String url, String ua) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setDoOutput(true);
        c.setRequestMethod("POST");
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        if (ua != null) c.setRequestProperty("User-Agent", ua);
        return c;
    }

    private static byte[] send(HttpURLConnection c, String body) throws IOException {
        try (OutputStream os = c.getOutputStream()) {
            os.write(body.getBytes(StandardCharsets.UTF_8));
        }
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            in.close();
        }
        return out.toByteArray();
    }
}
