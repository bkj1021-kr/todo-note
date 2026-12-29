package com.todonote.widget;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/** 위젯에서 할 일을 완료하거나 앱을 엽니다. 화면은 없습니다. */
public final class ActionActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        String done = getIntent().getStringExtra("done"), open = getIntent().getStringExtra("open");
        if (done != null) {
            Store.pending(this, done, true);
            SyncWorker.done(this, done);
            TodoWidget.draw(this);
            Toast.makeText(this, "완료했어요", Toast.LENGTH_SHORT).show();
        } else {
            HomeActivity.open(this, open != null ? "todos?open=todos:" + Uri.encode(open) : "add".equals(getIntent().getAction()) ? "todos" : "all");
        }
        finish();
    }
}
