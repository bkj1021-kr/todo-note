package com.todonote.widget;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 위젯에 보여 줄 내용을 이 기기에 보관합니다. 로그아웃하면 모두 지웁니다. */
final class Store {
    private Store() {}

    record Todo(String id, String title, String due, String repeat, String folder) {}

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("widget", Context.MODE_PRIVATE); }

    static synchronized void save(Context c, List<Todo> todos) {
        JSONArray a = new JSONArray();
        try {
            for (Todo t : todos) a.put(new JSONObject().put("id", t.id).put("title", t.title).put("due", t.due).put("repeat", t.repeat).put("folder", t.folder));
        } catch (JSONException e) { throw new IllegalStateException(e); }
        prefs(c).edit().putString("todos", a.toString()).putString("message", "").putBoolean("signedIn", true).commit();
    }

    /** 완료를 눌렀지만 아직 서버에 보내지 못한 할 일은 빼고 돌려줍니다. */
    static synchronized List<Todo> load(Context c) {
        List<Todo> list = new ArrayList<>();
        Set<String> hidden = prefs(c).getStringSet("pending", Set.of());
        try {
            JSONArray a = new JSONArray(prefs(c).getString("todos", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (!hidden.contains(o.getString("id"))) list.add(new Todo(o.getString("id"), o.getString("title"), o.getString("due"), o.getString("repeat"), o.getString("folder")));
            }
        } catch (JSONException e) { return new ArrayList<>(); }
        return list;
    }

    static synchronized void pending(Context c, String id, boolean on) {
        Set<String> s = new HashSet<>(prefs(c).getStringSet("pending", Set.of()));
        if (on) s.add(id); else s.remove(id);
        prefs(c).edit().putStringSet("pending", s).commit();
    }

    static boolean hasPending(Context c) { return !prefs(c).getStringSet("pending", Set.of()).isEmpty(); }
    static boolean signedIn(Context c) { return prefs(c).getBoolean("signedIn", false); }
    static String message(Context c) { return prefs(c).getString("message", ""); }
    static boolean loaded(Context c) { return prefs(c).contains("todos"); }
    static void signIn(Context c) { prefs(c).edit().clear().putBoolean("signedIn", true).commit(); }
    static void fail(Context c, String message) { prefs(c).edit().remove("todos").putString("message", message).commit(); }
    static void clear(Context c) { prefs(c).edit().clear().commit(); }
}
