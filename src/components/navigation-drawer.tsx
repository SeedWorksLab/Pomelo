import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appbar, Avatar, Divider, Drawer, IconButton, Text } from 'react-native-paper';
import { useNavigation } from 'expo-router';
import { useAppTheme } from '../theme';
import { useCloud } from '../cloud/provider';
import { useReducedMotion } from './use-reduced-motion';
import type { Label, NoteViewKey } from '../models/note';
import { useLanguage } from '../theme/language';
import type { Project } from '../models/project';
import type { Notebook } from '../models/notebook';
import { getProjectDropTarget, moveProjectInList, type ProjectDropTarget } from '../services/project-order';
import { getNotebookDropTarget, moveNotebookInList } from '../services/notebook-order';

export type NoteSection = NoteViewKey;

type TreeKind = 'project' | 'notebook';

interface Props {
  visible: boolean;
  overlay?: boolean;
  section: NoteSection;
  labels: Label[];
  projects?: Project[];
  notebooks?: Notebook[];
  onAddLabel: () => void;
  onAddProject?: () => void;
  onOpenProject?: (id: string) => void;
  onDropProject?: (id: string, targetId: string, placement: ProjectDropTarget['placement']) => void;
  onAddNotebook?: () => void;
  onOpenNotebook?: (id: string) => void;
  onDropNotebook?: (id: string, targetId: string, placement: ProjectDropTarget['placement']) => void;
  onClose: () => void;
  onSelect: (destination: NoteSection | 'settings') => void;
  /** Controlled drawer width progress in pixels (0 closed .. drawerWidth open). */
  progress?: Animated.Value;
  /** Drawer width in pixels; required when progress is provided. */
  drawerWidthPx?: number;
}

interface RowBounds { id: string; y: number; height: number }

const rowKey = (kind: TreeKind, id: string) => `${kind}:${id}`;
const parseRowKey = (key: string): { kind: TreeKind; id: string } => {
  const separator = key.indexOf(':');
  return { kind: key.slice(0, separator) as TreeKind, id: key.slice(separator + 1) };
};

