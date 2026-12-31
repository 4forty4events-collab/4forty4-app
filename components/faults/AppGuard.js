// The last net, around everything, languages and sign-in included: so it can use none of them. Its few words are written here.
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { reportFault } from '../../lib/faults/report';
import { dismissBootScreen } from '../../lib/boot';

const WORDS = {
  en: ['Purday has stopped', 'Something went wrong on our side. What you saved is safe.', 'Open again'],
  fr: ['Purday s’est arrêté', 'Un problème est survenu de notre côté. Ce que vous avez enregistré est en sécurité.', 'Rouvrir'],
  ar: ['توقف Purday', 'حدث خطأ من جهتنا. ما حفظته في أمان.', 'افتح من جديد'],
};
const language = () => { try { const l = window.localStorage.getItem('app.language') ?? document.documentElement.lang?.slice(0, 2); return WORDS[l] ? l : 'en'; } catch { return 'en'; } };
export class AppGuard extends React.Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(error) { reportFault(error, 'app'); dismissBootScreen(); }
  open = () => { if (Platform.OS === 'web') window.location.assign('/'); else this.setState({ broken: false }); };
  render() {
    if (!this.state.broken) return this.props.children;
    const l = language(); const [title, body, again] = WORDS[l]; const dir = l === 'ar' ? 'rtl' : 'ltr';
    return (
      <View accessibilityRole="alert" lang={l} dir={dir} style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FAF9F2', padding: 28 }}>
        <View style={{ maxWidth: 440, gap: 14 }}>
          <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700', color: '#17221A' }}>{title}</Text>
          <Text style={{ fontSize: 16, lineHeight: 24, color: '#4A564C' }}>{body}</Text>
          <Pressable accessibilityRole="button" onPress={this.open} style={{ alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 22, borderRadius: 24, backgroundColor: '#1D4A31' }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: '#FFFFFF' }}>{again}</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}
