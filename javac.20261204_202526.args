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

    static final String[] SOURCES = {"device", "openai", "gcloud"};
    static final String[] SOURCE_NAMES = {"เสียงในเครื่อง (ฟรี)", "เสียงคลาวด์ OpenAI", "เสียงคลาวด์ Google Cloud (มีเสียงไทย)"};

    static String sourceName(String s) {
        for (int i = 0; i < SOURCES.length; i++) if (SOURCES[i].equals(s)) return SOURCE_NAMES[i];
        return SOURCE_NAMES[0];
    }

    static String keyHint(String source) {
        if ("openai".equals(source)) return "คีย์ OpenAI (เว้นว่าง = ใช้คีย์ OpenAI ที่ตั้งไว้ในช่องแปล)";
        if ("gcloud".equals(source)) return "คีย์ Google Cloud (เปิด Cloud Text-to-Speech API ก่อน) https://console.cloud.google.com";
        return "";
    }

    /** คืนไฟล์เสียง MP3 ของข้อความหนึ่งบรรทัด */
    static byte[] synth(String source, String key, String text, char gender, String userAgent) throws IOException {
        if (text == null || text.trim().isEmpty()) return null;
        if ("gcloud".equals(source)) return gcloud(key, text, gender, userAgent);
        return openai(source, key, text, gender, userAgent);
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
