package com.todonote.widget;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** 앱을 열면 웹앱의 노트와 할 일 목록을 주소창 없이 바로 보여 줍니다. 로그인 전이면 로그인 화면으로 갑니다. */
public final class HomeActivity extends LauncherActivity {
    private static final String PAGE = "page";

    /** page는 웹앱 주소의 # 뒤에 오는 화면 이름입니다. */
    static void open(Context c, String page) {
        c.startActivity(new Intent(c, HomeActivity.class).putExtra(PAGE, page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (!shouldLaunchImmediately()) {
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
        } else if (state == null) {
            // 앱에서 고친 내용이 위젯에 빨리 보이도록 잠시 뒤 다시 받습니다.
            SyncWorker.soon(this, 60);
            SyncWorker.soon(this, 300);
        }
    }

    // 로그인 화면의 '할 일과 노트 열기'는 로그인하지 않아도 엽니다.
    @Override protected boolean shouldLaunchImmediately() { return Store.signedIn(this) || getIntent().hasExtra(PAGE); }

    @Override protected Uri getLaunchingUrl() {
        String page = getIntent().getStringExtra(PAGE);
        return Uri.parse(getString(R.string.site) + "/#" + (page == null ? "all" : page));
    }
}
