package com.mangathai.reader;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** เก็บตอนการ์ตูน (ภาพ + คำแปล) ไว้ในเครื่อง อ่านได้โดยไม่ต้องใช้เน็ต */
final class Offline {

    private Offline() { }

    interface Progress {
        void status(String msg);
    }

    static File root(Context c) {
        File d = new File(c.getFilesDir(), "offline");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static File dir(Context c, String id) {
        if (id == null || !id.matches("\\d+")) return null;   // กันชื่อแปลกๆ
        File d = new File(root(c), id);
        return d.isDirectory() ? d : null;
    }

    /** ดาวน์โหลดภาพทุกหน้า แปล (หรือใช้คำแปลที่มีอยู่แล้ว) แล้วบันทึกลงเครื่อง */
    static void save(Context c, Engine engine, String json, String lang, Progress p) {
        try {
            JSONObject j = new JSONObject(json);
            String pageUrl = j.optString("url");
            JSONArray pages = j.getJSONArray("pages");
            int n = pages.length();
            if (n == 0) { p.status("ไม่มีภาพให้เก็บ"); return; }
            File d = new File(root(c), String.valueOf(System.currentTimeMillis()));
            d.mkdirs();
            JSONArray out = new JSONArray();
            int ok = 0;
            for (int i = 0; i < n; i++) {
                String src = pages.optString(i);
                if (!src.startsWith("http")) continue;
                p.status("กำลังเก็บไว้อ่านออฟไลน์ " + (i + 1) + "/" + n + " (ใช้แอปต่อได้ระหว่างนี้)");
                try {
                    byte[] b = engine.download(src, pageUrl);
                    String fn = String.format(Locale.US, "p%03d.img", i + 1);
                    write(new File(d, fn), b);
                    JSONObject pg = new JSONObject();
                    pg.put("f", fn);
                    try {
                        pg.put("r", new JSONObject(engine.translateNow(b, lang, src, pageUrl)));
                    } catch (Exception ignored) { }   // แปลไม่ได้ก็เก็บภาพไว้ก่อน
                    out.put(pg);
                    ok++;
                } catch (Exception ignored) { }
            }
            JSONObject meta = new JSONObject();
            meta.put("title", j.optString("title"));
            meta.put("url", pageUrl);
            meta.put("at", System.currentTimeMillis());
            meta.put("pages", out);
            write(new File(d, "meta.json"), meta.toString().getBytes(StandardCharsets.UTF_8));
            p.status(ok == 0 ? "เก็บไม่สำเร็จ (โหลดภาพไม่ได้)" : "เก็บไว้อ่านออฟไลน์แล้ว " + ok + " ภาพ (ดูที่หน้าแรก)");
            if (ok == 0) delete(d);
        } catch (Exception e) {
            p.status("เก็บไว้อ่านออฟไลน์ไม่ได้");
        }
    }

    /** รายการตอนที่เก็บไว้ ใหม่สุดก่อน */
    static List<JSONObject> list(Context c) {
        List<JSONObject> out = new ArrayList<>();
        File[] ds = root(c).listFiles();
        if (ds == null) return out;
        for (File d : ds) {
            try {
                JSONObject m = new JSONObject(new String(read(new File(d, "meta.json")), StandardCharsets.UTF_8));
                long size = 0;
                File[] fs = d.listFiles();
                if (fs != null) for (File f : fs) size += f.length();
                m.put("id", d.getName());
                m.put("n", m.getJSONArray("pages").length());
                m.put("mb", Math.round(size / 104857.6) / 10.0);
                m.remove("pages");
                out.add(m);
            } catch (Exception ignored) { }
        }
        out.sort((a, b) -> Long.compare(b.optLong("at"), a.optLong("at")));
        return out;
    }

    static void delete(File d) {
        File[] fs = d.listFiles();
        if (fs != null) for (File f : fs) f.delete();
        d.delete();
    }

    /** หน้าอ่านออฟไลน์: ภาพ + กล่องคำแปลแบบเดียวกับตอนอ่านออนไลน์ */
    static String viewerHtml(File d, JSONObject font) throws Exception {
        JSONObject m = new JSONObject(new String(read(new File(d, "meta.json")), StandardCharsets.UTF_8));
        String title = m.optString("title", "อ่านออฟไลน์");
        return "<!doctype html><html><head><meta charset='utf-8'>"
             + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
             + "<style>body{margin:0;background:#111;color:#ddd;font-family:sans-serif}"
             + ".top{position:sticky;top:0;z-index:5;background:#1d1f24;padding:10px 12px;display:flex;gap:10px;align-items:center}"
             + ".top a{color:#9db4ff;text-decoration:none;font-size:18px}.top b{flex:1;font-size:15px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}"
             + ".pg{position:relative;max-width:1000px;margin:0 auto}.pg img{display:block;width:100%}"
             + ".b{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;"
             + "line-height:1.18;overflow:hidden;box-sizing:border-box;padding:2px 4px;word-break:break-word;"
             + "font-family:'Noto Sans Thai','Sarabun',sans-serif}"
             + ".b.o{background:rgba(255,246,190,.97)!important;color:#111!important;box-shadow:0 0 0 1px rgba(0,0,0,.25)!important}"
             + ".end{text-align:center;padding:40px 0 80px;color:#888}</style></head><body>"
             + "<div class='top'><a href='mtt://home'>←</a><b>" + esc(title) + "</b></div><div id='pages'></div>"
             + "<div class='end'>จบตอนนี้แล้ว · อ่านแบบออฟไลน์</div>"
             + "<script>var D=" + m.getJSONArray("pages").toString() + ",F=" + font.toString() + ";" + VIEWER_JS + "</script>"
             + "</body></html>";
    }

    private static final String VIEWER_JS =
        "function lum(h){if(!h||h.length<7)return 1;return(0.299*parseInt(h.substr(1,2),16)+0.587*parseInt(h.substr(3,2),16)+0.114*parseInt(h.substr(5,2),16))/255}"
      + "function fit(el){var h=el.clientHeight,w=el.clientWidth,s=Math.max(9,Math.min(24*F.scale,Math.round(h*0.45*F.scale)));el.style.fontSize=s+'px';"
      + "while(s>7&&(el.scrollHeight>h+1||el.scrollWidth>w+1)){s--;el.style.fontSize=s+'px'}}"
      + "var P=document.getElementById('pages');D.forEach(function(p){var d=document.createElement('div');d.className='pg';"
      + "var img=document.createElement('img');img.src=p.f;d.appendChild(img);P.appendChild(d);var r=p.r;if(!r||!r.items)return;"
      + "function lay(){var w=img.clientWidth,h=img.clientHeight;if(!w)return;d.querySelectorAll('.b').forEach(function(x){x.remove()});"
      + "var sx=w/r.W,sy=h/r.H;r.items.forEach(function(it){var b=document.createElement('div');b.className='b';"
      + "var bg=it.bg||'#ffffff',fg=it.fg||'#111111';if(Math.abs(lum(bg)-lum(fg))<0.35)fg=lum(bg)>0.5?'#111111':'#f5f5f5';"
      + "b.style.color=fg;b.style.background=bg;b.style.fontWeight=F.bold?'700':'500';"
      + "if(F.outline)b.style.textShadow='0 0 2px '+bg+',0 0 2px '+bg+',0 0 3px '+bg;"
      + "if((it.u||0)>=0.6){b.style.borderRadius='35%';b.style.boxShadow='0 0 4px 4px '+bg}else{b.style.borderRadius='8px';b.style.boxShadow='0 0 0 1px rgba(0,0,0,.18)'}"
      + "var pad=5,bw=(it.x1-it.x0)*sx+pad*2,bh=(it.y1-it.y0)*sy+pad*2,cx=(it.x0+it.x1)/2*sx,cy=(it.y0+it.y1)/2*sy;"
      + "bw=Math.max(bw,Math.min(bh*0.8,w*0.45),56);bh=Math.max(bh,22);bw=Math.min(bw,w);bh=Math.min(bh,h);"
      + "b.style.left=Math.max(0,Math.min(w-bw,cx-bw/2))+'px';b.style.top=Math.max(0,Math.min(h-bh,cy-bh/2))+'px';"
      + "b.style.width=bw+'px';b.style.height=bh+'px';b.textContent=it.t||it.s;"
      + "b.onclick=function(){var o=b.classList.toggle('o');b.textContent=o?it.s:(it.t||it.s);fit(b)};d.appendChild(b);fit(b)})}"
      + "img.onload=lay;window.addEventListener('resize',lay)});";

    private static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private static void write(File f, byte[] b) throws IOException {
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(b); }
    }

    private static byte[] read(File f) throws IOException {
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int off = 0, n;
            while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            return b;
        }
    }
}
