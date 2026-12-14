import React from 'react';
import { registerRootComponent } from 'expo';

import App from './App';
import CrashScreen from './src/components/CrashScreen';
import { installCrashReporter } from './src/utils/crashReports';

// Errors are reported before anything else runs (utils/crashReports.js), and a screen that breaks
// shows "Something went wrong" with a restart button instead of a blank screen.
installCrashReporter();

function Root() {
  return (
    <CrashScreen>
      <App />
    </CrashScreen>
  );
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => Root);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(Root);
