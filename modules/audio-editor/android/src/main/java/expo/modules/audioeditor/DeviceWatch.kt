package expo.modules.audioeditor

import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.os.Build

/**
 * Tells the app when headphones, a Bluetooth speaker or car audio connect or disconnect
 * (`kind`: "bluetooth", "wired" or "usb"). The devices already there when watching starts are
 * reported by Android straight away: those are skipped, so only real changes come through.
 */
class DeviceWatch(private val onChange: (connected: Boolean, kind: String, name: String) -> Unit) : AudioDeviceCallback() {
  private var first = true

  override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) {
    if (first) { first = false; return }
    added.forEach { d -> kindOf(d)?.let { onChange(true, it, d.productName?.toString() ?: "") } }
  }

  override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) {
    removed.forEach { d -> kindOf(d)?.let { onChange(false, it, d.productName?.toString() ?: "") } }
  }

  private fun kindOf(d: AudioDeviceInfo): String? {
    if (!d.isSink) return null
    return when (d.type) {
      AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "bluetooth"
      AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "wired"
      AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
      else -> if (Build.VERSION.SDK_INT >= 31 && d.type == AudioDeviceInfo.TYPE_BLE_HEADSET) "bluetooth" else null
    }
  }
}
