import { registerRootComponent } from 'expo';

import { installWebAlert } from './lib/webAlert';
import App from './App';

installWebAlert(); // web only: real dialogs instead of react-native-web's no-op Alert

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
