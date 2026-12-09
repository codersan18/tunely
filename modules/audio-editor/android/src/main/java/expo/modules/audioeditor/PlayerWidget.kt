package expo.modules.audioeditor

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.widget.RemoteViews

// The home screen widget: the song that's playing, with Previous / Play-Pause / Next. Stretched
// to two rows or more it shows a big cover (viberoom_widget_large.xml); on Android 12+ its
// colours follow the wallpaper (drawable-v31).
// The app tells it what's playing (update(), from JS). Its buttons press the same media keys as
// headphones do, so they reach the app's player like the lock screen buttons. If the app isn't
// running, a button opens it instead.
class PlayerWidget : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    render(context, manager, ids)
  }

  // Resized on the home screen: small or big layout.
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    render(context, manager, intArrayOf(id))
  }

  override fun onReceive(context: Context, intent: Intent) {
    val key = when (intent.action) {
      ACTION_TOGGLE -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
      ACTION_NEXT -> KeyEvent.KEYCODE_MEDIA_NEXT
      ACTION_PREVIOUS -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
      else -> { super.onReceive(context, intent); return }
    }
    if (!appRunning) { openApp(context); return }
    val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val now = SystemClock.uptimeMillis()
    am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, key, 0))
    am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, key, 0))
  }

  companion object {
    private const val PREFS = "viberoom_widget"
    private const val ACTION_TOGGLE = "expo.modules.audioeditor.widget.TOGGLE"
    private const val ACTION_NEXT = "expo.modules.audioeditor.widget.NEXT"
    private const val ACTION_PREVIOUS = "expo.modules.audioeditor.widget.PREVIOUS"

    // Set once the app has told the widget anything in this process: after the app is closed by
    // Android, a fresh process starts with this false, and the buttons open the app.
    @Volatile var appRunning = false

    /** Called by the app whenever the song or play/pause changes. */
    fun update(context: Context, title: String, artist: String, playing: Boolean, cover: String?) {
      appRunning = true
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        .putString("title", title)
        .putString("artist", artist)
        .putBoolean("playing", playing)
        .putString("cover", cover ?: "")
        .apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, PlayerWidget::class.java))
      if (ids.isNotEmpty()) render(context, manager, ids)
    }

    private fun openApp(context: Context) {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      try { context.startActivity(launch) } catch (e: Exception) { }
    }

    private fun button(context: Context, action: String, code: Int): PendingIntent =
      PendingIntent.getBroadcast(
        context, code,
        Intent(context, PlayerWidget::class.java).setAction(action),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

    private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val title = prefs.getString("title", "") ?: ""
      val artist = prefs.getString("artist", "") ?: ""
      // After a restart the app hasn't said anything yet: show it as paused.
      val playing = appRunning && prefs.getBoolean("playing", false)
      val cover = prefs.getString("cover", "") ?: ""

      val art = coverBitmap(cover)
      ids.forEach { id ->
        val tall = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= 100
        val views = RemoteViews(context.packageName, if (tall) R.layout.viberoom_widget_large else R.layout.viberoom_widget)
        fill(context, views, title, artist, playing, art)
        manager.updateAppWidget(id, views)
      }
    }

    private fun fill(context: Context, views: RemoteViews, title: String, artist: String, playing: Boolean, art: android.graphics.Bitmap?) {
      views.setTextViewText(R.id.widget_title, if (title.isEmpty()) "VibeRoom" else title)
      views.setTextViewText(R.id.widget_artist, if (title.isEmpty()) "Tap to open your music" else artist)
      views.setViewVisibility(R.id.widget_artist, View.VISIBLE)
      views.setImageViewResource(R.id.widget_play, if (playing) R.drawable.viberoom_widget_pause else R.drawable.viberoom_widget_play)
      views.setContentDescription(R.id.widget_play, if (playing) "Pause" else "Play")

      if (art != null) views.setImageViewBitmap(R.id.widget_cover, art)
      else views.setImageViewResource(R.id.widget_cover, context.applicationInfo.icon)

      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launch != null) {
        val open = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        views.setOnClickPendingIntent(R.id.widget_info, open)
        views.setOnClickPendingIntent(R.id.widget_cover, open)
      }
      views.setOnClickPendingIntent(R.id.widget_play, button(context, ACTION_TOGGLE, 1))
      views.setOnClickPendingIntent(R.id.widget_next, button(context, ACTION_NEXT, 2))
      views.setOnClickPendingIntent(R.id.widget_previous, button(context, ACTION_PREVIOUS, 3))
    }

    // The cover as a small picture (widgets can't hold big ones), or null.
    private fun coverBitmap(cover: String) = try {
      if (cover.isEmpty()) null else {
        val path = Uri.parse(cover).path ?: cover
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        var sample = 1
        while (bounds.outWidth / sample > 256 || bounds.outHeight / sample > 256) sample *= 2
        BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
      }
    } catch (e: Exception) { null }
  }
}
