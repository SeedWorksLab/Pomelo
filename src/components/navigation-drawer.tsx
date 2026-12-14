import { useEffect, useState } from 'react';
import { Animated, BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appbar, Avatar, Divider, Drawer, IconButton, Text } from 'react-native-paper';
import { useNavigation } from 'expo-router';
import { useAppTheme } from '../theme';
import { useCloud } from '../cloud/provider';
import { useReducedMotion } from './use-reduced-motion';
import type { Label } from '../models/note';
import { useLanguage } from '../theme/language';
import type { Project } from '../models/project';

export type NoteSection = 'notes' | 'archive' | 'trash' | `label:${string}` | `project:${string}`;

interface Props {
  visible: boolean;
  overlay?: boolean;
  section: NoteSection;
  labels: Label[];
  projects?: Project[];
  onAddLabel: () => void;
  onAddProject?: () => void;
  onOpenProject?: (id: string) => void;
  onReparentProject?: (id: string, parentId: string | null) => void;
  onReorderProject?: (id: string, targetId: string) => void;
  onClose: () => void;
  onSelect: (destination: NoteSection | 'settings') => void;
}

export function NavigationDrawer({ visible, overlay = false, section, labels, projects = [], onAddLabel, onAddProject, onOpenProject, onReparentProject, onReorderProject, onClose, onSelect }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const cloud = useCloud();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(320, width * 0.8);
  const [animatedWidth] = useState(() => new Animated.Value(0));
  const [mounted, setMounted] = useState(visible);
  const reduceMotion = useReducedMotion();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [movingProject, setMovingProject] = useState<string | null>(null);
  const roots = projects.filter((p) => !p.parentId);
  const childrenOf = (id: string) => projects.filter((p) => p.parentId === id);

  useEffect(() => {
    const animation = Animated.timing(animatedWidth, {
      toValue: visible ? drawerWidth : 0, duration: reduceMotion ? 0 : 180, useNativeDriver: false,
    });
    animation.start(({ finished }) => { if (finished) setMounted(visible); });
    return () => animation.stop();
  }, [animatedWidth, drawerWidth, reduceMotion, visible]);

  useEffect(() => {
    if (!visible) return;
    if (Platform.OS === 'web') {
      const closeOnEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && navigation.isFocused()) { event.preventDefault(); onClose(); }
      };
      document.addEventListener('keydown', closeOnEscape);
      return () => document.removeEventListener('keydown', closeOnEscape);
    }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      onClose(); return true;
    });
    return () => listener.remove();
  }, [navigation, onClose, visible]);

  return <Animated.View style={{ width: overlay ? drawerWidth : animatedWidth, flex: overlay ? undefined : undefined, overflow: 'hidden', ...(overlay ? { height: '100%' } : {}) }}
    pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    {(visible || mounted) && <Animated.View style={[styles.drawer, {
        width: drawerWidth, backgroundColor: theme.colors.surface,
        borderRightColor: theme.colors.outlineVariant,
        transform: [{ translateX: Animated.subtract(animatedWidth, drawerWidth) }],
      }]}>
        <View style={{ flex: 1, paddingTop: overlay ? insets.top : 0, paddingBottom: overlay ? insets.bottom : 0 }}>
          <Appbar.Header statusBarHeight={0} style={{ backgroundColor: theme.colors.surface }}>
            <Appbar.Action icon="close" accessibilityLabel={t('closeMenu')} onPress={onClose} />
            <View style={[styles.brand, { gap: theme.spacing[2] }]}>
              <Image source={require('../../assets/pomelo-logo.jpg')} accessibilityLabel="Pomelo logo"
                style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />
              <Text variant="titleLarge">Pomelo</Text>
            </View>
          </Appbar.Header>
          {cloud.signedIn && <View style={{ padding: theme.spacing[4], gap: theme.spacing[2] }}>
            {cloud.picture
              ? <Avatar.Image size={48} source={{ uri: cloud.picture }} accessibilityLabel="Seed account profile picture" />
              : <Avatar.Icon size={48} icon="account" accessibilityLabel="Seed account" />}
            <Text variant="titleMedium" numberOfLines={2}>{cloud.username}</Text>
            <Text variant="bodySmall" accessibilityLiveRegion="polite">
              {cloud.error ? 'Sync needs attention in Settings' : cloud.busy ? 'Syncing…' : cloud.message}
            </Text>
          </View>}
          <Divider />
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: theme.spacing[4] }}>
             <Drawer.Item label={t('notes')} icon="note-outline" active={section === 'notes'}
               accessibilityLabel={t('notes')} accessibilityState={{ selected: section === 'notes' }}
              onPress={() => onSelect('notes')} />
              <Drawer.Item label={t('archive')} icon="archive-outline" active={section === 'archive'}
               accessibilityLabel={t('archive')} accessibilityState={{ selected: section === 'archive' }}
               onPress={() => onSelect('archive')} />
              <Drawer.Item label={t('trash')} icon="trash-can-outline" active={section === 'trash'} onPress={() => onSelect('trash')} />
             <Divider style={{ margin: theme.spacing[4] }} />
              <Text variant="labelLarge" style={{ marginHorizontal: theme.spacing[4] }}>{t('labels')}</Text>
              <Drawer.Item label={t('addLabel')} icon="plus" onPress={onAddLabel} />
             {labels.map((label) => <Drawer.Item key={label.id} label={label.name}
               icon={({ size }) => <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: label.color }} />}
               active={section === `label:${label.id}`} onPress={() => onSelect(`label:${label.id}`)} />)}
            <Divider style={{ margin: theme.spacing[4] }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: theme.spacing[4] }}>
              <Text variant="labelLarge">{t('projects')}</Text>
              {onAddProject && <IconButton icon="plus" size={18} accessibilityLabel={t('addProject')} onPress={onAddProject} />}
            </View>
            {movingProject && (() => {
              const moving = projects.find((p) => p.id === movingProject);
              const siblings = projects.filter((p) => (p.parentId ?? null) === (moving?.parentId ?? null));
              const idx = siblings.findIndex((p) => p.id === movingProject);
              const canIndent = !!moving && !moving.parentId && !projects.some((p) => p.parentId === moving.id);
              const canOutdent = !!moving?.parentId;
              return <View style={{ marginHorizontal: theme.spacing[2], marginBottom: theme.spacing[2], gap: 2 }}>
                <Text variant="labelSmall" style={{ marginHorizontal: theme.spacing[2], opacity: 0.8 }}>
                  Moving: {moving?.name || 'Project'}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  <IconButton icon="arrow-up" accessibilityLabel="Move project up" disabled={idx <= 0} onPress={() => { const t = siblings[idx - 1]; if (t && movingProject) onReorderProject?.(movingProject, t.id); }} />
                  <IconButton icon="arrow-down" accessibilityLabel="Move project down" disabled={idx < 0 || idx >= siblings.length - 1} onPress={() => { const t = siblings[idx + 1]; if (t && movingProject) onReorderProject?.(movingProject, t.id); }} />
                  <IconButton icon="format-indent-increase" accessibilityLabel="Indent project" disabled={!canIndent} onPress={() => {
                    if (!movingProject || idx <= 0) return;
                    const parent = siblings[idx - 1];
                    if (parent) { onReparentProject?.(movingProject, parent.id); setMovingProject(null); }
                  }} />
                  <IconButton icon="format-indent-decrease" accessibilityLabel="Outdent project" disabled={!canOutdent} onPress={() => { if (movingProject) { onReparentProject?.(movingProject, null); setMovingProject(null); } }} />
                  <IconButton icon="close" accessibilityLabel="Cancel move" onPress={() => setMovingProject(null)} />
                </View>
              </View>;
            })()}
            {roots.map((project) => {
              const kids = childrenOf(project.id);
              const isCollapsed = !!collapsed[project.id];
              const moving = movingProject === project.id;
              return <View key={project.id}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 4, backgroundColor: moving ? theme.colors.secondaryContainer : undefined, borderRadius: 12, marginHorizontal: 12 }}>
                  {kids.length > 0 && <IconButton size={18} style={{ margin: 0, marginRight: 2 }} icon={isCollapsed ? 'chevron-right' : 'chevron-down'} accessibilityLabel={isCollapsed ? 'Expand project' : 'Collapse project'} onPress={() => setCollapsed((c) => ({ ...c, [project.id]: !c[project.id] }))} />}
                  <Pressable style={{ flex: 1 }} onLongPress={() => setMovingProject((m) => m === project.id ? null : project.id)} delayLongPress={250}>
                    <Drawer.Item label={project.name || 'Untitled project'} icon="folder-outline"
                      style={{ marginHorizontal: 0, marginLeft: 0 }}
                      active={section === `project:${project.id}`}
                      onPress={() => {
                        if (movingProject && movingProject !== project.id) {
                          const source = projects.find((p) => p.id === movingProject);
                          const isChildMove = !!source?.parentId;
                          if (!isChildMove && source && !childrenOf(source.id).length) {
                            // Tap a root project while moving a root project: indent under it.
                            onReparentProject?.(movingProject, project.id);
                          } else {
                            onReorderProject?.(movingProject, project.id);
                          }
                          setMovingProject(null);
                          return;
                        }
                        onOpenProject?.(project.id);
                      }} />
                  </Pressable>
                  <IconButton size={18} icon={moving ? 'close' : 'swap-vertical'} accessibilityLabel={moving ? 'Cancel move' : `Move ${project.name || 'project'}`} onPress={() => setMovingProject((m) => m === project.id ? null : project.id)} />
                </View>
                {!isCollapsed && kids.map((child) => {
                  const movingChild = movingProject === child.id;
                  return <View key={child.id} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 44, paddingRight: 4, backgroundColor: movingChild ? theme.colors.secondaryContainer : undefined, borderRadius: 12, marginRight: 12 }}>
                    <Pressable style={{ flex: 1 }} onLongPress={() => setMovingProject((m) => m === child.id ? null : child.id)} delayLongPress={250}>
                      <Drawer.Item label={child.name || 'Untitled project'} icon="subdirectory-arrow-right"
                        style={{ marginHorizontal: 0 }}
                        active={section === `project:${child.id}`}
                        onPress={() => {
                          if (movingProject && movingProject !== child.id) {
                            onReorderProject?.(movingProject, child.id);
                            setMovingProject(null);
                            return;
                          }
                          onOpenProject?.(child.id);
                        }} />
                    </Pressable>
                    <IconButton size={18} icon={movingChild ? 'close' : 'swap-vertical'} accessibilityLabel={movingChild ? 'Cancel move' : `Move ${child.name || 'project'}`} onPress={() => setMovingProject((m) => m === child.id ? null : child.id)} />
                  </View>;
                })}
              </View>;
            })}
            <Divider style={{ margin: theme.spacing[4] }} />
             <Drawer.Item label={t('settings')} icon="cog-outline" accessibilityLabel={t('settings')}
              onPress={() => onSelect('settings')} />
          </ScrollView>
        </View>
      </Animated.View>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  drawer: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth },
  brand: { flexDirection: 'row', alignItems: 'center' },
});
