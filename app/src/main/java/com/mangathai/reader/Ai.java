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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * แปลด้วย AI หลายค่าย (Gemini, OpenAI, Claude, OpenRouter, Grok, หรือค่ายที่ใช้รูปแบบ OpenAI)
 * ทุกค่ายได้ดูภาพก่อนแปล เพื่อให้รู้ว่าใครพูดกับใคร แล้วเลือกสรรพนามและสำนวนให้เข้ากับเรื่อง
 */
final class Ai {

    private Ai() { }

    // ------------------------------------------------------------------ แนวเรื่อง
    /** ชุดกฎคำแบบโบราณ (จีนกำลังภายใน ในวัง แฟนตาซี ซามูไร) */
    static final String CLASSIC_BANNED = "ครับ ค่ะ คะ คุณ ผม ฉัน ดิฉัน เธอ";
    static final String CLASSIC_REPLACE = "ครับ=ขอรับ\nค่ะ=เจ้าค่ะ\nนะคะ=นะเจ้าคะ\nไหมคะ=หรือไม่เจ้าคะ\nไหนคะ=ไหนเจ้าคะ\n"
            + "หรือคะ=หรือเจ้าคะ\nคะ?=เจ้าคะ?\nคะ!=เจ้าคะ!\nดิฉัน=ข้า\nฉัน=ข้า\nพวกคุณ=พวกท่าน\nคุณ=ท่าน\n"
            + "ผมจะ=ข้าจะ\nผมไม่=ข้าไม่\nผมก็=ข้าก็\nผมว่า=ข้าว่า\nผมคิด=ข้าคิด\nผมขอ=ข้าขอ\nผมรู้=ข้ารู้\n"
            + "ผมเป็น=ข้าเป็น\nผมชื่อ=ข้าชื่อ\nของผม=ของข้า\nให้ผม=ให้ข้า\nกับผม=กับข้า";
    /** ชุดกฎคำแบบยุคปัจจุบัน: ห้ามหลุดเป็นภาษาโบราณ */
    static final String MODERN_BANNED = "ข้า ข้าน้อย ขอรับ เจ้าค่ะ เจ้าคะ";
    static final String MODERN_REPLACE = "ขอรับ=ครับ\nเจ้าค่ะ=ค่ะ\nเจ้าคะ=คะ\nข้าน้อย=ผม";

    private static final String CLASSIC_NOTE =
            "Allowed self pronouns: ข้า ข้าน้อย ตัวข้า กระผม(servant) พวกข้า. Allowed 'you': เจ้า ท่าน พวกเจ้า พวกท่าน "
          + "or a title. Third person: เขา นาง มัน. Polite endings: ขอรับ (male) เจ้าค่ะ/เจ้าคะ (female) or no particle. "
          + "If a source line uses 'you/I' casually, still use ข้า/เจ้า; if respectful, use ข้าน้อย/ท่าน.";
    private static final String MODERN_NOTE =
            "Use present-day Thai only: ผม ฉัน เรา คุณ นาย เธอ แก (or กู/มึง for rough characters). "
          + "Never use archaic ข้า/เจ้า(as 'you')/ขอรับ/เจ้าค่ะ unless the glossary says a character talks that way.";

    /** แนวเรื่องหนึ่งแนว: คำอธิบายให้ AI + กฎคำเริ่มต้นเมื่อเปิด "บังคับสำนวน" */
    static final class Genre {
        final String code, name, guide, note, banned, replace;

        Genre(String code, String name, String guide, String note, String banned, String replace) {
            this.code = code; this.name = name; this.guide = guide; this.note = note;
            this.banned = banned; this.replace = replace;
        }
    }

