// A screen that breaks says so and offers a way on, instead of taking the whole app to a blank page. The rest keeps going:
// the tab bar, a call in progress, the other screens.
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { Button } from '../ui/Button';
import { useLocale } from '../../providers/LocaleProvider';
import { reportFault } from '../../lib/faults/report';
import { isChunkFault } from '../../lib/faults/describe';

function Broken({ error, onAgain, onHome }) {
  const { t } = useLocale(); const part = isChunkFault(error);
  return (
    <View style={styles.page} accessibilityRole="alert">
      <View style={styles.words}>
        <AppText variant="display" accessibilityRole="header">{t(part ? 'fault.partTitle' : 'fault.title')}</AppText>
        <AppText variant="body" color={colors.textLo}>{t(part ? 'fault.partBody' : 'fault.body')}</AppText>
        <View style={styles.row}>
          <Button label={t('fault.again')} full={false} onPress={onAgain} />
          {onHome ? <Button label={t('lost.go')} full={false} variant="secondary" onPress={onHome} /> : null}
        </View>
      </View>
    </View>
  );
}
export class ScreenGuard extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error: error ?? new Error() }; }
  componentDidCatch(error) { reportFault(error, 'screen', this.props.name); }
  // A part that did not download stays failed for the whole visit: only a fresh page asks for it again.
  again = () => { if (isChunkFault(this.state.error) && Platform.OS === 'web') window.location.reload(); else this.setState({ error: null }); };
  home = () => { this.setState({ error: null }); this.props.onHome(); };
  render() { return this.state.error ? <Broken error={this.state.error} onAgain={this.again} onHome={this.props.onHome ? this.home : null} /> : this.props.children; }
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgBase, justifyContent: 'center' }, words: { gap: space.md, padding: space.xl, maxWidth: 560, width: '100%', alignSelf: 'center' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingTop: space.sm },
});
