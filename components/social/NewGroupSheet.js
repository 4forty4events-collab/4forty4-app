import React, { useEffect, useState } from 'react';
import { View, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Avatar } from './PostCard';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { useAddablePeople, useCreateGroup } from '../../lib/social/groupHooks';

// Start a group with people the viewer already knows (follows either way, or an existing
// conversation). The server re-checks each person and refuses strangers or blocks.
export function NewGroupSheet({ visible, onClose, meId, onCreated }) {
  const { t } = useLocale();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [error, setError] = useState(null);
  const { data: people = [], isLoading } = useAddablePeople(meId, visible);
  const create = useCreateGroup();
  useEffect(() => { if (visible) { setName(''); setPicked(new Set()); setError(null); } }, [visible]);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const submit = () => create.mutate({ name: name.trim(), memberIds: [...picked] }, {
    onSuccess: (groupId) => onCreated?.(groupId, name.trim()),
    onError: (e) => setError(errorText(e, t)),
  });

  return (
    <Sheet visible={visible} onClose={onClose} title={t('grp.newGroup')}>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('grp.namePh')} placeholderTextColor={colors.textMute}
        maxLength={60} accessibilityLabel={t('grp.name')} />
      <AppText variant="label" color={colors.textLo} style={styles.section}>{t('grp.pickPeople')}</AppText>
      <ScrollView style={{ maxHeight: 320 }}>
        {!isLoading && people.length === 0 ? <AppText variant="meta" color={colors.textLo}>{t('grp.noneToAdd')}</AppText> : null}
        {people.map((p) => {
          const on = picked.has(p.id);
          return (
            <Pressable key={p.id} style={styles.row} onPress={() => toggle(p.id)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={p.full_name}>
              <Avatar url={p.avatar_url} name={p.full_name} size={36} />
              <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>{p.full_name}</AppText>
              <View style={[styles.check, on && styles.checkOn]}>{on ? <Icon name="check" size={14} color={colors.onAccent} /> : null}</View>
            </Pressable>
          );
        })}
      </ScrollView>
      {error ? <AppText variant="caption" color={colors.danger} style={styles.section}>{error}</AppText> : null}
      <Button label={picked.size ? `${t('grp.create')} · ${t('grp.selectedN', { n: picked.size })}` : t('grp.create')}
        disabled={!name.trim() || picked.size === 0} loading={create.isPending} onPress={submit} style={styles.section} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, color: colors.textHi, backgroundColor: colors.bgBase },
  section: { marginTop: space.md, marginBottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
