// Web: import the root view file directly, not the package index. The index re-exports
// ReanimatedSwipeable/ReanimatedDrawerLayout, which pull all of react-native-reanimated
// (~920 KB with gesture-handler) into the first-load bundle. On web this root is only a
// View plus a context flag; the same module is what the lazily-loaded swipeable reads,
// so swipe-to-delete in an outing keeps working (it now loads with that screen).
export { default as GestureRoot } from 'react-native-gesture-handler/lib/module/components/GestureHandlerRootView';
