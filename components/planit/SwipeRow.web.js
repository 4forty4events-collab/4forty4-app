// Web: no swipe gesture (mouse and keyboard can't swipe). Removing a stop is the
// "Remove from plan" action in its sheet. Keeping reanimated out of the web build
// takes ~1 MB off the outing screen.
export function SwipeRow({ children }) { return children; }
