package com.todonote.widget;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/** 위젯에서 할 일을 완료하거나 웹앱을 엽니다. 화면은 없습니다. */
public final class ActionActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        String done = getIntent().getStringExtra("done");
        if (done != null) {
            Store.pending(this, done, true);
            SyncWorker.done(this, done);
            TodoWidget.draw(this);
            Toast.makeText(this, "완료했어요", Toast.LENGTH_SHORT).show();
        } else {
            openApp(this, getIntent().getStringExtra("open"));
        }
        finish();
    }

    static void openApp(Activity a, String id) {
        String url = "https://" + a.getString(R.string.project_id) + ".firebaseapp.com/#todos" + (id == null ? "" : "?open=todos:" + Uri.encode(id));
        try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException e) { Toast.makeText(a, "웹 브라우저가 없어 열 수 없어요", Toast.LENGTH_LONG).show(); }
        // 앱에서 고친 내용이 위젯에 빨리 보이도록 잠시 뒤 다시 받습니다.
        SyncWorker.soon(a, 60);
        SyncWorker.soon(a, 300);
    }
}
