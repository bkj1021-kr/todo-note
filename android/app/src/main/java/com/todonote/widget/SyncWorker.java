package com.todonote.widget;

import android.content.Context;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreException;
import com.google.firebase.firestore.FirebaseFirestoreSettings;
import com.google.firebase.firestore.MemoryCacheSettings;
import com.google.firebase.firestore.Source;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;

/** 서버에 완료를 보내고, 할 일을 다시 받아 위젯을 고칩니다. */
public final class SyncWorker extends Worker {
    private static final Constraints ONLINE = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();

    public SyncWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

    /** 약 15분마다 새로 받습니다. 안드로이드가 허용하는 가장 짧은 간격입니다. */
    static void every15Minutes(Context c) {
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("sync", ExistingPeriodicWorkPolicy.KEEP,
            new PeriodicWorkRequest.Builder(SyncWorker.class, 15, TimeUnit.MINUTES).setConstraints(ONLINE).build());
    }

    static void soon(Context c, long delaySeconds) {
        WorkManager.getInstance(c).enqueueUniqueWork("sync" + delaySeconds, ExistingWorkPolicy.REPLACE,
            new OneTimeWorkRequest.Builder(SyncWorker.class).setInitialDelay(delaySeconds, TimeUnit.SECONDS).setConstraints(ONLINE).build());
    }

    /** 인터넷이 없으면 연결된 뒤에 보냅니다. */
    static void done(Context c, String id) {
        WorkManager.getInstance(c).enqueueUniqueWork("done/" + id, ExistingWorkPolicy.KEEP,
            new OneTimeWorkRequest.Builder(SyncWorker.class).setConstraints(ONLINE).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .setInputData(new Data.Builder().putString("done", id).build()).build());
    }

    static void cancelAll(Context c) { WorkManager.getInstance(c).cancelAllWork(); }

    @NonNull @Override public Result doWork() {
        synchronized (SyncWorker.class) { return run(); } // 겹쳐 돌면 옛 목록이 새 목록을 덮을 수 있습니다.
    }

    private Result run() {
        Context c = getApplicationContext();
        String id = getInputData().getString("done");
        FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) { Store.clear(c); TodoWidget.draw(c); return Result.success(); }
        CollectionReference todos = db().collection("users").document(user.getUid()).collection("todos");
        try {
            if (id != null) { complete(todos, id); }
            List<Store.Todo> list = new ArrayList<>();
            for (DocumentSnapshot d : Tasks.await(todos.whereEqualTo("done", false).get(Source.SERVER), 30, TimeUnit.SECONDS)) {
                list.add(new Store.Todo(d.getId(), Logic.text(d.get("title")), Logic.text(d.get("due")), Logic.text(d.get("repeat")), Logic.text(d.get("folder"))));
                created.put(d.getId(), d.get("created") instanceof Number n ? n.longValue() : 0L);
            }
            // 웹앱의 '모든 할 일'과 같은 순서: 마감일, 그다음 만든 순서
            list.sort((a, b) -> {
                int byDue = (a.due().isEmpty() ? "9999" : a.due()).compareTo(b.due().isEmpty() ? "9999" : b.due());
                return byDue != 0 ? byDue : Long.compare(created.get(a.id()), created.get(b.id()));
            });
            if (isStopped()) return Result.success(); // 그사이 로그아웃함
            Store.save(c, list);
            if (id != null) Store.pending(c, id, false);
        } catch (ExecutionException e) {
            Log.w("todo-widget", e);
            boolean denied = e.getCause() instanceof FirebaseFirestoreException f && f.getCode() == FirebaseFirestoreException.Code.PERMISSION_DENIED;
            if (!denied) return Result.retry();
            if (id != null) Store.pending(c, id, false);
            Store.fail(c, "이 계정은 이 앱을 쓸 수 없어요");
        } catch (Exception e) {
            Log.w("todo-widget", e);
            return Result.retry();
        }
        TodoWidget.draw(c);
        return Result.success();
    }

    private final Map<String, Long> created = new HashMap<>();
    private static FirebaseFirestore db;

    /** 기기에는 위젯에 보이는 내용만 남기려고 Firestore의 사본 저장을 끕니다. */
    private static FirebaseFirestore db() {
        if (db == null) {
            db = FirebaseFirestore.getInstance();
            db.setFirestoreSettings(new FirebaseFirestoreSettings.Builder().setLocalCacheSettings(MemoryCacheSettings.newBuilder().build()).build());
        }
        return db;
    }

    /** 다시 시도해도 결과가 같습니다. 이미 끝났거나 지워진 할 일은 건드리지 않습니다. */
    private static void complete(CollectionReference todos, String id) throws Exception {
        DocumentReference ref = todos.document(id);
        LocalDate today = LocalDate.now();
        Tasks.await(todos.getFirestore().runTransaction(tx -> {
            DocumentSnapshot d = tx.get(ref);
            if (!d.exists() || Boolean.TRUE.equals(d.getBoolean("done"))) return null;
            Map<String, Object> t = d.getData();
            long now = System.currentTimeMillis();
            String next = Logic.nextId(id, t, today);
            boolean create = !next.isEmpty() && !tx.get(todos.document(next)).exists();
            if (create) tx.set(todos.document(next), Logic.nextTodo(id, t, next, now));
            tx.update(ref, "done", true, "doneAt", now, "updated", now);
            if (create) tx.update(ref, "nextId", next);
            return null;
        }), 30, TimeUnit.SECONDS);
    }
}
