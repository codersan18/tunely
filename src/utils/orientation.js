import { Dimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

// Phones stay upright; tablets and big foldables turn freely (the player then puts the cover
// beside the controls). Videos turn on their own (utils/videoControls.js).
export const isTablet = () => {
  const { width, height } = Dimensions.get('screen');
  return Math.min(width, height) >= 600;
};

export function defaultOrientation() {
  const run = isTablet()
    ? ScreenOrientation.unlockAsync()
    : ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  run.catch(() => {});
}
