package com.todonote.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.widget.RemoteViewsCompat;
import java.time.LocalDate;
import java.util.List;

public final class TodoWidget extends AppWidgetProvider {
    private static final String REFRESH = "com.todonote.widget.REFRESH";
    private static final int MAX = 100;

    @Override public void onReceive(Context c, Intent i) {
        if (REFRESH.equals(i.getAction())) SyncWorker.soon(c, 0);
        super.onReceive(c, i);
    }

    // 여기서는 동기화를 예약하지 않습니다. WorkManager가 이 신호를 다시 일으켜 끝없이 반복될 수 있습니다.
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) draw(c, m, id); }

    @Override public void onEnabled(Context c) {
        if (Store.signedIn(c)) { SyncWorker.every15Minutes(c); SyncWorker.soon(c, 0); }
    }

    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, TodoWidget.class))) draw(c, m, id);
    }

    private static void draw(Context c, AppWidgetManager m, int widgetId) {
        List<Store.Todo> todos = Store.load(c);
        boolean signedIn = Store.signedIn(c);
        LocalDate today = LocalDate.now();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.title, todos.isEmpty() ? "할 일" : "할 일 " + todos.size());

        String empty = !signedIn ? "눌러서 로그인하세요" : !Store.message(c).isEmpty() ? Store.message(c) : Store.loaded(c) ? "할 일이 없어요" : "불러오는 중…";
        v.setTextViewText(R.id.empty, empty);
        v.setViewVisibility(R.id.empty, todos.isEmpty() ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.list, todos.isEmpty() ? View.GONE : View.VISIBLE);

        PendingIntent main = PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent web = PendingIntent.getActivity(c, 2, new Intent(c, ActionActivity.class), PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.empty, signedIn && Store.message(c).isEmpty() ? web : main);
        v.setOnClickPendingIntent(R.id.title, signedIn ? web : main);
        v.setOnClickPendingIntent(R.id.add, signedIn
            ? PendingIntent.getActivity(c, 5, new Intent(c, ActionActivity.class).setAction("add"), PendingIntent.FLAG_IMMUTABLE) : main);
        v.setOnClickPendingIntent(R.id.refresh, signedIn
            ? PendingIntent.getBroadcast(c, 3, new Intent(c, TodoWidget.class).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE) : main);
        // 목록의 줄마다 누른 내용을 채워 넣어야 해서 MUTABLE이 필요합니다. 받는 화면을 지정해 두어 다른 앱은 받을 수 없습니다.
        int mutable = android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        v.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(c, 4, new Intent(c, ActionActivity.class).setAction("row"), mutable | PendingIntent.FLAG_UPDATE_CURRENT));

        RemoteViewsCompat.RemoteCollectionItems.Builder items = new RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2);
        String group = "";
        for (Store.Todo t : todos.subList(0, Math.min(MAX, todos.size()))) {
            String g = Logic.group(t.due(), today);
            if (!g.equals(group)) items.addItem(g.hashCode(), header(c, group = g));
            items.addItem(((long) t.id().hashCode() << 32) | 1, row(c, t, g, today));
        }
        if (todos.size() > MAX) items.addItem(2, header(c, "외 " + (todos.size() - MAX) + "개는 앱에서 볼 수 있어요"));
        RemoteViewsCompat.setRemoteAdapter(c, v, widgetId, R.id.list, items.build());
        m.updateAppWidget(widgetId, v);
    }

    private static RemoteViews header(Context c, String text) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_header);
        v.setTextViewText(R.id.header, text);
        return v;
    }

    private static RemoteViews row(Context c, Store.Todo t, String group, LocalDate today) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_item);
        String title = t.title().isBlank() ? "제목 없음" : t.title();
        v.setTextViewText(R.id.name, title);
        StringBuilder meta = new StringBuilder();
        if (!t.due().isEmpty() && !group.equals("오늘")) meta.append(Logic.day(t.due(), today));
        for (String s : new String[] { Logic.repeatName(t.repeat()), t.folder() }) if (!s.isEmpty()) meta.append(meta.length() > 0 ? " · " : "").append(s);
        v.setTextViewText(R.id.meta, meta);
        v.setViewVisibility(R.id.meta, meta.length() > 0 ? View.VISIBLE : View.GONE);
        if (group.equals("지난 일")) RemoteViewsCompat.setTextViewTextColorResource(v, R.id.meta, R.color.late);
        else RemoteViewsCompat.setTextViewTextColorResource(v, R.id.meta, R.color.mute);
        v.setContentDescription(R.id.check, title + " 완료");
        v.setOnClickFillInIntent(R.id.check, new Intent().putExtra("done", t.id()));
        v.setOnClickFillInIntent(R.id.text, new Intent().putExtra("open", t.id()));
        return v;
    }
}
