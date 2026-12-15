import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appbar, Avatar, Divider, Drawer, IconButton, Text } from 'react-native-paper';
import { useNavigation } from 'expo-router';
import { useAppTheme } from '../theme';
import { useCloud } from '../cloud/provider';
import { useReducedMotion } from './use-reduced-motion';
import type { Label } from '../models/note';
import { useLanguage } from '../theme/language';
import type { Project } from '../models/project';
import { getProjectDropTarget, moveProjectInList, type ProjectDropTarget } from '../services/project-order';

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
  onDropProject?: (id: string, targetId: string, placement: ProjectDropTarget['placement']) => void;
  onClose: () => void;
  onSelect: (destination: NoteSection | 'settings') => void;
}

interface RowBounds { id: string; y: number; height: number }

export function NavigationDrawer({ visible, overlay = false, section, labels, projects = [], onAddLabel, onAddProject, onOpenProject, onDropProject, onClose, onSelect }: Props) {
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
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ProjectDropTarget | null>(null);
  const dragId = useRef<string | null>(null);
  const dropTargetRef = useRef<ProjectDropTarget | null>(null);
  const rowBounds = useRef(new Map<string, RowBounds>());
  const rowRefs = useRef(new Map<string, View>());
  const scrollRef = useRef<ScrollView>(null);
  const projectsRef = useRef(projects);
  const onDropProjectRef = useRef(onDropProject);
  const roots = projects.filter((p) => !p.parentId);
  const childrenOf = (id: string) => projects.filter((p) => p.parentId === id);

  useEffect(() => { projectsRef.current = projects; }, [projects]);
  useEffect(() => { onDropProjectRef.current = onDropProject; }, [onDropProject]);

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

  const measureRow = (id: string) => {
    const ref = rowRefs.current.get(id);
    if (!ref) return;
    (ref as any).measureInWindow?.((_x: number, y: number, _w: number, height: number) => {
      if (height > 0) rowBounds.current.set(id, { id, y, height });
    });
  };

  const registerRow = (id: string, ref: View | null) => {
    if (!ref) {
      rowRefs.current.delete(id);
      rowBounds.current.delete(id);
      return;
    }
    rowRefs.current.set(id, ref);
    measureRow(id);
  };

  const measureAllRows = () => {
    for (const id of rowRefs.current.keys()) measureRow(id);
  };

  const clearDrag = () => {
    dragId.current = null;
    dropTargetRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
  };

  const updateDropTarget = (pageY: number) => {
    const source = dragId.current;
    if (!source) return;
    const currentProjects = projectsRef.current;
    for (const [id, bounds] of rowBounds.current) {
      if (id === source) continue;
      if (pageY >= bounds.y && pageY <= bounds.y + bounds.height) {
        const next = getProjectDropTarget(currentProjects, source, id, pageY, bounds);
        const resolved = next && moveProjectInList(currentProjects, source, next) ? next : null;
        dropTargetRef.current = resolved;
        setDropTarget(resolved);
        return;
      }
    }
  };

  const finishDrag = () => {
    const source = dragId.current;
    const target = dropTargetRef.current;
    clearDrag();
    if (source && target) onDropProjectRef.current?.(source, target.targetId, target.placement);
  };

  const beginDrag = (id: string) => {
    measureAllRows();
    dragId.current = id;
    setDraggingId(id);
    setDropTarget(null);
  };

  // Stable handlers for drag (read at call time).
  const handlersRef = useRef<{ updateDropTarget: (y: number) => void; finishDrag: () => void; clearDrag: () => void; beginDrag: (id: string) => void } | null>(null);
  useEffect(() => {
    handlersRef.current = { updateDropTarget, finishDrag, clearDrag, beginDrag };
  });

  // Native drag: PanResponder on container while dragging (scroll disabled).
  const [panHandlers, setPanHandlers] = useState<any>({});
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => !!dragId.current,
      onMoveShouldSetPanResponder: () => !!dragId.current,
      onPanResponderMove: (_event, gesture) => { if (dragId.current) handlersRef.current?.updateDropTarget(gesture.moveY); },
      onPanResponderRelease: () => handlersRef.current?.finishDrag(),
      onPanResponderTerminate: () => handlersRef.current?.clearDrag(),
      onPanResponderTerminationRequest: () => false,
    });
    setPanHandlers(responder.panHandlers);
  }, []);

  // Web pointer drag: pointer down on row, global move/up.
  const webPending = useRef<{ id: string; pointerId: number; x: number; y: number; timer: ReturnType<typeof setTimeout> | null; active: boolean; pointerTypeIsMouse: boolean } | null>(null);
  const clearWebPending = () => {
    const p = webPending.current;
    if (p?.timer) clearTimeout(p.timer);
    webPending.current = null;
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const move = (e: PointerEvent) => {
      const p = webPending.current;
      if (p && !p.active) {
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        if (Math.hypot(dx, dy) < 6) return;
        if (p.pointerTypeIsMouse) {
          // Mouse: drag starts on movement.
          if (p.timer) { clearTimeout(p.timer); p.timer = null; }
          p.active = true;
          handlersRef.current?.beginDrag(p.id);
        } else {
          // Touch/pen: if moved before hold timer, treat as scroll.
          clearWebPending();
          return;
        }
      }
      if (dragId.current) {
        e.preventDefault();
        handlersRef.current?.updateDropTarget(e.clientY);
      }
    };
    const up = (e: PointerEvent) => {
      const p = webPending.current;
      if (p && !p.active) { clearWebPending(); return; }
      clearWebPending();
      if (dragId.current) {
        e.preventDefault();
        handlersRef.current?.finishDrag();
      }
    };
    const cancel = () => { clearWebPending(); if (dragId.current) handlersRef.current?.clearDrag(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, []);

  const startWebPointer = (id: string, e: any) => {
    if (dragId.current) return;
    const ne = e?.nativeEvent ?? e;
    if (ne?.button !== 0) return;
    clearWebPending();
    const pointerType = ne?.pointerType ?? 'mouse';
    const pointerId = ne?.pointerId ?? 0;
    const x = ne?.clientX ?? ne?.pageX ?? 0;
    const y = ne?.clientY ?? ne?.pageY ?? 0;
    if (pointerType === 'mouse') {
      webPending.current = { id, pointerId, x, y, timer: null, active: false, pointerTypeIsMouse: true };
      return;
    }
    // Touch/pen: hold to start drag.
    const timer = setTimeout(() => {
      const cur = webPending.current;
      if (!cur || cur.id !== id) return;
      cur.active = true;
      handlersRef.current?.beginDrag(id);
    }, 250);
    webPending.current = { id, pointerId, x, y, timer, active: false, pointerTypeIsMouse: false };
  };

  const renderProjectRow = (project: Project, depth: 0 | 1) => {
    const id = project.id;
    const active = section === `project:${id}`;
    const dragging = draggingId === id;
    const target = dropTarget?.targetId === id ? dropTarget : null;
    const borderColor = theme.colors.primary;
    const indicatorStyle = target?.placement === 'before'
      ? { borderTopWidth: 2, borderTopColor: borderColor }
      : target?.placement === 'after'
        ? { borderBottomWidth: 2, borderBottomColor: borderColor }
        : target?.placement === 'inside'
          ? { borderColor, borderWidth: 2, backgroundColor: theme.colors.secondaryContainer }
          : undefined;
    return (
      <View
        key={id}
        ref={(ref) => registerRow(id, ref)}
        onLayout={() => measureRow(id)}
        style={[
          { borderRadius: 12, marginHorizontal: 12, marginLeft: depth === 1 ? 44 : 12, marginRight: 12 },
          dragging ? { opacity: 0.45 } : null,
          indicatorStyle,
        ]}
      >
        <Pressable
          accessibilityLabel={`${project.name || 'Untitled project'}${depth === 1 ? ', sub-project' : ''}. Press and hold to drag.`}
          accessibilityHint="Press and hold, then drag to reorder. Drag onto another project to make it a sub-project."
          onLongPress={Platform.OS === 'web' ? undefined : () => beginDrag(id)}
          delayLongPress={250}
          disabled={!!draggingId && draggingId !== id}
          onPress={() => {
            if (draggingId) return;
            onOpenProject?.(id);
          }}
          {...(Platform.OS === 'web' ? {
            onPointerDown: (e: any) => startWebPointer(id, e),
          } as any : {})}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 4 }}>
            {depth === 0 && childrenOf(id).length > 0 && <IconButton
              size={18}
              style={{ margin: 0, marginRight: 2 }}
              icon={collapsed[id] ? 'chevron-right' : 'chevron-down'}
              accessibilityLabel={collapsed[id] ? 'Expand project' : 'Collapse project'}
              onPress={() => setCollapsed((c) => ({ ...c, [id]: !c[id] }))}
            />}
            <View style={{ flex: 1 }} pointerEvents="none">
              <Drawer.Item
                label={project.name || 'Untitled project'}
                icon={depth === 0 ? 'folder-outline' : 'subdirectory-arrow-right'}
                style={{ marginHorizontal: 0 }}
                active={active}
              />
            </View>
            <IconButton
              size={18}
              icon={dragging ? 'close' : 'drag'}
              accessibilityLabel={dragging ? `Cancel moving ${project.name || 'project'}` : `Hold and drag ${project.name || 'project'}`}
              disabled={!!draggingId && !dragging}
              onLongPress={Platform.OS === 'web' ? undefined : () => beginDrag(id)}
              delayLongPress={180}
              onPress={() => { if (dragging) clearDrag(); }}
              {...(Platform.OS === 'web' ? { onPointerDown: (e: any) => { e?.stopPropagation?.(); startWebPointer(id, e); } } as any : {})}
            />
          </View>
        </Pressable>
      </View>
    );
  };

  return <Animated.View style={{ width: overlay ? drawerWidth : animatedWidth, overflow: 'hidden', ...(overlay ? { height: '100%' } : {}) }}
    pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    {(visible || mounted) && <Animated.View style={[styles.drawer, {
        width: drawerWidth, backgroundColor: theme.colors.surface,
        borderRightColor: theme.colors.outlineVariant,
        transform: [{ translateX: Animated.subtract(animatedWidth, drawerWidth) }],
      }]}>
        <View style={{ flex: 1, paddingTop: overlay ? insets.top : 0, paddingBottom: overlay ? insets.bottom : 0 }}
          {...(draggingId && Platform.OS !== 'web' ? panHandlers : {})}>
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
          <ScrollView ref={scrollRef} scrollEnabled={!draggingId}
            automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingVertical: theme.spacing[4] }}>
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
            {draggingId && <Text variant="labelSmall" style={{ marginHorizontal: theme.spacing[4], marginBottom: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>
              Drag to reorder. Drop on the middle of a project to nest it.
            </Text>}
            {roots.map((project) => {
              const kids = childrenOf(project.id);
              const isCollapsed = !!collapsed[project.id];
              return <View key={project.id}>
                {renderProjectRow(project, 0)}
                {!isCollapsed && kids.map((child) => renderProjectRow(child, 1))}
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
