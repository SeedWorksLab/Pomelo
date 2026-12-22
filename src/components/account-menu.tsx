import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Icon, Menu } from 'react-native-paper';
import { openURL } from 'expo-linking';
import { useCloud } from '../cloud/provider';
import { CENTRAL_ACCOUNT } from '../cloud/oauth-policy';
import { SEED_CLOUD_ORIGIN } from '../cloud/network-policy';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';
import { syncBlue } from '../theme/tokens/colors';

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const cloud = useCloud();
  const theme = useAppTheme();
  const { t } = useLanguage();
  const status = cloud.offline ? 'offline' : cloud.error ? 'syncError' : cloud.busy || !cloud.lastSyncedAt ? 'syncing' : 'synced';
  return <Menu visible={open} onDismiss={() => setOpen(false)} anchor={
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
      accessibilityLabel={`${t('account')}${cloud.signedIn ? `: ${t(status)}` : ''}`}
      accessibilityState={{ expanded: open }}
      style={{ marginLeft: theme.spacing[3], marginRight: theme.spacing[2], padding: theme.spacing[1] }}>
      {cloud.picture ? <Avatar.Image size={36} source={{ uri: cloud.picture }} /> :
        cloud.signedIn ? <Avatar.Icon size={36} icon="account" /> :
          <Image source={require('../../assets/pomelo-icon-new.png')} style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />}
      {cloud.signedIn && <View style={[styles.badge, { borderColor: theme.colors.surface, backgroundColor: theme.colors.surface }]}>
        <Icon size={16}
          color={status === 'offline' ? theme.colors.onSurfaceVariant : status === 'syncing'
            ? syncBlue[theme.dark ? 'dark' : 'light']
            : theme.colors[status === 'syncError' ? 'error' : 'primary']}
          source={status === 'offline' ? 'wifi-off' : status === 'syncError'
            ? 'close-circle' : status === 'syncing' ? 'sync-circle' : 'check-circle'} />
      </View>}
    </Pressable>}>
    {cloud.signedIn ? <>
      <Menu.Item title={t('syncNow')} leadingIcon="sync" onPress={() => { setOpen(false); void cloud.client.sync(); }} />
      {cloud.server === SEED_CLOUD_ORIGIN && <Menu.Item title={t('manage')} leadingIcon="open-in-new"
        onPress={() => { setOpen(false); void openURL(CENTRAL_ACCOUNT).catch(() => undefined); }} />}
      <Menu.Item title={t('signOut')} leadingIcon="logout" onPress={() => { setOpen(false); void cloud.client.signOut(); }} />
    </> : <Menu.Item title={t('signIn')} leadingIcon="login" onPress={() => {
      setOpen(false); router.push({ pathname: '/settings', params: { page: 'account' } });
    }} />}
  </Menu>;
}
const styles = StyleSheet.create({ badge: { position: 'absolute', right: 0, bottom: 0, borderWidth: 1, borderRadius: 12 } });
