// "Good morning <profile name>" on Home.
import { tr } from '../i18n';

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return tr('Good night');
  if (h < 12) return tr('Good morning');
  if (h < 17) return tr('Good afternoon');
  return tr('Good evening');
}