export function NavigationDrawer({ visible, overlay = false, section, labels, projects = [], notebooks = [],
  onAddLabel, onAddProject, onOpenProject, onDropProject, onAddNotebook, onOpenNotebook, onDropNotebook,
  onClose, onSelect, progress, drawerWidthPx }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const cloud = useCloud();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerWidth = drawerWidthPx ?? Math.min(320, width * 0.8);
  const [internalWidth] = useState(() => new Animated.Value(0));
  const animatedWidth = progress ?? internalWidth;
  const [mounted, setMounted] = useState(visible);
  const reduceMotion = useReducedMotion();
  // Mount immediately when opened (render-time adjustment avoids setState-in-effect).
  if (visible && !mounted) setMounted(true);
  const shown = visible || mounted;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ProjectDropTarget | null>(null);
  const dragId = useRef<string | null>(null);
  const dropTargetRef = useRef<ProjectDropTarget | null>(null);
  const rowBounds = useRef(new Map<string, RowBounds>());
  const rowRefs = useRef(new Map<string, View>());
  const scrollRef = useRef<ScrollView>(null);
  const projectsRef = useRef(projects);
  const notebooksRef = useRef(notebooks);
  const onDropProjectRef = useRef(onDropProject);
  const onDropNotebookRef = useRef(onDropNotebook);

  useEffect(() => { projectsRef.current = projects; }, [projects]);
  useEffect(() => { notebooksRef.current = notebooks; }, [notebooks]);
  useEffect(() => { onDropProjectRef.current = onDropProject; }, [onDropProject]);
  useEffect(() => { onDropNotebookRef.current = onDropNotebook; }, [onDropNotebook]);

  useEffect(() => {
    if (progress) return;
    const animation = Animated.timing(internalWidth, {
      toValue: visible ? drawerWidth : 0, duration: reduceMotion ? 0 : 180, useNativeDriver: false,
    });
    animation.start(({ finished }) => { if (finished) setMounted(visible); });
    return () => animation.stop();
  }, [progress, internalWidth, drawerWidth, reduceMotion, visible]);

  // When controlled by a gesture, unmount once it has fully closed.
  useEffect(() => {
    if (!progress || visible) return;
    const id = progress.addListener(({ value }) => { if (value <= 0) setMounted(false); });
    return () => progress.removeListener(id);
  }, [progress, visible]);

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

  const measureRow = (key: string) => {
    const ref = rowRefs.current.get(key);
    if (!ref) return;
    (ref as any).measureInWindow?.((_x: number, y: number, _w: number, height: number) => {
      if (height > 0) rowBounds.current.set(key, { id: key, y, height });
    });
  };

  const registerRow = (key: string, ref: View | null) => {
    if (!ref) {
      rowRefs.current.delete(key);
      rowBounds.current.delete(key);
      return;
    }
    rowRefs.current.set(key, ref);
    measureRow(key);
  };

  const measureAllRows = () => {
    for (const key of rowRefs.current.keys()) measureRow(key);
  };

  const suppressNextClick = useRef(false);

  const clearDrag = () => {
    if (dragId.current) suppressNextClick.current = true;
    dragId.current = null;
    dropTargetRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
  };

  const updateDropTarget = (pageY: number) => {
    const sourceKey = dragId.current;
    if (!sourceKey) return;
    const { kind, id: sourceId } = parseRowKey(sourceKey);
    for (const [key, bounds] of rowBounds.current) {
      if (key === sourceKey || !key.startsWith(`${kind}:`)) continue;
      if (pageY >= bounds.y && pageY <= bounds.y + bounds.height) {
        const targetId = key.slice(kind.length + 1);
        const next = kind === 'project'
          ? getProjectDropTarget(projectsRef.current, sourceId, targetId, pageY, bounds)
          : getNotebookDropTarget(notebooksRef.current, sourceId, targetId, pageY, bounds);
        const resolved = next && (kind === 'project'
          ? moveProjectInList(projectsRef.current, sourceId, next)
          : moveNotebookInList(notebooksRef.current, sourceId, next)) ? next : null;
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
    if (source && target) {
      const { kind, id } = parseRowKey(source);
      if (kind === 'project') onDropProjectRef.current?.(id, target.targetId, target.placement);
      else onDropNotebookRef.current?.(id, target.targetId, target.placement);
    }
  };

  const beginDrag = (key: string) => {
    measureAllRows();
    dragId.current = key;
    setDraggingId(key);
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
    const pending = webPending.current;
    if (pending?.timer) clearTimeout(pending.timer);
    webPending.current = null;
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const move = (event: PointerEvent) => {
      const pending = webPending.current;
      if (pending && !pending.active) {
        const dx = event.clientX - pending.x;
        const dy = event.clientY - pending.y;
        if (Math.hypot(dx, dy) < 6) return;
        if (pending.pointerTypeIsMouse) {
          // Mouse: drag starts on movement.
          if (pending.timer) { clearTimeout(pending.timer); pending.timer = null; }
          pending.active = true;
          handlersRef.current?.beginDrag(pending.id);
        } else {
          // Touch/pen: if moved before hold timer, treat as scroll.
          clearWebPending();
          return;
        }
      }
      if (dragId.current) {
        event.preventDefault();
        handlersRef.current?.updateDropTarget(event.clientY);
      }
    };
    const up = (event: PointerEvent) => {
      const pending = webPending.current;
      if (pending && !pending.active) { clearWebPending(); return; }
      clearWebPending();
      if (dragId.current) {
        event.preventDefault();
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

  const startWebPointer = (key: string, event: any) => {
    if (dragId.current) return;
    const native = event?.nativeEvent ?? event;
    if (native?.button !== 0) return;
    clearWebPending();
    suppressNextClick.current = false;
    const pointerType = native?.pointerType ?? 'mouse';
    const pointerId = native?.pointerId ?? 0;
    const x = native?.clientX ?? native?.pageX ?? 0;
    const y = native?.clientY ?? native?.pageY ?? 0;
    if (pointerType === 'mouse') {
      webPending.current = { id: key, pointerId, x, y, timer: null, active: false, pointerTypeIsMouse: true };
      return;
    }
    // Touch/pen: hold to start drag.
    const timer = setTimeout(() => {
      const pending = webPending.current;
      if (!pending || pending.id !== key) return;
      pending.active = true;
      handlersRef.current?.beginDrag(key);
    }, 250);
    webPending.current = { id: key, pointerId, x, y, timer, active: false, pointerTypeIsMouse: false };
  };

  const draggingKind = draggingId ? parseRowKey(draggingId).kind : null;

  const renderTreeRow = (item: Project | Notebook, depth: 0 | 1, kind: TreeKind) => {
    const key = rowKey(kind, item.id);
    const active = section === `${kind}:${item.id}`;
    const dragging = draggingId === key;
    const target = draggingKind === kind && dropTarget?.targetId === item.id ? dropTarget : null;
    const borderColor = theme.colors.primary;
    const indicatorStyle = target?.placement === 'before'
      ? { borderTopWidth: 2, borderTopColor: borderColor }
      : target?.placement === 'after'
        ? { borderBottomWidth: 2, borderBottomColor: borderColor }
        : target?.placement === 'inside'
          ? { borderColor, borderWidth: 2, backgroundColor: theme.colors.secondaryContainer }
          : undefined;
    const label = item.name || (kind === 'project' ? 'Untitled project' : 'Untitled notebook');
    const nestedLabel = kind === 'project' ? 'sub-project' : 'sub-notebook';
    const icon = kind === 'project'
      ? (depth === 0 ? 'folder-outline' : 'subdirectory-arrow-right')
      : (depth === 0 ? 'notebook-outline' : 'book-open-outline');
    const children = (kind === 'project' ? projects : notebooks).filter((entry) => entry.parentId === item.id);
    const open = () => {
      if (draggingId) return;
      if (suppressNextClick.current) {
        suppressNextClick.current = false;
        return;
      }
      if (kind === 'project') onOpenProject?.(item.id);
      else onOpenNotebook?.(item.id);
    };
    const rowLabel = `${label}${depth === 1 ? `, ${nestedLabel}` : ''}`;
    const dragHint = `Press and hold, then drag to reorder. Drag onto another ${kind} to make it a ${nestedLabel}.`;
    return (
      <View
        key={key}
        ref={(ref) => registerRow(key, ref)}
        onLayout={() => measureRow(key)}
        style={[
          { borderRadius: 12, marginHorizontal: 12, marginLeft: depth === 1 ? 44 : 12, marginRight: 12 },
          dragging ? { opacity: 0.45 } : null,
          indicatorStyle,
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 4 }}>
          {depth === 0 && children.length > 0 && <IconButton
            size={18}
            style={{ margin: 0, marginRight: 2 }}
            icon={collapsed[key] ? 'chevron-right' : 'chevron-down'}
            accessibilityLabel={collapsed[key] ? `Expand ${kind}` : `Collapse ${kind}`}
            onPress={() => setCollapsed((state) => ({ ...state, [key]: !state[key] }))}
          />}
          <View style={{ flex: 1 }}>
            {Platform.OS === 'web' ? (
              <Drawer.Item
                label={label}
                icon={icon}
                style={{ marginHorizontal: 0 }}
                active={active}
                accessibilityLabel={rowLabel}
                accessibilityHint={dragHint}
                disabled={!!draggingId && draggingId !== key}
                onPress={open}
                {...({ onPointerDown: (event: any) => startWebPointer(key, event) } as any)}
              />
            ) : (
              <Pressable
                accessibilityLabel={`${rowLabel}. Press and hold to drag.`}
                accessibilityHint={dragHint}
                onLongPress={() => beginDrag(key)}
                delayLongPress={250}
                disabled={!!draggingId && draggingId !== key}
                onPress={open}
              >
                <View pointerEvents="none">
                  <Drawer.Item
                    label={label}
                    icon={icon}
                    style={{ marginHorizontal: 0 }}
                    active={active}
                  />
                </View>
              </Pressable>
            )}
          </View>
          <IconButton
            size={18}
            icon={dragging ? 'close' : 'drag'}
            accessibilityLabel={dragging ? `Cancel moving ${label}` : `Hold and drag ${label}`}
            disabled={!!draggingId && !dragging}
            onLongPress={Platform.OS === 'web' ? undefined : () => beginDrag(key)}
            delayLongPress={180}
            onPress={() => { if (dragging) clearDrag(); }}
            {...(Platform.OS === 'web' ? { onPointerDown: (event: any) => { event?.stopPropagation?.(); startWebPointer(key, event); } } as any : {})}
          />
        </View>
      </View>
    );
  };

  const renderTree = (kind: TreeKind) => {
    const items = kind === 'project' ? projects : notebooks;
    return items.filter((item) => !item.parentId).map((item) => {
      const key = rowKey(kind, item.id);
      const kids = items.filter((entry) => entry.parentId === item.id);
      const isCollapsed = !!collapsed[key];
      return <View key={key}>
        {renderTreeRow(item, 0, kind)}
        {!isCollapsed && kids.map((child) => renderTreeRow(child, 1, kind))}
      </View>;
    });
  };

  return <Animated.View style={{ width: overlay ? drawerWidth : animatedWidth, overflow: 'hidden', ...(overlay ? { height: '100%' } : {}) }}
    pointerEvents={shown ? 'auto' : 'none'} accessibilityElementsHidden={!shown}
    importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}>
    {shown && <Animated.View style={[styles.drawer, {
        width: drawerWidth, backgroundColor: theme.colors.surface,
        borderRightColor: theme.colors.outlineVariant,
        transform: [{ translateX: Animated.subtract(animatedWidth, drawerWidth) }],
      }]}>
        <View style={{ flex: 1, paddingTop: overlay ? insets.top : 0, paddingBottom: overlay ? insets.bottom : 0 }}
          {...(draggingId && Platform.OS !== 'web' ? panHandlers : {})}>
          <Appbar.Header statusBarHeight={0} style={{ backgroundColor: theme.colors.surface }}>
            <Appbar.Action icon="close" accessibilityLabel={t('closeMenu')} onPress={onClose} />
            <View style={[styles.brand, { gap: theme.spacing[2] }]}>
              <Image source={require('../../assets/pomelo-icon-new.png')} accessibilityLabel="Pomelo logo"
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
              {cloud.offline ? t('offlineLocal') : cloud.error ? 'Sync needs attention in Settings' : cloud.busy ? 'Syncing…' : cloud.message}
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
            {draggingKind === 'project' && <Text variant="labelSmall" style={{ marginHorizontal: theme.spacing[4], marginBottom: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>
              Drag to reorder. Drop on the middle of a project to nest it.
            </Text>}
            {renderTree('project')}
            <Divider style={{ margin: theme.spacing[4] }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: theme.spacing[4] }}>
              <Text variant="labelLarge">{t('notebooks')}</Text>
              {onAddNotebook && <IconButton icon="plus" size={18} accessibilityLabel={t('addNotebook')} onPress={onAddNotebook} />}
            </View>
            {draggingKind === 'notebook' && <Text variant="labelSmall" style={{ marginHorizontal: theme.spacing[4], marginBottom: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>
              Drag to reorder. Drop on the middle of a notebook to nest it.
            </Text>}
            {renderTree('notebook')}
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
