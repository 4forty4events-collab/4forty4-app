// Native: swipe a stop left to reveal delete. (The stop sheet also has "Remove from plan",
// so the action never depends on a gesture.)
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
export function SwipeRow({ children, renderRightActions }) {
  return <ReanimatedSwipeable friction={2} rightThreshold={40} renderRightActions={renderRightActions}>{children}</ReanimatedSwipeable>;
}
