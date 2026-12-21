import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, Button, Checkbox, Text } from 'react-native-paper';
import { beginSeedLogin, consumeHostedLogin, hostedWeb } from '../cloud/seed-login';
import { oauthClientId } from '../cloud/oauth-policy';
import { useCloud } from '../cloud/provider';
import { useLanguage } from '../theme/language';

export function HostedStorageGate({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(!hostedWeb());
  const [error, setError] = useState('');
  useEffect(() => {
    if (!hostedWeb()) return;
    let active = true;
    let unlock: (() => void) | undefined;
    const release = () => { unlock?.(); unlock = undefined; };
    const onPageHide = () => release();
    const onPageShow = (event: Event) => {
      if ('persisted' in event && (event as { persisted?: boolean }).persisted) window.location.reload();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    void (async () => {
      if (!crossOriginIsolated) {
        if (!navigator.serviceWorker || sessionStorage.getItem('pomelo.isolation.retry')) throw new Error('Browser storage isolation is unavailable.');
        await navigator.serviceWorker.register('/pomelo-isolation.js');
        await navigator.serviceWorker.ready;
        if (!active) return;
        sessionStorage.setItem('pomelo.isolation.retry', '1');
        window.location.reload();
        return;
      }
      sessionStorage.removeItem('pomelo.isolation.retry');
      if (!navigator.locks) throw new Error('Use a modern browser with Web Locks to open Pomelo.');
      await navigator.locks.request('pomelo-private-notebook', { ifAvailable: true }, (lock) => {
        if (!lock) throw new Error('Pomelo is open in another tab. Close that tab and reload.');
        if (!active) return;
        setReady(true);
        return new Promise<void>((resolve) => { unlock = resolve; });
      });
    })().catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Browser storage is unavailable.'); });
    return () => {
      active = false;
      release();
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);
  if (ready) return children;
  return <View style={{ padding: 24 }}>{error ? <Text>{error}</Text> : <ActivityIndicator accessibilityLabel="Preparing local storage" />}</View>;
}

export function HostedSessionGate({ children }: PropsWithChildren) {
  const cloud = useCloud();
  const { t } = useLanguage();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(hostedWeb());
  const started = useRef(false);
  const client = cloud.client;
  useEffect(() => {
    if (!hostedWeb() || started.current) return;
    started.current = true;
    void (async () => {
      const callback = window.location.pathname === '/auth/callback/' && window.location.search;
      if (callback) {
        const fields = consumeHostedLogin();
        if (fields) await client.signInWithSeed(fields);
      } else await client.restore();
    })().catch(() => setError('Seed sign-in could not be verified. Try again.')).finally(() => setChecking(false));
  }, [client]);
  if (!hostedWeb() || cloud.signedIn) return children;
  return <View style={{ flex: 1, justifyContent: 'center', alignSelf: 'center', width: '100%', maxWidth: 420, padding: 24, gap: 16 }}>
    <Text variant="headlineMedium">Pomelo</Text>
    <Text>Sign in with your Seed account to open Pomelo on the web.</Text>
    {checking || cloud.busy ? <ActivityIndicator accessibilityLabel="Restoring your account" /> :
      oauthClientId() ? <>
        <Checkbox.Item label="Allow Seed Cloud to sync my notebook" status={consent ? 'checked' : 'unchecked'} onPress={() => setConsent(!consent)} />
        <Button mode="contained" disabled={!consent} onPress={() => {
          setError('');
          void beginSeedLogin().catch(() => setError('Could not open Seed sign-in.'));
        }}>{t('signIn')}</Button>
      </> : <Text>Seed sign-in is not configured in this build.</Text>}
    {(cloud.error || error) && <Text accessibilityLiveRegion="polite">{cloud.error || error}</Text>}
  </View>;
}
