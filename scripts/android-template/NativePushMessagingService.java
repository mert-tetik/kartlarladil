package __PACKAGE__;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.text.TextUtils;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

public final class NativePushMessagingService extends FirebaseMessagingService {
    private static final String CHANNEL_ID = "foxiesdeck-inactivity";
    private static final String DEFAULT_TAG = "foxiesdeck-inactivity";

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        String title = bounded(data.get("title"), 120);
        String body = bounded(data.get("body"), 300);
        Uri target = createTrustedNotificationUri(data);
        if (title == null || body == null || target == null
                || !NotificationManagerCompat.from(this).areNotificationsEnabled()) return;

        createNotificationChannelIfNeeded();
        Intent launchIntent = new Intent(this, LauncherActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(target)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        int requestCode = target.toString().hashCode();
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                requestCode,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        String tag = bounded(data.get("tag"), 80);
        String logId = bounded(data.get("logId"), 64);
        String notificationTag = tag == null ? DEFAULT_TAG : tag;
        int notificationId = logId == null ? 0 : logId.hashCode();

        NotificationCompat.Builder notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setOnlyAlertOnce(true);
        try {
            NotificationManagerCompat.from(this).notify(notificationTag, notificationId, notification.build());
        } catch (SecurityException ignored) {
            // The user may revoke notification permission between the state check and notify().
        }
    }

    private Uri createTrustedNotificationUri(Map<String, String> data) {
        String rawUrl = data.get("targetUrl");
        if (rawUrl == null || rawUrl.length() > 2_048) return null;
        Uri parsed = Uri.parse(rawUrl);
        String host = parsed.getHost();
        if (!"https".equalsIgnoreCase(parsed.getScheme())
                || parsed.getUserInfo() != null
                || parsed.getPort() != -1 && parsed.getPort() != 443
                || !("www.foxiesdeck.com".equalsIgnoreCase(host) || "foxiesdeck.com".equalsIgnoreCase(host))) {
            return null;
        }

        Uri.Builder builder = parsed.buildUpon();
        String logId = bounded(data.get("logId"), 64);
        String openToken = bounded(data.get("openToken"), 256);
        if (logId != null) builder.appendQueryParameter("pushLog", logId);
        if (openToken != null) builder.appendQueryParameter("pushToken", openToken);
        return builder.build();
    }

    private void createNotificationChannelIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        manager.createNotificationChannel(new NotificationChannel(
                CHANNEL_ID,
                getString(R.string.appName),
                NotificationManager.IMPORTANCE_DEFAULT
        ));
    }

    private static String bounded(String value, int maxLength) {
        if (TextUtils.isEmpty(value)) return null;
        String normalized = value.trim();
        if (normalized.isEmpty() || normalized.length() > maxLength) return null;
        return normalized;
    }
}
