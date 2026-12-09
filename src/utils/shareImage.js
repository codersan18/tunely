// Share a picture of a view (Wrapped's summary card). The browser version is shareImage.web.js.
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';

/** Shares a PNG of `ref`. Resolves true if the share sheet opened, false if it couldn't. */
export async function shareViewAsImage(ref, title) {
  if (!ref?.current) return false;
  const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title });
  return true;
}
