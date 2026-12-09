package expo.modules.audioeditor

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

/**
 * "Wake up to music": an alarm-clock alarm that opens VibeRoom with the link viberoom://alarm at
 * the chosen time; the app then plays the chosen songs, getting louder. Android shows the alarm
 * in the status bar and on the lock screen like any alarm clock. Only one alarm is kept.
 */
object WakeAlarm {
  private const val REQUEST = 7001

  private fun open(context: Context): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("viberoom://alarm"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, REQUEST, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** False if Android doesn't let the app set exact alarms (Settings → Alarms & reminders). */
  fun allowed(context: Context): Boolean {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
  }

  /** Sets the alarm for `atMs` (milliseconds since 1970). Returns false if not allowed. */
  fun set(context: Context, atMs: Long): Boolean {
    if (!allowed(context)) return false
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = open(context)
    am.setAlarmClock(AlarmManager.AlarmClockInfo(atMs, pi), pi)
    return true
  }

  fun cancel(context: Context) {
    (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(open(context))
  }
}
