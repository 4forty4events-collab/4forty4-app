// Back, from any screen. A page opened from a link, a notification or a home-screen icon has
// nothing behind it, and goBack() would silently do nothing: go to its natural parent instead.
export function leave(navigation, parent = 'Main') {
  if (navigation.canGoBack()) navigation.goBack(); else navigation.reset({ index: 0, routes: [{ name: parent }] });
}
