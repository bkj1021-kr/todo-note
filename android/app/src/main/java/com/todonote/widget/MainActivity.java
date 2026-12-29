package com.todonote.widget;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.widget.TextView;
import android.widget.Toast;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.GoogleAuthProvider;

/** 로그인하고 위젯을 추가하는 화면. 로그인한 뒤에는 앱 아이콘을 길게 눌러 '위젯 설정'으로 엽니다. */
public final class MainActivity extends Activity {
    private CredentialManager credentials;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        credentials = CredentialManager.create(this);
        findViewById(R.id.login).setOnClickListener(v -> signIn());
        findViewById(R.id.logout).setOnClickListener(v -> {
            if (!Store.hasPending(this)) { signOut(); return; }
            new AlertDialog.Builder(this).setMessage("아직 서버에 보내지 못한 완료 표시가 있어요. 지금 로그아웃하면 사라져요.")
                .setPositiveButton("로그아웃", (d, w) -> signOut()).setNegativeButton("취소", null).show();
        });
        findViewById(R.id.open).setOnClickListener(v -> HomeActivity.open(this, "all"));
        findViewById(R.id.pin).setOnClickListener(v -> {
            AppWidgetManager m = AppWidgetManager.getInstance(this);
            if (!m.isRequestPinAppWidgetSupported() || !m.requestPinAppWidget(new ComponentName(this, TodoWidget.class), null, null))
                toast("홈 화면을 길게 눌러 위젯 목록에서 추가해 주세요");
        });
    }

    @Override protected void onResume() {
        super.onResume();
        show();
        if (FirebaseAuth.getInstance().getCurrentUser() != null) { SyncWorker.every15Minutes(this); SyncWorker.soon(this, 0); }
    }

    private void show() {
        FirebaseUser u = FirebaseAuth.getInstance().getCurrentUser();
        String message = Store.message(this);
        ((TextView) findViewById(R.id.status)).setText(u == null ? "웹앱과 같은 Google 계정으로 로그인하세요" : u.getEmail() + (message.isEmpty() ? "" : "\n" + message));
        findViewById(R.id.login).setVisibility(u == null ? View.VISIBLE : View.GONE);
        findViewById(R.id.pin).setVisibility(u == null ? View.GONE : View.VISIBLE);
        findViewById(R.id.logout).setVisibility(u == null ? View.GONE : View.VISIBLE);
    }

    private void signIn() {
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(getString(R.string.default_web_client_id)).build()).build();
        credentials.getCredentialAsync(this, request, null, getMainExecutor(), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override public void onResult(GetCredentialResponse r) {
                Credential c = r.getCredential();
                String token = GoogleIdTokenCredential.createFrom(c.getData()).getIdToken();
                FirebaseAuth.getInstance().signInWithCredential(GoogleAuthProvider.getCredential(token, null)).addOnCompleteListener(MainActivity.this, t -> {
                    if (!t.isSuccessful()) { fail(t.getException()); return; }
                    Store.signIn(MainActivity.this);
                    SyncWorker.every15Minutes(MainActivity.this);
                    SyncWorker.soon(MainActivity.this, 0);
                    TodoWidget.draw(MainActivity.this);
                    show();
                });
            }
            @Override public void onError(GetCredentialException e) { if (!(e instanceof GetCredentialCancellationException)) fail(e); }
        });
    }

    private void signOut() {
        SyncWorker.cancelAll(this);
        FirebaseAuth.getInstance().signOut();
        Store.clear(this);
        TodoWidget.draw(this);
        credentials.clearCredentialStateAsync(new ClearCredentialStateRequest(), null, getMainExecutor(), new CredentialManagerCallback<Void, ClearCredentialException>() {
            @Override public void onResult(Void v) {}
            @Override public void onError(ClearCredentialException e) { Log.w("todo-widget", e); }
        });
        show();
    }

    private void fail(Exception e) {
        Log.w("todo-widget", e);
        toast("로그인하지 못했어요. " + (e == null ? "" : e.getMessage()));
    }
    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }
}