    static final Genre[] GENRES = {
        new Genre("auto", "ให้ AI ดูเอง",
            "ยังไม่รู้แนวเรื่อง: ดูจากภาพ (เสื้อผ้า ฉาก ยุคสมัย) และบันทึกเรื่อง แล้วเลือกสำนวนให้เหมาะ "
          + "เช่น แฟนตาซีตะวันตกใช้ ข้า/เจ้า/ท่าน/ฝ่าบาท จีนกำลังภายในใช้ ศิษย์พี่/ศิษย์น้อง/ท่านอาจารย์ "
          + "ยุคปัจจุบันใช้ ฉัน/ผม/คุณ/นาย/เธอ", "", "", ""),
        new Genre("wuxia", "จีนกำลังภายใน/เซียน/มู่ริม",
            "แนวจีน(หรือเกาหลีมู่ริม)กำลังภายใน/เซียน/บำเพ็ญเพียร: ใช้ ข้า เจ้า ข้าน้อย ท่าน ผู้อาวุโส ศิษย์พี่ ศิษย์น้อง "
          + "ศิษย์พี่ใหญ่ ท่านอาจารย์ เจ้าสำนัก ประมุข ใต้เท้า สหาย คุณชาย แม่นาง นาง ชื่อวิชา/ระดับพลัง/สำนักแปลแบบนิยายจีนไทย "
          + "(เช่น ปราณ ลมปราณ ขั้นรากฐาน จิตสังหาร ยุทธภพ) ชื่อคนใช้เสียงจีนกลางแบบที่นิยายแปลไทยใช้ ลงท้ายสุภาพใช้ ขอรับ/เจ้าค่ะ",
            CLASSIC_NOTE, CLASSIC_BANNED, CLASSIC_REPLACE),
        new Genre("palace", "จีนย้อนยุค/ในวัง/ราชสำนัก",
            "แนวจีนย้อนยุค/ในวัง/ราชสำนัก: ใช้ ฝ่าบาท เสด็จพ่อ เสด็จแม่ องค์ชาย องค์หญิง พระสนม ไทเฮา ฮองเฮา "
          + "หม่อมฉัน กระหม่อม ข้าน้อย บ่าว นายท่าน ฮูหยิน คุณหนู ท่านแม่ทัพ ใต้เท้า ลงท้าย เพคะ/พ่ะย่ะค่ะ ตามฐานะ",
            CLASSIC_NOTE + " Court speech to the emperor: หม่อมฉัน/กระหม่อม with เพคะ/พ่ะย่ะค่ะ.", CLASSIC_BANNED, CLASSIC_REPLACE),
        new Genre("fantasy", "แฟนตาซีตะวันตก/ขุนนาง/ดยุค",
            "แนวแฟนตาซี/ขุนนาง/ราชวงศ์ตะวันตก (รวมโรแมนซ์แฟนตาซีเกาหลี): ใช้สำนวนแบบนิยายแปลแฟนตาซีไทย เช่น ข้า เจ้า ท่าน ฝ่าบาท "
          + "ท่านดยุค ท่านเคานต์ ท่านหญิง คุณหนู ท่านพี่ ท่านพ่อ ท่านแม่ ผู้ติดตามพูดกับเจ้านายใช้ กระผม/ข้าน้อย/หม่อมฉัน "
          + "และลงท้าย ขอรับ/เจ้าค่ะ ตามฐานะ",
            CLASSIC_NOTE, CLASSIC_BANNED, CLASSIC_REPLACE),
        new Genre("samurai", "ญี่ปุ่นย้อนยุค/ซามูไร/นินจา",
            "แนวญี่ปุ่นย้อนยุค ซามูไร นินจา ไดเมียว: ใช้ ข้า เจ้า ท่าน ข้าน้อย ท่านลอร์ด นายท่าน ท่านโชกุน ท่านอาจารย์ "
          + "ลงท้าย ขอรับ/เจ้าค่ะ คำว่า -dono/-sama แปลเป็น ท่าน… ชื่อคนคงเสียงญี่ปุ่น",
            CLASSIC_NOTE, CLASSIC_BANNED, CLASSIC_REPLACE),
        new Genre("system", "ระบบ/เกม/ล่าดันเจี้ยน/ฮันเตอร์",
            "แนวระบบ/เกมออนไลน์/ฮันเตอร์/ดันเจี้ยน: บทพูดเป็นภาษาปัจจุบัน หน้าต่างระบบแปลแบบเกมไทย สั้น ชัด และใช้คำเดิมทุกครั้ง "
          + "เช่น [ระบบ] [เควสต์] [แจ้งเตือน] เลเวลอัป สกิล ค่าสถานะ พลังชีวิต(HP) มานา(MP) ความแข็งแกร่ง ความว่องไว "
          + "ดันเจี้ยน เกต ฮันเตอร์ แรงก์ S กิลด์ บอส ไอเทม อาวุธระดับตำนาน ตัวเลขและตัวย่อเกมคงไว้",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("isekai", "ต่างโลก/เกิดใหม่/ย้อนเวลา",
            "แนวต่างโลก/เกิดใหม่/ย้อนเวลา/ข้ามมิติ: ความคิดในใจของตัวเอกที่มาจากยุคปัจจุบันใช้ภาษาปัจจุบัน (ผม/ฉัน) "
          + "แต่คนในโลกนั้นพูดตามยุคของโลก (โลกแฟนตาซีหรือจีนโบราณใช้ ข้า/เจ้า/ท่าน) ตัวเอกพูดออกเสียงกับคนในโลกนั้นให้เข้ากับโลก "
          + "จำให้ได้ว่าตอนไหนเป็นความคิด ตอนไหนเป็นคำพูด", "", "", ""),
        new Genre("ceo", "ซีอีโอ/ตระกูลรวย/ดราม่ายุคใหม่",
            "แนวจีนหรือเกาหลียุคใหม่ ประธานบริษัท ตระกูลร่ำรวย แต่งงานตามสัญญา: ใช้ ท่านประธาน ประธาน… คุณชายใหญ่ คุณหนู "
          + "คุณนาย ผู้ช่วย… เลขาฯ… ตัวเอกชายเย่อหยิ่งใช้ ผม/ฉัน กับ คุณ/เธอ ดราม่าให้อารมณ์ชัด",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("modern", "ยุคปัจจุบัน/ชีวิตประจำวัน",
            "แนวยุคปัจจุบัน: ใช้ภาษาพูดไทยสมัยนี้ เลือกสรรพนามตามเพศ อายุ และความสนิท เช่น ผม/ฉัน/เรา "
          + "คุณ/นาย/เธอ/แก ที่ทำงานใช้ คุณ+ชื่อ หรือ หัวหน้า ต่อท้ายแบบญี่ปุ่นอย่าง -ซัง -คุง -จัง "
          + "แปลเป็น คุณ…/นาย…/…จัง หรือคงไว้เมื่อเป็นชื่อเล่น ลงท้าย ครับ/ค่ะ/นะ/จ้ะ ให้เป็นธรรมชาติ",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("school", "โรงเรียน/วัยรุ่น",
            "แนวโรงเรียน/วัยรุ่น: ภาษาพูดวัยรุ่นไทย เป็นกันเอง เช่น เรา แก นาย ยัย ตัวเอง รุ่นพี่ รุ่นน้อง อาจารย์ "
          + "คำลงท้าย อ่ะ นะ เนอะ ป่ะ ได้ คุยกับครูหรือรุ่นพี่ให้สุภาพขึ้น",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("action", "แอ็กชัน/นักเลง/มาเฟีย",
            "แนวแอ็กชัน/ต่อสู้/นักเลง/แก๊ง/มาเฟีย: ประโยคสั้น ห้วน ดุดัน ได้อารมณ์ คนเถื่อนหรือเพื่อนสนิทพูด กู/มึง ได้ "
          + "ลูกน้องเรียกหัวหน้าว่า ลูกพี่/บอส/เฮีย ท่าโจมตีและเสียงเอฟเฟกต์แปลให้สั้นและมีพลัง",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("romance", "โรแมนติก",
            "แนวโรแมนติก: สำนวนนุ่มนวล ละมุน แสดงอารมณ์ความรู้สึกชัด เลือกสรรพนามตามความสัมพันธ์ "
          + "(เช่น คนรักอาจใช้ เค้า/ตัวเอง หรือ ผม/คุณ) และตามยุคสมัยในภาพ", "", "", ""),
        new Genre("bl", "BL/วาย",
            "แนว BL/วาย: ใช้สำนวนแบบนิยายวายไทย พระเอกมักใช้ ผม/พี่ กับ นาย/เธอ/น้อง/ชื่อเล่น เพื่อนสนิทใช้ กู/มึง ได้ "
          + "คนอายุมากกว่าเรียก พี่… หรือ เฮีย… ฉากหวานให้หวาน ฉากหึงให้หึงชัด", "", "", ""),
        new Genre("horror", "สยองขวัญ/ลึกลับ/สืบสวน",
            "แนวสยองขวัญ/ลึกลับ/สืบสวน: ประโยคสั้น ตึงเครียด ชวนขนลุก บรรยายให้เย็นยะเยือก เสียงประกอบแปลให้น่ากลัว "
          + "(เช่น แกรก… ตึก… ตึก…) ศัพท์ผี/อาคมแปลแบบนิยายผีไทย",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("comedy", "ตลก/กวนๆ",
            "แนวตลก/กวน: แปลให้ขำในภาษาไทย เล่นคำ แซว ประชด ใช้คำอุทานและศัพท์วัยรุ่นได้ มุกที่แปลตรงแล้วไม่ขำให้เปลี่ยนเป็นมุกไทยที่ความหมายใกล้กัน", "", "", ""),
        new Genre("sports", "กีฬา/การแข่งขัน",
            "แนวกีฬา/การแข่งขัน: พลังเยอะ ฮึกเหิม ศัพท์กีฬาใช้แบบที่นักพากย์ไทยใช้ รุ่นพี่ รุ่นน้อง กัปตัน โค้ช ตะโกนเชียร์ให้มีพลัง",
            MODERN_NOTE, MODERN_BANNED, MODERN_REPLACE),
        new Genre("custom", "แนวของฉัน (ตั้งเอง)", "", "", "", "")
    };

    static final String[] GENRE_CODES = new String[GENRES.length];
    static final String[] GENRE_NAMES = new String[GENRES.length];
    static {
        for (int i = 0; i < GENRES.length; i++) { GENRE_CODES[i] = GENRES[i].code; GENRE_NAMES[i] = GENRES[i].name; }
    }

    static Genre genre(String code) {
        for (Genre g : GENRES) if (g.code.equals(code)) return g;
        return GENRES[0];
    }

    static final String[] STYLE_CODES = {"natural", "free", "balanced"};
    static final String[] STYLE_NAMES = {"ลื่นไหลแบบนิยายไทย (แนะนำ)", "จัดเต็มสำนวน เอามันส์", "ใกล้ต้นฉบับ"};

    /** คำที่มีคำต้องห้ามซ่อนอยู่ แต่ไม่ใช่สรรพนาม ห้ามไปแตะ */
    private static final String[] PROTECT = {
            "คุณธรรม", "คุณภาพ", "คุณสมบัติ", "คุณค่า", "คุณประโยชน์", "คุณูปการ", "คุณวุฒิ", "คุณลักษณะ",
            "คุณงามความดี", "คุณไสย", "คุณชาย", "คุณหนู", "คุณหญิง", "คุณนาย", "บุญคุณ", "พระคุณ", "ขอบคุณ",
            "ทรงคุณ", "เนรคุณ", "ทดแทนคุณ", "สำนึกคุณ", "มีพระคุณ",
            "เจ้าค่ะ", "เจ้าคะ", "คะแนน", "คะเน", "คะนอง", "คะยั้นคะยอ",
            "เส้นผม", "ผมยาว", "ผมสั้น", "ผมเผ้า", "ทรงผม", "มวยผม", "ปิ่นปักผม", "หวีผม", "เกศา", "ผมขาว", "ผมดำ",
            "ผมหงอก", "ผมเปีย", "ปอยผม", "ผมม้า",
            "ข้าง", "ข้าว", "ข้าม", "ข้าราชการ", "ข้าศึก", "ข้าทาส", "ข้าวของ",
            "เจ้าของ", "เจ้านาย", "เจ้าหน้าที่", "เจ้าบ่าว", "เจ้าสาว", "เจ้าภาพ", "เจ้ามือ", "เจ้าชาย", "เจ้าหญิง", "เจ้าสำนัก"
    };

    // ------------------------------------------------------------------ ค่าย AI
    static final String[] PROVIDERS = {"gemini", "openai", "claude", "openrouter", "deepseek", "groq", "xai", "custom"};
    static final String[] PROVIDER_NAMES = {"Google Gemini (มีโควต้าฟรี)", "OpenAI (ChatGPT)", "Anthropic Claude",
            "OpenRouter (รวมหลายค่ายในคีย์เดียว)", "DeepSeek (ถูกมาก ดูภาพได้)", "Groq (ฟรี เร็วมาก)", "xAI Grok", "ค่ายอื่น (รูปแบบ OpenAI)"};
    static final String GEMINI_LITE = "gemini-flash-lite-latest";

    static String providerName(String p) {
        for (int i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].equals(p)) return PROVIDER_NAMES[i];
        return p;
    }

    static String defaultModel(String p) {
        switch (p) {
            case "openai": return "gpt-5.4-mini";
            case "claude": return "claude-sonnet-5-5";
            case "openrouter": return "openrouter/auto";
            case "deepseek": return "deepseek-flash";
            case "groq": return "qwen/qwen3.8-27b";
            case "xai": return "grok-4.7";
            case "custom": return "";
            default: return "gemini-flash-latest";
        }
    }

    static String defaultBase(String p) {
        switch (p) {
            case "openai": return "https://api.openai.com/v1";
            case "openrouter": return "https://openrouter.ai/api/v1";
            case "deepseek": return "https://api.deepseek.com";
            case "groq": return "https://api.groq.com/openai/v1";
            case "xai": return "https://api.x.ai/v1";
            default: return "";
        }
    }

    static String keyPage(String p) {
        switch (p) {
            case "openai": return "https://platform.openai.com/api-keys";
            case "claude": return "https://console.anthropic.com/settings/keys";
            case "openrouter": return "https://openrouter.ai/keys";
            case "deepseek": return "https://platform.deepseek.com/api_keys";
            case "groq": return "https://console.groq.com/keys";
            case "xai": return "https://console.x.ai";
            case "custom": return null;
            default: return "https://aistudio.google.com/apikey";
        }
    }

    /** ปลายทาง AI หนึ่งตัว (ค่าย + คีย์ + รุ่น) */
    static final class Endpoint {
        String provider, key, model, base;

        Endpoint(String provider, String key, String model, String base) {
            this.provider = provider;
            this.key = key == null ? "" : key.trim();
            this.model = (model == null || model.trim().isEmpty()) ? defaultModel(provider) : model.trim();
            this.base = (base == null || base.trim().isEmpty()) ? defaultBase(provider) : base.trim();
        }

        String id() { return provider + "/" + model + "/" + (key.length() > 6 ? key.substring(key.length() - 6) : key); }

        String label() {
            String n = providerName(provider);
            int cut = n.indexOf(" (");
            return (cut > 0 ? n.substring(0, cut) : n) + " " + model;
        }
    }

    /** การตั้งค่าที่ใช้ต่องานหนึ่งงาน */
    static final class Config {
        List<Endpoint> endpoints = new ArrayList<>();   // เรียงตามลำดับที่จะลอง
        String genre, glossary, notes, seriesKey, style;
        String previous;   // บทพูดล่าสุดของเรื่องนี้ ไว้ให้แปลต่อเนื่องข้ามหน้า
        boolean strict;
        String banned = "";
        String replace = "";
        String customGuide = "";
        boolean aiOcr;     // ส่งภาพช่วงที่ตัวอ่านในเครื่องหาตัวอักษรไม่เจอ ให้ AI หาเอง
    }

    static final class Result {
        final Map<Integer, String> lines = new HashMap<>();
        final Map<Integer, String> who = new HashMap<>();
        final List<JSONObject> extra = new ArrayList<>();     // ข้อความที่ตัวอ่านพลาด แต่ AI เห็น
        final List<String[]> names = new ArrayList<>();       // ชื่อเฉพาะใหม่ {ต้นฉบับ, ไทย}
        String notes;
    }

    static final class QuotaException extends IOException {
        final boolean daily;
        QuotaException(String m, boolean daily) { super(m); this.daily = daily; }
    }

    // ------------------------------------------------------------------ คำสั่งให้ AI
    private static String styleGuide(String st) {
        if ("balanced".equals(st))
            return "Stay close to the original meaning and order, but it must still read as natural Thai, never as machine translation.";
        if ("free".equals(st))
            return "Translate very freely, like a popular Thai scanlation group: punchy, lively, full of Thai idioms, "
                 + "slang and expressive particles. Rewrite freely as long as the meaning, mood and character voice stay.";
        return "Translate the meaning, not the words, like a skilled Thai novel translator: re-write each line the way "
             + "a Thai person in that situation would really say it.";
    }

    private static String genreGuide(Config c) {
        Genre g = genre(c.genre == null ? "auto" : c.genre);
        if (g.code.equals("custom"))
            return c.customGuide == null || c.customGuide.trim().isEmpty() ? GENRES[0].guide : c.customGuide.trim();
        return g.guide;
    }

    private static String strictRule(Config c) {
        Genre g = genre(c.genre == null ? "auto" : c.genre);
        StringBuilder r = new StringBuilder("HARD RULE - follow the genre guide strictly for EVERY line and every character "
                + "(narration and sound effects too). ");
        if (!g.note.isEmpty()) r.append(g.note).append(' ');
        if (c.banned != null && !c.banned.trim().isEmpty())
            r.append("FORBIDDEN words (never output them as pronouns or particles): ").append(c.banned.trim()).append('.');
        return r.toString();
    }

    private static final String SYSTEM =
            "You are a professional Thai translator of manga, manhwa, manhua and comics, writing like the best Thai "
          + "fan translators and licensed Thai publishers.\n"
          + "STEP 1 - Look at the image first: setting and era, genre, and for EACH numbered text decide who is speaking "
          + "and to whom (use bubble tails, position, faces, panel order), each speaker's gender, age, social rank, and "
          + "their relationship (master/disciple, noble/servant, siblings, lovers, rivals, friends, strangers). "
          + "Write that in the field \"who\" as a very short Thai note like \"ศิษย์พี่(ชาย)→ศิษย์น้อง(หญิง)\" or \"บรรยาย\" or \"เสียงประกอบ\". "
          + "The OCR text may contain mistakes or be split oddly: read the image to correct it.\n"
          + "STEP 2 - Translate every numbered text into Thai that sounds 100% natural, as if originally written in Thai. "
          + "NEVER translate word by word. Rules:\n"
          + "- Rewrite sentence structure freely; Thai word order and rhythm, not the source's.\n"
          + "- Drop pronouns when Thai speakers would (Thai often omits subject and object).\n"
          + "- Use sentence-ending particles and interjections that carry the emotion and fit the genre.\n"
          + "- Replace foreign idioms with Thai equivalents; jokes and puns should be funny in Thai.\n"
          + "- Match each character's voice: rough people talk rough, nobles talk formally, kids talk like kids.\n"
          + "- Texts that continue across bubbles should read as one flowing sentence.\n"
          + "Examples of literal -> natural: 'あなたは何をしているのですか？' (angry) -> not 'คุณกำลังทำอะไรอยู่?' but 'ทำบ้าอะไรของแกน่ะ!'; "
          + "'I will never forgive you!' -> 'ข้าไม่มีวันให้อภัยเจ้าเด็ดขาด!' (fantasy/wuxia) or 'ฉันไม่ยกโทษให้นายแน่!' (modern); "
          + "'Senior brother, wait for me!' (wuxia) -> 'ศิษย์พี่ รอข้าด้วย!'; '감사합니다' from a maid to a lord -> 'ขอบพระคุณเจ้าค่ะ'.\n"
          + "Choose pronouns, honorifics and sentence endings that fit the genre, the speaker and the relationship. "
          + "Stay consistent with the story notes and glossary (same names, same way characters address each other). "
          + "Keep each line about as short as the original so it fits the speech bubble. Translate sound effects "
          + "briefly (e.g. ตูม! ฟิ้ว). Never add explanations. If a text is not real text (noise, watermark, site logo), return an empty string.\n"
          + "STEP 3 - Polish like a Thai editor: re-read every Thai line as a Thai reader who never saw the original. "
          + "If any line feels translated, stiff, or uses an unnatural word, rewrite it.\n"
          + "STEP 4 - Update the story notes: a short Thai summary of genre/setting and the main characters "
          + "(Thai name, gender, role, how they address others and are addressed). Merge with the previous notes, "
          + "keep the important parts, max 900 characters.\n"
          + "STEP 5 - If the image has readable story text that is NOT in the numbered list (the OCR missed it, e.g. stylized "
          + "fonts, slanted text, small text), add it to \"extra\" with \"box\": [ymin, xmin, ymax, xmax] as integers 0-1000 of "
          + "this image tightly around the letters, plus \"src\", \"who\", \"th\". Never repeat numbered texts. Skip watermarks, "
          + "site names, credits and page numbers.\n"
          + "STEP 6 - In \"names\" list proper nouns (character, place, sect, skill, item names) that appear in this image and are "
          + "NOT already in the glossary, with the Thai you used, e.g. {\"src\": \"Lin Feng\", \"th\": \"หลินเฟิง\"}. Empty list if none.\n"
          + "Reply with JSON only: {\"notes\": \"...\", \"lines\": [{\"id\": 0, \"who\": \"...\", \"th\": \"...\"}], "
          + "\"extra\": [], \"names\": []}";

    // ------------------------------------------------------------------ แปล
    static Result translate(Endpoint e, Config c, String jpegBase64, List<String> texts, List<float[]> centers,
                            String lang, String userAgent) throws IOException {
        StringBuilder u = new StringBuilder();
        u.append("Source language: ").append(langName(lang)).append("\n");
        u.append("Translation style: ").append(styleGuide(c.style)).append("\n");
        u.append("Genre / style guide (Thai): ").append(genreGuide(c)).append("\n");
        if (c.strict) u.append(strictRule(c)).append("\n");
        if (c.glossary != null && !c.glossary.trim().isEmpty())
            u.append("Glossary - always use these (original = Thai):\n").append(c.glossary.trim()).append("\n");
        u.append("Story notes so far: ").append(c.notes == null || c.notes.trim().isEmpty() ? "(none yet)" : c.notes.trim()).append("\n");
        if (lang.equals("ja"))
            u.append("Reading order: panels go right-to-left, top-to-bottom.\n");
        else if (lang.equals("zh"))
            u.append("Reading order: usually top-to-bottom, left-to-right (judge from the image).\n");
        else if (lang.equals("ko"))
            u.append("Reading order: webtoon, top-to-bottom.\n");
        else
            u.append("This may be an English scanlation of a Chinese/Korean/Japanese comic: translate into Thai the way "
                   + "the original-language story would be told in Thai, not the English phrasing.\n");
        if (c.previous != null && !c.previous.trim().isEmpty())
            u.append("Previous dialogue of this story (for continuity; do not translate again):\n").append(c.previous.trim()).append("\n");
        u.append(texts.isEmpty()
                ? "The OCR found no text in this image. Look for real story text yourself and put it in \"extra\" (empty if none).\n"
                : "Texts found in the image (id, position as % from left/top, OCR text):\n");
        for (int i = 0; i < texts.size(); i++) {
            float[] p = centers.get(i);
            u.append(String.format(Locale.US, "[%d] (x%d%%, y%d%%) %s\n", i, Math.round(p[0] * 100), Math.round(p[1] * 100), texts.get(i)));
        }

        double temp = "free".equals(c.style) ? 0.95 : "balanced".equals(c.style) ? 0.4 : 0.75;
        String sys = c.strict ? SYSTEM + "\n" + strictRule(c) : SYSTEM;
        return parse(call(e, sys, u.toString(), jpegBase64, temp, userAgent));
    }

    /** โหมดบังคับ: ส่งบรรทัดที่ยังใช้คำต้องห้ามกลับไปให้ AI แก้ (ไม่ส่งภาพ ประหยัดโควต้า) */
    static Map<Integer, String> repair(Endpoint e, Config c, Map<Integer, String[]> bad, String userAgent) throws IOException {
        StringBuilder u = new StringBuilder();
        u.append("Genre / style guide (Thai): ").append(genreGuide(c)).append("\n");
        u.append(strictRule(c)).append("\n");
        u.append("These Thai comic lines break the rule. Rewrite each so it keeps the meaning and emotion but follows the "
               + "genre register and avoids the forbidden words. (Forbidden letters inside other words, e.g. ผม meaning hair, "
               + "คุณธรรม, ขอบคุณ, ข้าว, ข้าง, are fine.)\n");
        for (Map.Entry<Integer, String[]> en : bad.entrySet()) {
            String[] v = en.getValue();   // {ต้นฉบับ, คำแปลตอนนี้, ใครพูด}
            u.append("[").append(en.getKey()).append("] ");
            if (v[2] != null && !v[2].isEmpty()) u.append("(").append(v[2]).append(") ");
            u.append("source: ").append(v[0]).append(" | current Thai: ").append(v[1]).append("\n");
        }
        u.append("Reply with JSON only: {\"lines\": [{\"id\": 0, \"th\": \"...\"}]}");
        Result r = parse(call(e, "You are a Thai comic editor who enforces a consistent register.", u.toString(), null, 0.4, userAgent));
        return r.lines;
    }

    /** ถาม AI แบบข้อความล้วน (ไม่ส่งภาพ) ใช้กับสรุปเรื่อง/ถาม-ตอบเนื้อเรื่อง คืนข้อความคำตอบ */
    static String ask(Endpoint e, String system, String user, String userAgent) throws IOException {
        return call(e, system, user, null, 0.5, userAgent).trim();
    }

    // ------------------------------------------------------------------ กฎคำ
    private static List<String> words(String list) {
        List<String> out = new ArrayList<>();
        if (list == null) return out;
        for (String w : list.split("[\\s,]+")) if (!w.trim().isEmpty()) out.add(w.trim());
        return out;
    }

    /** ซ่อนคำที่ต้องคุ้มครองไว้ก่อน (ยกเว้นคำที่ผู้ใช้ตั้งกฎไว้เอง) */
    private static String mask(String s, List<String> keep, List<String> exceptKeys) {
        String out = s;
        for (int i = 0; i < PROTECT.length; i++) {
            if (exceptKeys.contains(PROTECT[i])) continue;
            if (out.contains(PROTECT[i])) {
                out = out.replace(PROTECT[i], "" + (char) ('' + keep.size()) + "");
                keep.add(PROTECT[i]);
            }
        }
        return out;
    }

    private static String unmask(String s, List<String> keep) {
        String out = s;
        for (int i = 0; i < keep.size(); i++) out = out.replace("" + (char) ('' + i) + "", keep.get(i));
        return out;
    }

    /** คืนคำต้องห้ามที่พบในประโยค (ไม่นับคำที่อยู่ในคำคุ้มครอง เช่น คุณธรรม เส้นผม) */
    static List<String> findBanned(String th, String bannedList) {
        List<String> found = new ArrayList<>();
        if (th == null || th.isEmpty()) return found;
        List<String> keep = new ArrayList<>();
        List<String> ws = words(bannedList);
        String m = mask(th, keep, ws);
        for (String w : ws) if (m.contains(w)) found.add(w);
        return found;
    }

    /** เปลี่ยนคำตามกฎ "คำเดิม=คำใหม่" (คำยาวทำก่อน) */
    static String applyReplace(String th, String rules) {
        if (th == null || th.isEmpty() || rules == null || rules.trim().isEmpty()) return th;
        List<String[]> pairs = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        for (String line : rules.split("\n")) {
            int eq = line.indexOf('=');
            if (eq <= 0) continue;
            String a = line.substring(0, eq).trim(), b = line.substring(eq + 1).trim();
            if (a.isEmpty()) continue;
            pairs.add(new String[]{a, b});
            keys.add(a);
        }
        if (pairs.isEmpty()) return th;
        pairs.sort((x, y) -> y[0].length() - x[0].length());
        List<String> keep = new ArrayList<>();
        String s = mask(th, keep, keys);
        // แทนที่ทีละกฎ โดยกันไม่ให้ผลของกฎหนึ่งถูกกฎถัดไปแก้ซ้ำ
        List<String> done = new ArrayList<>();
        for (String[] p : pairs) {
            if (!s.contains(p[0])) continue;
            s = s.replace(p[0], "" + (char) ('' + done.size()) + "");
            done.add(p[1]);
        }
        for (int i = 0; i < done.size(); i++) s = s.replace("" + (char) ('' + i) + "", done.get(i));
        // กันซ้ำ เช่น "เจ้าเจ้าค่ะ"
        s = s.replace("เจ้าเจ้า", "เจ้า").replace("ขอรับขอรับ", "ขอรับ");
        return unmask(s, keep);
    }

    // ------------------------------------------------------------------ เรียกแต่ละค่าย
    private static String langName(String lang) {
        switch (lang) {
            case "ja": return "Japanese";
            case "ko": return "Korean";
            case "zh": return "Chinese";
            default: return "English";
        }
    }

    /** โทเคนที่ AI รายงานกลับมาของการเรียกล่าสุดในเธรดนี้ {เข้า, ออก} (null = ค่ายไม่ส่งมา) ใช้นับค่าใช้จ่ายจริง */
    static final ThreadLocal<long[]> LAST_USAGE = new ThreadLocal<>();

    private static String call(Endpoint e, String system, String user, String jpeg, double temp, String ua) throws IOException {
        LAST_USAGE.set(null);
        if (e.key.isEmpty() && !"custom".equals(e.provider)) throw new IOException("ยังไม่ได้ใส่คีย์ " + providerName(e.provider));
        try {
            switch (e.provider) {
                case "gemini": return callGemini(e, system, user, jpeg, temp, ua);
                case "claude": return callClaude(e, system, user, jpeg, temp, ua);
                default: return callOpenAi(e, system, user, jpeg, temp, ua);
            }
        } catch (IOException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IOException("อ่านคำตอบ AI ไม่ได้");
        }
    }

    private static String callGemini(Endpoint e, String system, String user, String jpeg, double temp, String ua) throws Exception {
        JSONObject body = new JSONObject();
        body.put("systemInstruction", new JSONObject().put("parts", new JSONArray().put(new JSONObject().put("text", system))));
        JSONArray parts = new JSONArray();
        if (jpeg != null)
            parts.put(new JSONObject().put("inlineData", new JSONObject().put("mimeType", "image/jpeg").put("data", jpeg)));
        parts.put(new JSONObject().put("text", user));
        body.put("contents", new JSONArray().put(new JSONObject().put("role", "user").put("parts", parts)));
        body.put("generationConfig", new JSONObject().put("temperature", temp).put("responseMimeType", "application/json"));

        Map<String, String> h = new HashMap<>();
        h.put("x-goog-api-key", e.key);
        String[] r = post("https://generativelanguage.googleapis.com/v1beta/models/" + e.model + ":generateContent", h, body, ua);
        check(e, r);
        JSONObject j = new JSONObject(r[1]);
        JSONObject um = j.optJSONObject("usageMetadata");
        if (um != null) LAST_USAGE.set(new long[]{um.optLong("promptTokenCount"), um.optLong("candidatesTokenCount") + um.optLong("thoughtsTokenCount")});   // โทเคนที่ใช้คิดคิดเงินเป็นขาออก
        JSONArray cands = j.optJSONArray("candidates");
        if (cands == null || cands.length() == 0) throw new IOException("Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)");
        JSONObject content = cands.getJSONObject(0).optJSONObject("content");
        if (content == null) throw new IOException("Gemini ไม่ตอบ (อาจถูกกรองเนื้อหา)");
        JSONArray rp = content.getJSONArray("parts");
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < rp.length(); i++) {
            JSONObject p = rp.getJSONObject(i);
            if (!p.optBoolean("thought", false)) text.append(p.optString("text", ""));
        }
        return text.toString();
    }

    private static String callClaude(Endpoint e, String system, String user, String jpeg, double temp, String ua) throws Exception {
        boolean useTemp = true;
        for (int attempt = 0; attempt < 2; attempt++) {
            JSONObject body = new JSONObject();
            body.put("model", e.model);
            body.put("max_tokens", 4096);
            body.put("system", system);
            if (useTemp) body.put("temperature", Math.min(1.0, temp));
            JSONArray content = new JSONArray();
            if (jpeg != null)
                content.put(new JSONObject().put("type", "image").put("source", new JSONObject()
                        .put("type", "base64").put("media_type", "image/jpeg").put("data", jpeg)));
            content.put(new JSONObject().put("type", "text").put("text", user));
            body.put("messages", new JSONArray().put(new JSONObject().put("role", "user").put("content", content)));

            Map<String, String> h = new HashMap<>();
            h.put("x-api-key", e.key);
            h.put("anthropic-version", "2023-06-01");
            String[] r = post("https://api.anthropic.com/v1/messages", h, body, ua);
            if (r[0].equals("400") && useTemp && r[1].contains("temperature")) { useTemp = false; continue; }
            check(e, r);
            JSONObject cj = new JSONObject(r[1]);
            JSONObject cu = cj.optJSONObject("usage");
            if (cu != null) LAST_USAGE.set(new long[]{cu.optLong("input_tokens") + cu.optLong("cache_creation_input_tokens") + cu.optLong("cache_read_input_tokens"), cu.optLong("output_tokens")});
            JSONArray parts = cj.optJSONArray("content");
            StringBuilder text = new StringBuilder();
            if (parts != null) for (int i = 0; i < parts.length(); i++) {
                JSONObject p = parts.getJSONObject(i);
                if ("text".equals(p.optString("type"))) text.append(p.optString("text", ""));
            }
            return text.toString();
        }
        throw new IOException("Claude ตอบกลับผิดพลาด");
    }

    /** OpenAI, OpenRouter, Grok และค่ายอื่นที่ใช้รูปแบบเดียวกัน (DeepSeek, Qwen, Typhoon, LM Studio ฯลฯ) */
    private static String callOpenAi(Endpoint e, String system, String user, String jpeg, double temp, String ua) throws Exception {
        if (e.base.isEmpty()) throw new IOException("ยังไม่ได้ใส่ที่อยู่ API ของค่ายอื่น");
        boolean useTemp = true, useJson = true;
        for (int attempt = 0; attempt < 3; attempt++) {
            JSONObject body = new JSONObject();
            body.put("model", e.model);
            JSONArray msgs = new JSONArray();
            msgs.put(new JSONObject().put("role", "system").put("content", system));
            JSONArray content = new JSONArray();
            content.put(new JSONObject().put("type", "text").put("text", user));
            if (jpeg != null)
                content.put(new JSONObject().put("type", "image_url").put("image_url",
                        new JSONObject().put("url", "data:image/jpeg;base64," + jpeg)));
            msgs.put(new JSONObject().put("role", "user").put("content", content));
            body.put("messages", msgs);
            if (useTemp) body.put("temperature", temp);
            if (useJson) body.put("response_format", new JSONObject().put("type", "json_object"));

            Map<String, String> h = new HashMap<>();
            if (!e.key.isEmpty()) h.put("Authorization", "Bearer " + e.key);
            if ("openrouter".equals(e.provider)) {
                h.put("HTTP-Referer", "https://github.com/mangathai");
                h.put("X-Title", "MangaThai");
            }
            String base = e.base.endsWith("/") ? e.base.substring(0, e.base.length() - 1) : e.base;
            String[] r = post(base + "/chat/completions", h, body, ua);
            if (r[0].equals("400") || r[0].equals("422")) {
                String low = r[1].toLowerCase(Locale.US);
                if (useTemp && low.contains("temperature")) { useTemp = false; continue; }
                if (useJson && (low.contains("response_format") || low.contains("json"))) { useJson = false; continue; }
            }
            check(e, r);
            JSONObject j = new JSONObject(r[1]);
            JSONObject ou = j.optJSONObject("usage");
            if (ou != null) LAST_USAGE.set(new long[]{ou.optLong("prompt_tokens"), ou.optLong("completion_tokens")});
            JSONArray ch = j.optJSONArray("choices");
            if (ch == null || ch.length() == 0) throw new IOException(e.label() + " ไม่ตอบ");
            JSONObject msg = ch.getJSONObject(0).optJSONObject("message");
            if (msg == null) throw new IOException(e.label() + " ไม่ตอบ");
            Object c = msg.opt("content");
            if (c instanceof JSONArray) {
                StringBuilder sb = new StringBuilder();
                JSONArray a = (JSONArray) c;
                for (int i = 0; i < a.length(); i++) {
                    JSONObject p = a.optJSONObject(i);
                    if (p != null) sb.append(p.optString("text", ""));
                }
                return sb.toString();
            }
            return c == null || c == JSONObject.NULL ? "" : c.toString();
        }
        throw new IOException(e.label() + " ตอบกลับผิดพลาด");
    }

    /** แปลงรหัสผิดพลาดเป็นข้อความที่อ่านเข้าใจ */
    private static void check(Endpoint e, String[] r) throws IOException {
        int code = Integer.parseInt(r[0]);
        if (code == 200) return;
        String low = r[1].toLowerCase(Locale.US);
        String who = providerName(e.provider);
        int cut = who.indexOf(" (");
        if (cut > 0) who = who.substring(0, cut);
        if (code == 429 || code == 402) {
            boolean daily = code == 402 || low.contains("per day") || r[1].contains("PerDay")
                    || low.contains("insufficient_quota") || low.contains("credit") || low.contains("billing");
            throw new QuotaException(daily ? who + " ใช้ครบโควต้า/เครดิตหมด" : who + " ส่งถี่เกินไป รอสักครู่", daily);
        }
        if (code == 529 || code == 503 || code == 502) throw new QuotaException(who + " คนใช้เยอะ ระบบไม่ว่าง", false);
        if (code == 401 || code == 403 || (code == 400 && (r[1].contains("API_KEY") || low.contains("api key"))))
            throw new IOException("คีย์ " + who + " ไม่ถูกต้อง");
        if (code == 404) throw new IOException("ไม่พบโมเดล " + e.model + " ของ " + who);
        if (code == 400 && (low.contains("image") || low.contains("vision")))
            throw new IOException("รุ่น " + e.model + " ดูภาพไม่ได้ เลือกรุ่นที่รองรับภาพ");
        throw new IOException(who + " ตอบกลับ " + code);
    }

    private static String[] post(String url, Map<String, String> headers, JSONObject body, String ua) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        try {
            con.setConnectTimeout(15000);
            con.setReadTimeout(120000);
            con.setDoOutput(true);
            con.setRequestMethod("POST");
            con.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            for (Map.Entry<String, String> h : headers.entrySet()) con.setRequestProperty(h.getKey(), h.getValue());
            if (ua != null) con.setRequestProperty("User-Agent", ua);
            byte[] out = body.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = con.getOutputStream()) { os.write(out); }
            int code = con.getResponseCode();
            InputStream es = code >= 400 ? con.getErrorStream() : con.getInputStream();
            String resp = es == null ? "" : new String(readAll(es), StandardCharsets.UTF_8);
            return new String[]{String.valueOf(code), resp};
        } finally {
            con.disconnect();
        }
    }

    private static Result parse(String raw) throws IOException {
        String t = raw == null ? "" : raw.trim();
        if (t.startsWith("```")) {
            t = t.replaceFirst("^```[a-zA-Z]*", "");
            int end = t.lastIndexOf("```");
            if (end >= 0) t = t.substring(0, end);
        }
        int a = t.indexOf('{'), b = t.lastIndexOf('}');
        if (a < 0 || b <= a) throw new IOException("อ่านคำตอบ AI ไม่ได้");
        try {
            JSONObject r = new JSONObject(t.substring(a, b + 1));
            Result res = new Result();
            res.notes = r.optString("notes", null);
            JSONArray lines = r.optJSONArray("lines");
            if (lines != null) {
                for (int i = 0; i < lines.length(); i++) {
                    JSONObject l = lines.optJSONObject(i);
                    if (l == null) continue;
                    int id = l.optInt("id", -1);
                    res.lines.put(id, l.optString("th", ""));
                    String w = l.optString("who", "");
                    if (!w.isEmpty()) res.who.put(id, w);
                }
            }
            JSONArray ex = r.optJSONArray("extra");
            if (ex != null) for (int i = 0; i < ex.length(); i++) {
                JSONObject o = ex.optJSONObject(i);
                if (o != null && o.optJSONArray("box") != null && o.optJSONArray("box").length() == 4) res.extra.add(o);
            }
            JSONArray nm = r.optJSONArray("names");
            if (nm != null) for (int i = 0; i < nm.length(); i++) {
                JSONObject o = nm.optJSONObject(i);
                if (o == null) continue;
                String ns = o.optString("src", "").trim(), nt = o.optString("th", "").trim();
                if (!ns.isEmpty() && !nt.isEmpty() && ns.length() <= 40 && nt.length() <= 40) res.names.add(new String[]{ns, nt});
            }
            return res;
        } catch (Exception ex) {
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

    /** เดาค่ายจากรูปแบบคีย์ (คืน "" ถ้าไม่รู้จัก) */
    static String detectProvider(String key) {
        key = key == null ? "" : key.trim();
        if (key.startsWith("AIza")) return "gemini";
        if (key.startsWith("sk-ant-")) return "claude";
        if (key.startsWith("sk-or-")) return "openrouter";
        if (key.startsWith("xai-")) return "xai";
        if (key.startsWith("gsk_")) return "groq";
        if (key.matches("sk-[0-9a-f]{32}")) return "deepseek";   // DeepSeek = sk- + hex 32 ตัว
        if (key.startsWith("sk-")) return "openai";
        return "";
    }

    /** ลบรายการซ้ำ (ค่าย/รุ่น/คีย์เดียวกัน) แต่คงลำดับ */
    static List<Endpoint> dedupe(List<Endpoint> in) {
        LinkedHashSet<String> seen = new LinkedHashSet<>();
        List<Endpoint> out = new ArrayList<>();
        for (Endpoint e : in) if (seen.add(e.id())) out.add(e);
        return out;
    }
}
