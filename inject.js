package com.mangathai.reader;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * ซิงก์ประวัติการอ่าน รายชื่อคำเฉพาะ และความจำของ AI ผ่าน Google Apps Script (เก็บในชีทของผู้ใช้)
 * ใช้สคริปต์ตัวเดียวกับ "ตัวกลางดึงภาพ" ของเว็บแอป (proxy/Code.gs)
 */
final class Sync {

    private Sync() { }

    static boolean configured(SharedPreferences p) {
        return !p.getString("syncUrl", "").trim().isEmpty();
    }

    /** ส่งข้อมูลในเครื่องขึ้นไปรวมกับในชีท แล้วรับข้อมูลที่รวมแล้วกลับมา คืนข้อความสรุป */
    static String run(SharedPreferences p) throws Exception {
        String url = p.getString("syncUrl", "").trim();
        if (url.isEmpty()) throw new IOException("ยังไม่ได้ใส่ลิงก์ซิงก์");

        JSONObject series = new JSONObject();
        Set<String> keys = new LinkedHashSet<>();
        for (String k : p.getAll().keySet()) {
            if (k.startsWith("gloss:") || k.startsWith("notes:")) keys.add(k.substring(6));
        }
        for (String sk : keys) {
            JSONObject o = new JSONObject();
            o.put("gloss", p.getString("gloss:" + sk, ""));
            o.put("notes", p.getString("notes:" + sk, ""));
            o.put("at", p.getLong("seriesAt:" + sk, 0));
            series.put(sk, o);
        }
        JSONArray history;
        try { history = new JSONArray(p.getString("history", "[]")); } catch (Exception e) { history = new JSONArray(); }

        JSONObject body = new JSONObject();
        body.put("action", "sync");
        body.put("key", p.getString("syncKey", "").trim());
        body.put("data", new JSONObject().put("history", history).put("series", series));

        JSONObject res = new JSONObject(post(url, body.toString()));
        if (!res.optBoolean("ok")) throw new IOException(res.optString("error", "ซิงก์ไม่สำเร็จ"));
        JSONObject data = res.getJSONObject("data");

        SharedPreferences.Editor e = p.edit();
        JSONArray h = data.optJSONArray("history");
        if (h != null) {
            JSONArray cut = new JSONArray();
            for (int i = 0; i < h.length() && i < 20; i++) cut.put(h.get(i));
            e.putString("history", cut.toString());
        }
        int got = 0;
        JSONObject rs = data.optJSONObject("series");
        if (rs != null) {
            Iterator<String> it = rs.keys();
            while (it.hasNext()) {
                String sk = it.next();
                JSONObject o = rs.optJSONObject(sk);
                if (o == null) continue;
                long at = o.optLong("at", 0);
                if (at > p.getLong("seriesAt:" + sk, 0) || (!p.contains("gloss:" + sk) && !p.contains("notes:" + sk))) {
                    e.putString("gloss:" + sk, o.optString("gloss", ""));
                    e.putString("notes:" + sk, o.optString("notes", ""));
                    e.putLong("seriesAt:" + sk, at);
                    got++;
                }
            }
        }
        e.putLong("syncAt", System.currentTimeMillis());
        e.apply();
        return got > 0 ? "ซิงก์แล้ว ได้ข้อมูลใหม่ " + got + " เรื่อง" : "ซิงก์แล้ว";
    }

    /** Apps Script ตอบกลับด้วยการส่งต่อ (302) ไปอีกที่อยู่หนึ่ง ต้องตามไปอ่านผลด้วย GET */
    private static String post(String url, String body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            c.setDoOutput(true);
            c.setRequestMethod("POST");
            c.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
            try (OutputStream os = c.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                if (loc == null) throw new IOException("ตัวกลางตอบกลับผิดรูปแบบ");
                return get(loc, 5);
            }
            if (code != 200) throw new IOException("ตัวกลางตอบกลับ " + code + " (ตรวจลิงก์ /exec และสิทธิ์ \"ทุกคน\")");
            return read(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private static String get(String url, int hops) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && hops > 0) return get(c.getHeaderField("Location"), hops - 1);
            if (code != 200) throw new IOException("ตัวกลางตอบกลับ " + code);
            return read(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        try {
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        } finally {
            in.close();
        }
        String s = out.toString(StandardCharsets.UTF_8.name());
        if (s.trim().startsWith("<")) throw new IOException("ตัวกลางยังไม่รองรับการซิงก์ (วางโค้ด Code.gs ใหม่แล้วทำให้ใช้งานได้อีกครั้ง)");
        return s;
    }
}
