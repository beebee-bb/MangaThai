package com.mangathai.reader;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** คลังหนังสือส่วนตัว (My Library): เก็บเรื่องที่อ่าน พร้อมสถานะ แยกตามเรื่อง (seriesKey) */
final class Library {

    private Library() { }

    // สถานะและชื่อไทย
    static final String[] STATUS = {"reading", "fav", "hold", "finished"};
    static final String[] STATUS_LABEL = {"กำลังอ่าน", "รายการโปรด", "พักไว้", "อ่านจบแล้ว"};

    static String label(String s) {
        for (int i = 0; i < STATUS.length; i++) if (STATUS[i].equals(s)) return STATUS_LABEL[i];
        return "กำลังอ่าน";
    }

    static JSONArray all(SharedPreferences p) {
        try {
            return new JSONArray(p.getString("lib", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void write(SharedPreferences p, JSONArray a) {
        p.edit().putString("lib", a.toString()).apply();
    }

    static JSONObject find(SharedPreferences p, String k) {
        JSONArray a = all(p);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && k.equals(o.optString("k"))) return o;
        }
        return null;
    }

    /** เพิ่มเรื่องเข้าคลัง (ถ้ายังไม่มี) หรืออัปเดตตอนล่าสุด/ชื่อ/เวลา */
    static void upsert(SharedPreferences p, String k, String url, String title, String defStatus) {
        if (k == null || k.isEmpty()) return;
        JSONArray a = all(p);
        long now = System.currentTimeMillis();
        try {
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o != null && k.equals(o.optString("k"))) {
                    o.put("u", url);
                    if (title != null && !title.trim().isEmpty()) o.put("t", title.trim());
                    o.put("lastAt", now);
                    write(p, a);
                    return;
                }
            }
            JSONObject o = new JSONObject();
            o.put("k", k);
            o.put("u", url);
            o.put("t", title == null || title.trim().isEmpty() ? k : title.trim());
            o.put("status", defStatus == null ? "reading" : defStatus);
            o.put("at", now);
            o.put("lastAt", now);
            a.put(o);
            write(p, a);
        } catch (Exception ignored) { }
    }

    static void setStatus(SharedPreferences p, String k, String status) {
        JSONArray a = all(p);
        try {
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o != null && k.equals(o.optString("k"))) { o.put("status", status); write(p, a); return; }
            }
        } catch (Exception ignored) { }
    }

    /** บันทึกความคืบหน้าล่าสุดของเรื่อง (ตอน + สัดส่วนที่อ่านถึง 0..1) */
    static void setProgress(SharedPreferences p, String k, String url, double frac) {
        JSONArray a = all(p);
        try {
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o != null && k.equals(o.optString("k"))) {
                    o.put("u", url);
                    o.put("frac", Math.round(frac * 100) / 100.0);
                    o.put("lastAt", System.currentTimeMillis());
                    write(p, a);
                    return;
                }
            }
        } catch (Exception ignored) { }
    }

    static void remove(SharedPreferences p, String k) {
        JSONArray a = all(p), n = new JSONArray();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && !k.equals(o.optString("k"))) n.put(o);
        }
        write(p, a = n);
    }

    /** ย้าย Bookmark เดิมเข้าคลัง (ทำครั้งเดียว ไม่ลบ Bookmark เดิม) */
    static void migrateBookmarks(SharedPreferences p) {
        if (p.getBoolean("libMigrated", false)) return;
        try {
            JSONArray b = new JSONArray(p.getString("bookmarks", "[]"));
            for (int i = 0; i < b.length(); i++) {
                JSONObject o = b.optJSONObject(i);
                if (o == null) continue;
                String u = o.optString("u");
                if (!u.startsWith("http")) continue;
                upsert(p, Ai.seriesKey(u), u, o.optString("t"), "fav");
            }
        } catch (Exception ignored) { }
        p.edit().putBoolean("libMigrated", true).apply();
    }

    /** รายการในคลัง กรองตามสถานะ ("" = ทั้งหมด) เรียงตามอ่านล่าสุด */
    static List<JSONObject> list(SharedPreferences p, String filter) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray a = all(p);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            if (filter != null && !filter.isEmpty() && !filter.equals(o.optString("status"))) continue;
            out.add(o);
        }
        out.sort((x, y) -> Long.compare(y.optLong("lastAt"), x.optLong("lastAt")));
        return out;
    }

    static int count(SharedPreferences p, String status) {
        int n = 0;
        JSONArray a = all(p);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && status.equals(o.optString("status"))) n++;
        }
        return n;
    }
}
