// Android Auto: lets the car find VibeRoom as a music app. Runs after expo-audio's plugin.
// - expo-audio's playback service (a media library service, patches/expo-audio+*.patch) is
//   opened to the car: exported, with the "media browser" actions Android Auto looks for
// - the app says it's a car media app (res/xml/automotive_app_desc.xml in modules/audio-editor)
const { withAndroidManifest } = require('expo/config-plugins');

const SERVICE = 'expo.modules.audio.service.AudioControlsService';
const ACTIONS = [
  'androidx.media3.session.MediaSessionService',
  'androidx.media3.session.MediaLibraryService',
  'android.media.browse.MediaBrowserService',
];

module.exports = function withAndroidAuto(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.service = app.service || [];
    let service = app.service.find((s) => s.$['android:name'] === SERVICE);
    if (!service) {
      service = { $: { 'android:name': SERVICE, 'android:foregroundServiceType': 'mediaPlayback' } };
      app.service.push(service);
    }
    service.$['android:exported'] = 'true';
    service['intent-filter'] = [{ action: ACTIONS.map((a) => ({ $: { 'android:name': a } })) }];

    app['meta-data'] = (app['meta-data'] || []).filter((m) => m.$['android:name'] !== 'com.google.android.gms.car.application');
    app['meta-data'].push({ $: { 'android:name': 'com.google.android.gms.car.application', 'android:resource': '@xml/automotive_app_desc' } });
    return cfg;
  });
};
