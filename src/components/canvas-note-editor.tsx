import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Polygon, Rect, Line } from 'react-native-svg';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';
import { NOTE_LIMITS } from '../models/note';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';
import type { CanvasDoc, CanvasPattern, CanvasPoint, CanvasShape, CanvasShapeKind, CanvasStroke } from '../models/note';
import { CANVAS_COLORS, CANVAS_PATTERNS, CANVAS_SHAPE_KINDS, CANVAS_WIDTHS, DEFAULT_CANVAS_COLOR, DEFAULT_CANVAS_SHAPE, DEFAULT_CANVAS_WIDTH, canvasPattern, gridStep, hitShape, hitStroke, makeShapeId, makeStrokeId, shapePolygonPoints, simplifyPoints } from '../services/canvas-doc';

type Tool = 'pan' | 'pen' | 'marker' | 'eraser' | 'text' | 'shape';
type ToolGroup = 'tools' | 'colors' | 'sizes' | 'background';

interface Props {
  doc: CanvasDoc;
  disabled?: boolean;
  onChange: (doc: CanvasDoc) => void;
  title?: string;
  ink?: string;
  hint?: string;
  onTitleChange?: (title: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  labelName?: string;
  onLabel?: () => void;
  onMore?: () => void;
  backgroundValue?: string;
  onBackgroundColor?: (color: string | null) => void;
  onBackgroundImage?: () => void;
  backgroundActive?: boolean;
  onBackgroundToggle?: () => void;
  backgroundPicker?: ReactNode;
}

interface Viewport { x: number; y: number; scale: number }
interface ActivePointer { x: number; y: number; type: string }

function toPath(points: CanvasPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x + 0.01} ${p.y + 0.01}`;
  }
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function CanvasNoteEditor({ doc, disabled, onChange, title = '', ink, hint, onTitleChange, canUndo, canRedo, onUndo, onRedo, labelName, onLabel, onMore,
  backgroundValue, onBackgroundColor, onBackgroundImage, backgroundActive, onBackgroundToggle, backgroundPicker }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const readOnly = !!disabled;
  const [viewport, setViewport] = useState<Viewport>({ x: 24, y: 24, scale: 1 });
  const [tool, setTool] = useState<Tool>(readOnly ? 'pan' : 'pen');
  const [color, setColor] = useState<string>(DEFAULT_CANVAS_COLOR);
  const [width, setWidth] = useState<number>(DEFAULT_CANVAS_WIDTH);
  const [drawWithTouch, setDrawWithTouch] = useState(false);
  const [openGroup, setOpenGroup] = useState<ToolGroup | null>(null);
  const [shapeKind, setShapeKind] = useState<CanvasShapeKind>(DEFAULT_CANVAS_SHAPE);
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null);
  const [activeShape, setActiveShape] = useState<CanvasShape | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const textInputRef = useRef<{ focus: () => void } | null>(null);
  const pointers = useRef(new Map<number, ActivePointer>());
  const panStart = useRef<{ viewport: Viewport; pointers: { id: number; x: number; y: number }[]; distance?: number; center?: { x: number; y: number } } | null>(null);
  const drawingPointer = useRef<number | null>(null);
  const pointerEventsSeen = useRef(false);
  const latestDocRef = useRef(doc);
  const latestViewportRef = useRef(viewport);
  useEffect(() => { latestDocRef.current = doc; }, [doc]);
  useEffect(() => { latestViewportRef.current = viewport; }, [viewport]);
  useEffect(() => {
    if (!readOnly && selectedTextId) textInputRef.current?.focus();
  }, [readOnly, selectedTextId]);

  const selectedText = doc.texts.find((box) => box.id === selectedTextId) ?? null;

  function screenToWorld(sx: number, sy: number, vp = latestViewportRef.current) {
    return { x: (sx - vp.x) / vp.scale, y: (sy - vp.y) / vp.scale };
  }

  function safePoint(sx: number, sy: number): CanvasPoint | null {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
    const p = screenToWorld(sx, sy);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    const max = 500000;
    const x = Math.max(-max, Math.min(max, p.x));
    const y = Math.max(-max, Math.min(max, p.y));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, p: 0.5 };
  }

  const activeStrokeRef = useRef<CanvasStroke | null>(null);
  const activeShapeRef = useRef<CanvasShape | null>(null);
  const shapeOriginRef = useRef<{ x: number; y: number } | null>(null);

  function beginStroke(pointerId: number, sx: number, sy: number) {
    const p = safePoint(sx, sy);
    if (!p) return;
    const stroke: CanvasStroke = { id: makeStrokeId(), tool: tool === 'marker' ? 'marker' : 'pen', color, width: tool === 'marker' ? Math.max(width, 8) : width,
      points: [p] };
    drawingPointer.current = pointerId;
    activeShapeRef.current = null;
    setActiveShape(null);
    activeStrokeRef.current = stroke;
    setActiveStroke(stroke);
  }

  function appendPoint(sx: number, sy: number) {
    const current = activeStrokeRef.current;
    if (!current) return;
    const p = safePoint(sx, sy);
    if (!p) return;
    const last = current.points[current.points.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1.2 / latestViewportRef.current.scale) return;
    const next = { ...current, points: [...current.points, p] };
    activeStrokeRef.current = next;
    setActiveStroke(next);
  }

  function finishStroke() {
    const current = activeStrokeRef.current;
    activeStrokeRef.current = null;
    drawingPointer.current = null;
    setActiveStroke(null);
    if (!current) return;
    const points = simplifyPoints(current.points, 1.2);
    if (points.length < 1) return;
    const next: CanvasDoc = { ...latestDocRef.current, version: 1, strokes: [...latestDocRef.current.strokes, { ...current, points }] };
    onChange(next);
  }

  function beginShape(pointerId: number, sx: number, sy: number) {
    const p = safePoint(sx, sy);
    if (!p) return;
    const shape: CanvasShape = { id: makeShapeId(), kind: shapeKind, x: p.x, y: p.y, width: 1, height: 1, color, strokeWidth: width };
    drawingPointer.current = pointerId;
    shapeOriginRef.current = { x: p.x, y: p.y };
    activeStrokeRef.current = null;
    setActiveStroke(null);
    activeShapeRef.current = shape;
    setActiveShape(shape);
  }

  function updateShape(sx: number, sy: number) {
    const current = activeShapeRef.current;
    const origin = shapeOriginRef.current;
    if (!current || !origin) return;
    const point = safePoint(sx, sy);
    if (!point) return;
    const endX = Math.min(100_000, Math.max(-100_000, point.x));
    const endY = Math.min(100_000, Math.max(-100_000, point.y));
    const next: CanvasShape = {
      ...current,
      x: Math.min(origin.x, endX),
      y: Math.min(origin.y, endY),
      width: Math.max(1, Math.round(Math.abs(endX - origin.x) * 10) / 10),
      height: Math.max(1, Math.round(Math.abs(endY - origin.y) * 10) / 10),
    };
    activeShapeRef.current = next;
    setActiveShape(next);
  }

  function finishShape() {
    const current = activeShapeRef.current;
    activeShapeRef.current = null;
    shapeOriginRef.current = null;
    drawingPointer.current = null;
    setActiveShape(null);
    if (!current || current.width < 4 || current.height < 4) return;
    onChange({ ...latestDocRef.current, shapes: [...(latestDocRef.current.shapes ?? []), current] });
  }

  const [erasedIds, setErasedIds] = useState<Set<string>>(new Set());
  const erasedRef = useRef<Set<string>>(new Set());
  function eraseAt(sx: number, sy: number) {
    const p = screenToWorld(sx, sy);
    const radius = Math.max(10, width * 1.5) / latestViewportRef.current.scale;
    let changed = false;
    const next = new Set(erasedRef.current);
    for (const stroke of latestDocRef.current.strokes) {
      if (next.has(stroke.id)) continue;
      if (hitStroke(stroke, p.x, p.y, radius)) { next.add(stroke.id); changed = true; }
    }
    for (const shape of latestDocRef.current.shapes ?? []) {
      if (next.has(shape.id)) continue;
      if (hitShape(shape, p.x, p.y, radius)) { next.add(shape.id); changed = true; }
    }
    if (changed) { erasedRef.current = next; setErasedIds(new Set(next)); }
  }
  function commitErase() {
    if (erasedRef.current.size === 0) return;
    const nextDoc: CanvasDoc = { ...latestDocRef.current, strokes: latestDocRef.current.strokes.filter((s) => !erasedRef.current.has(s.id)) };
    if (latestDocRef.current.shapes) nextDoc.shapes = latestDocRef.current.shapes.filter((shape) => !erasedRef.current.has(shape.id));
    erasedRef.current = new Set();
    setErasedIds(new Set());
    onChange(nextDoc);
  }

  function addTextAt(sx: number, sy: number) {
    const p = safePoint(sx, sy);
    if (!p) return;
    const id = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const box = { id, x: p.x, y: p.y, width: 220, text: '', color, fontSize: 22 };
    onChange({ ...latestDocRef.current, texts: [...latestDocRef.current.texts, box] });
    setSelectedTextId(id);
    setTool('pan');
  }

  function updateSelectedText(text: string) {
    if (!selectedTextId) return;
    onChange({ ...latestDocRef.current, texts: latestDocRef.current.texts.map((box) => box.id === selectedTextId ? { ...box, text } : box) });
  }

  function onLayout(e: LayoutChangeEvent) {
    const { width: w, height: h } = e.nativeEvent.layout;
    setLayout({ width: w, height: h });
  }

  function pointerTypeFromEvent(e: any): string {
    return e?.nativeEvent?.pointerType ?? (Platform.OS === 'web' ? 'mouse' : 'touch');
  }

  function eventXY(e: any): { x: number; y: number } | null {
    const ne = e?.nativeEvent ?? e;
    let x = ne?.locationX;
    let y = ne?.locationY;
    if ((x == null || y == null) && typeof ne?.offsetX === 'number' && typeof ne?.offsetY === 'number') {
      x = ne.offsetX; y = ne.offsetY;
    }
    if ((x == null || y == null) && typeof ne?.clientX === 'number' && typeof ne?.clientY === 'number') {
      const target = ne?.currentTarget ?? ne?.target;
      const rect = target?.getBoundingClientRect?.();
      if (rect) { x = ne.clientX - rect.left; y = ne.clientY - rect.top; }
    }
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }

  function handlePointerDown(e: any, fromPointerEvent = false) {
    if (fromPointerEvent) pointerEventsSeen.current = true;
    if (!fromPointerEvent && pointerEventsSeen.current) return;
    const ne = e.nativeEvent ?? e;
    const pt = eventXY(e);
    if (!pt) return;
    const id = ne?.pointerId ?? (fromPointerEvent ? 0 : 1);
    const type = pointerTypeFromEvent(e);
    pointers.current.set(id, { x: pt.x, y: pt.y, type });
    if (fromPointerEvent) {
      try { (e?.currentTarget ?? ne?.target)?.setPointerCapture?.(id); } catch {}
      e?.preventDefault?.();
    }
    const ids = [...pointers.current.keys()];
    if (ids.length >= 2) {
      // cancel drawing and start gesture
      if (drawingPointer.current !== null) { setActiveStroke(null); setActiveShape(null); activeStrokeRef.current = null; activeShapeRef.current = null; shapeOriginRef.current = null; drawingPointer.current = null; }
      const pts = ids.slice(0, 2).map((pid) => ({ id: pid, ...(pointers.current.get(pid)!) }));
      panStart.current = { viewport: latestViewportRef.current, pointers: pts, distance: dist(pts[0], pts[1]), center: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } };
      return;
    }

    const isPen = type === 'pen';
    const isDrawingTool = tool === 'pen' || tool === 'marker' || tool === 'eraser' || tool === 'shape';
    const isTextTool = tool === 'text';
    const canDraw = !readOnly && (isDrawingTool || isTextTool);
    const shouldDraw = canDraw && (isPen || type === 'mouse' || (type === 'touch' && (drawWithTouch || isTextTool)));
    // On web mouse/pen, default to drawing when a drawing tool is selected.
    if (tool === 'text' && shouldDraw) {
      addTextAt(pt.x, pt.y);
      pointers.current.delete(id);
      return;
    }
    if (tool === 'eraser' && shouldDraw) {
      drawingPointer.current = id;
      eraseAt(pt.x, pt.y);
      return;
    }
    if (tool === 'shape' && shouldDraw) {
      beginShape(id, pt.x, pt.y);
      return;
    }
    if (shouldDraw && (tool === 'pen' || tool === 'marker')) {
      beginStroke(id, pt.x, pt.y);
      return;
    }
    // pan
    panStart.current = { viewport: latestViewportRef.current, pointers: [{ id, x: pt.x, y: pt.y }] };
  }

  function handlePointerMove(e: any, fromPointerEvent = false) {
    if (!fromPointerEvent && pointerEventsSeen.current) return;
    const ne = e.nativeEvent ?? e;
    const pt = eventXY(e);
    if (!pt) return;
    if (fromPointerEvent) e?.preventDefault?.();
    const id = ne?.pointerId ?? (fromPointerEvent ? 0 : 1);
    const existing = pointers.current.get(id);
    if (!existing) return;
    pointers.current.set(id, { ...existing, x: pt.x, y: pt.y });
    if (drawingPointer.current === id) {
      if (tool === 'eraser') { eraseAt(pt.x, pt.y); return; }
      if (tool === 'shape') { updateShape(pt.x, pt.y); return; }
      appendPoint(pt.x, pt.y);
      return;
    }
    const start = panStart.current;
    if (!start) return;
    const ids = [...pointers.current.keys()];
    if (ids.length >= 2 && start.pointers.length >= 2) {
      const p1 = pointers.current.get(start.pointers[0].id);
      const p2 = pointers.current.get(start.pointers[1].id);
      if (!p1 || !p2 || !start.distance || !start.center) return;
      const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const distance = dist(p1, p2) || 1;
      const scale = Math.min(4, Math.max(0.25, start.viewport.scale * (distance / start.distance)));
      const worldCenter = { x: (start.center.x - start.viewport.x) / start.viewport.scale, y: (start.center.y - start.viewport.y) / start.viewport.scale };
      setViewport({ scale, x: center.x - worldCenter.x * scale, y: center.y - worldCenter.y * scale });
      return;
    }
    const p = pointers.current.get(start.pointers[0]?.id);
    if (!p) return;
    setViewport({ ...start.viewport, x: start.viewport.x + (p.x - start.pointers[0].x), y: start.viewport.y + (p.y - start.pointers[0].y) });
  }

  function handlePointerUp(e: any, fromPointerEvent = false) {
    if (!fromPointerEvent && pointerEventsSeen.current) return;
    const ne = e.nativeEvent ?? e;
    const id = ne?.pointerId ?? (fromPointerEvent ? 0 : 1);
    if (fromPointerEvent) {
      try { (e?.currentTarget ?? ne?.target)?.releasePointerCapture?.(id); } catch {}
      e?.preventDefault?.();
    }
    pointers.current.delete(id);
    if (drawingPointer.current === id) {
      if (tool === 'eraser') { drawingPointer.current = null; commitErase(); return; }
      if (tool === 'shape') { finishShape(); return; }
      finishStroke();
    }
    if (pointers.current.size === 0) panStart.current = null;
    else if (pointers.current.size === 1) {
      const [onlyId] = [...pointers.current.keys()];
      const p = pointers.current.get(onlyId)!;
      panStart.current = { viewport: latestViewportRef.current, pointers: [{ id: onlyId, x: p.x, y: p.y }] };
    }
  }

  const pattern = canvasPattern(doc);
  const setPattern = (nextPattern: CanvasPattern) => {
    if (readOnly) return;
    onChange({ ...latestDocRef.current, pattern: nextPattern });
  };
  const background = useMemo(() => {
    if (pattern === 'plain') return null;
    const size = gridStep(viewport.scale, pattern);
    const ox = ((viewport.x % size) + size) % size;
    const oy = ((viewport.y % size) + size) % size;
    const lines: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    const dots: { key: string; cx: number; cy: number }[] = [];
    if (pattern.startsWith('grid-')) {
      for (let x = ox; x < layout.width; x += size) lines.push({ key: `vx${x}`, x1: x, y1: 0, x2: x, y2: layout.height });
      for (let y = oy; y < layout.height; y += size) lines.push({ key: `hy${y}`, x1: 0, y1: y, x2: layout.width, y2: y });
    } else if (pattern.startsWith('lined-')) {
      for (let y = oy; y < layout.height; y += size) lines.push({ key: `hy${y}`, x1: 0, y1: y, x2: layout.width, y2: y });
    } else {
      for (let x = ox; x < layout.width; x += size) for (let y = oy; y < layout.height; y += size) dots.push({ key: `d${x}-${y}`, cx: x, cy: y });
    }
    return { lines, dots };
  }, [pattern, viewport.x, viewport.y, viewport.scale, layout.width, layout.height]);


  const toolButton = (icon: string, label: string, onPress: () => void, selected = false, buttonDisabled = false) =>
    <IconButton key={label} icon={icon} size={18} mode={selected ? 'contained' : 'outlined'}
      accessibilityLabel={label} accessibilityState={{ selected, disabled: buttonDisabled }} disabled={buttonDisabled} onPress={onPress} />;
  const groupButton = (group: ToolGroup, icon: string, label: string) => {
    const active = openGroup === group;
    return toolButton(icon, label, () => {
      if (backgroundActive) onBackgroundToggle?.();
      setOpenGroup(active ? null : group);
    }, active);
  };
  const renderShape = (shape: CanvasShape, key: string) => {
    if (shape.kind === 'circle') return <Ellipse key={key} cx={shape.x + shape.width / 2} cy={shape.y + shape.height / 2}
      rx={shape.width / 2} ry={shape.height / 2} stroke={shape.color} strokeWidth={shape.strokeWidth} fill="none" />;
    const points = shapePolygonPoints(shape.kind, shape.width, shape.height)
      .map((point) => `${point.x + shape.x},${point.y + shape.y}`).join(' ');
    return <Polygon key={key} points={points} stroke={shape.color} strokeWidth={shape.strokeWidth} fill="none"
      strokeLinejoin="round" />;
  };

  return <View style={styles.root}>
    <View style={[styles.canvasWrap, { borderColor: theme.colors.outlineVariant }, Platform.OS === 'web' ? ({ touchAction: 'none' } as any) : null]} onLayout={onLayout}
      {...({
        onPointerDown: (e: any) => handlePointerDown(e, true),
        onPointerMove: (e: any) => handlePointerMove(e, true),
        onPointerUp: (e: any) => handlePointerUp(e, true),
        onPointerCancel: (e: any) => handlePointerUp(e, true),
        onPointerLeave: (e: any) => handlePointerUp(e, true),
      } as any)}
      onStartShouldSetResponder={() => Platform.OS !== 'web'}
      onMoveShouldSetResponder={() => Platform.OS !== 'web'}
      onResponderGrant={(e) => { if (Platform.OS !== 'web') handlePointerDown(e, false); }}
      onResponderMove={(e) => { if (Platform.OS !== 'web') handlePointerMove(e, false); }}
      onResponderRelease={(e) => { if (Platform.OS !== 'web') handlePointerUp(e, false); }}
      onResponderTerminate={(e) => { if (Platform.OS !== 'web') handlePointerUp(e, false); }}>
      <Svg width={layout.width} height={layout.height}>
        <Rect x={0} y={0} width={layout.width} height={layout.height} fill="transparent" />
        {background && <G>
          {background.lines.map((line) => <Line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={theme.colors.outlineVariant} strokeWidth={1} opacity={0.5} />)}
          {background.dots.map((dot) => <Circle key={dot.key} cx={dot.cx} cy={dot.cy} r={1.2} fill={theme.colors.outlineVariant} opacity={0.7} />)}
        </G>}
        <G transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
          {doc.strokes.filter((stroke) => !erasedIds.has(stroke.id)).map((stroke) => <Path key={stroke.id} d={toPath(stroke.points)} stroke={stroke.color}
            strokeWidth={stroke.width} fill="none" strokeLinecap="round" strokeLinejoin="round"
            opacity={stroke.tool === 'marker' ? 0.45 : 1} />)}
          {activeStroke ? <Path d={toPath(activeStroke.points)} stroke={activeStroke.color} strokeWidth={activeStroke.width}
            fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={activeStroke.tool === 'marker' ? 0.45 : 1} /> : null}
          {(doc.shapes ?? []).filter((shape) => !erasedIds.has(shape.id)).map((shape) => renderShape(shape, shape.id))}
          {activeShape && renderShape(activeShape, 'active')}
          {doc.texts.map((box) => <G key={box.id}>
            {selectedTextId === box.id ? <Rect x={box.x - 4} y={box.y - 4} width={box.width + 8} height={Math.max(28, box.fontSize + 10)} fill="transparent" stroke={theme.colors.primary} strokeDasharray="4 3" /> : null}
          </G>)}
        </G>
      </Svg>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {doc.texts.map((box) => {
          const left = box.x * viewport.scale + viewport.x;
          const top = box.y * viewport.scale + viewport.y;
          if (left > layout.width + 200 || top > layout.height + 100 || left + box.width * viewport.scale < -100 || top < -100) return null;
          return <Text key={box.id} style={{ position: 'absolute', left, top, width: box.width * viewport.scale, color: box.color, fontSize: box.fontSize * viewport.scale }}>
            {box.text || (selectedTextId === box.id ? '' : '')}
          </Text>;
        })}
      </View>
      {!readOnly && <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {doc.texts.map((box) => {
          const left = box.x * viewport.scale + viewport.x;
          const top = box.y * viewport.scale + viewport.y;
          if (left > layout.width + 200 || top > layout.height + 100 || left + box.width * viewport.scale < -100 || top < -100) return null;
          return <View key={box.id} style={{ position: 'absolute', left, top, width: Math.max(40, box.width * viewport.scale), height: Math.max(24, box.fontSize * viewport.scale + 8) }}
            onStartShouldSetResponder={() => true}
            onResponderGrant={() => setSelectedTextId(box.id)}
            {...({ onPointerDown: (e: any) => { e.stopPropagation?.(); setSelectedTextId(box.id); } } as any)} />;
        })}
      </View>}
    </View>
    {!readOnly && selectedText && <View style={[styles.textEditor, styles.floatingEditor, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}>
      <IconButton icon="close" accessibilityLabel={t('closeTextEditor')} onPress={() => setSelectedTextId(null)} />
      <TextInput ref={textInputRef as any} mode="outlined" label={t('canvasText')} value={selectedText.text} onChangeText={updateSelectedText}
        style={{ flex: 1 }} />
      <IconButton icon="delete-outline" accessibilityLabel={t('delete')} onPress={() => {
        onChange({ ...latestDocRef.current, texts: latestDocRef.current.texts.filter((box) => box.id !== selectedText.id) });
        setSelectedTextId(null);
      }} />
    </View>}
    <View style={[styles.toolbar, styles.overlayBar, { backgroundColor: theme.colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.outlineVariant }]} pointerEvents="box-none">
      <TextInput value={title} onChangeText={(value) => onTitleChange?.(value)}
        placeholder={t('title')} placeholderTextColor={hint ?? theme.colors.onSurfaceVariant}
        accessibilityLabel={t('title')} underlineColorAndroid="transparent" maxLength={NOTE_LIMITS.title}
        editable={!readOnly && !!onTitleChange}
        style={[styles.canvasTitle, theme.fonts.headlineSmall, { color: ink ?? theme.colors.onSurface }]} />
      <View style={styles.toolRow}>
        {!readOnly && <>
          {groupButton('tools', 'gesture-tap-hold', t('canvasTools'))}
          {groupButton('colors', 'palette-outline', t('canvasColors'))}
          {groupButton('sizes', 'circle-small', t('canvasSizes'))}
          {groupButton('background', 'grid-outline', t('canvasBackground'))}
        </>}
        {onBackgroundToggle && toolButton('format-palette', t('noteBackground'), () => {
          setOpenGroup(null);
          onBackgroundToggle();
        }, !!backgroundActive, readOnly)}
        {onLabel && toolButton('label-outline', labelName ? `${t('label')}: ${labelName}` : t('chooseLabel'), () => {
          setOpenGroup(null);
          onLabel();
        }, !!labelName, readOnly)}
        {readOnly && <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>{t('canvasReadOnly')}</Text>}
        <View style={styles.fill} />
        {onUndo && toolButton('undo', t('undo'), onUndo, !!canUndo, readOnly || !canUndo)}
        {onRedo && toolButton('redo', t('redo'), onRedo, !!canRedo, readOnly || !canRedo)}
        {onMore && toolButton('dots-vertical', t('moreOptions'), onMore, false, readOnly)}
      </View>
      {!readOnly && openGroup === 'tools' && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.optionsBar} contentContainerStyle={styles.optionsContent}>
        <Text variant="labelSmall" style={[styles.optionsLabel, { color: theme.colors.onSurfaceVariant }]}>{t('canvasTools')}</Text>
        {(['pan', 'pen', 'marker', 'eraser', 'text', 'shape'] as Tool[]).map((value) =>
          toolButton(value === 'pan' ? 'hand-back-right-outline' : value === 'pen' ? 'fountain-pen-tip' : value === 'marker' ? 'marker'
            : value === 'eraser' ? 'eraser' : value === 'text' ? 'format-text' : 'shape-outline',
          value === 'shape' ? t('canvasShape') : value, () => setTool(value), tool === value))}
        {tool === 'shape' && <>
          <Text variant="labelSmall" style={[styles.optionsLabel, { color: theme.colors.onSurfaceVariant }]}>{t('canvasShapeKind')}</Text>
          {CANVAS_SHAPE_KINDS.map((kind) => <Button key={kind} compact mode={shapeKind === kind ? 'contained' : 'outlined'}
            onPress={() => setShapeKind(kind)}>{t(`canvasShape_${kind}`)}</Button>)}
        </>}
      </ScrollView>}
      {!readOnly && openGroup === 'colors' && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.optionsBar} contentContainerStyle={styles.optionsContent}>
        <Text variant="labelSmall" style={[styles.optionsLabel, { color: theme.colors.onSurfaceVariant }]}>{t('canvasColors')}</Text>
        {CANVAS_COLORS.map((c) => <IconButton key={c} icon={color === c ? 'check-circle' : 'circle'}
          iconColor={c} containerColor={color === c ? theme.colors.primaryContainer : undefined}
          accessibilityLabel={`Color ${c}`} selected={color === c} onPress={() => setColor(c)} />)}
      </ScrollView>}
      {!readOnly && openGroup === 'sizes' && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.optionsBar} contentContainerStyle={styles.optionsContent}>
        <Text variant="labelSmall" style={[styles.optionsLabel, { color: theme.colors.onSurfaceVariant }]}>{t('canvasSizes')}</Text>
        {CANVAS_WIDTHS.map((w) => <Button key={w} compact mode={width === w ? 'contained' : 'outlined'}
          onPress={() => setWidth(w)}>{w}</Button>)}
        <Button compact mode={drawWithTouch ? 'contained' : 'outlined'} onPress={() => setDrawWithTouch((v) => !v)}>
          {drawWithTouch ? t('drawWithTouchOn') : t('drawWithTouchOff')}
        </Button>
      </ScrollView>}
      {!readOnly && openGroup === 'background' && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.optionsBar} contentContainerStyle={styles.optionsContent}>
        <Text variant="labelSmall" style={[styles.optionsLabel, { color: theme.colors.onSurfaceVariant }]}>{t('canvasBackground')}</Text>
        {CANVAS_PATTERNS.map((value) => <Button key={value} compact mode={pattern === value ? 'contained' : 'outlined'}
          onPress={() => setPattern(value)}>{t(`canvasBg_${value}`)}</Button>)}
        {onBackgroundColor && <Button compact onPress={() => onBackgroundColor(backgroundValue && /^#[0-9A-Fa-f]{6}$/.test(backgroundValue) ? backgroundValue : null)}>{t('canvasPaperColor')}</Button>}
        {onBackgroundImage && <Button compact onPress={onBackgroundImage} icon="image-plus">{t('canvasPaperImage')}</Button>}
      </ScrollView>}
      {backgroundActive && backgroundPicker && <View style={[styles.backgroundPicker, { borderTopColor: theme.colors.outlineVariant }]}>
        {backgroundPicker}
      </View>}
    </View>
    {!selectedText && <View pointerEvents="none" style={[styles.zoomBadge, { backgroundColor: theme.colors.surfaceVariant }]}>
      <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>{Math.round(viewport.scale * 100)}%</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: { gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  overlayBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  fill: { flex: 1 },
  optionsBar: { paddingTop: 4 },
  optionsContent: { flexDirection: 'row', alignItems: 'center' },
  toolRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  canvasWrap: { flex: 1, overflow: 'hidden' },
  textEditor: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  floatingEditor: { position: 'absolute', left: 8, right: 8, bottom: 8, zIndex: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  backgroundPicker: { borderTopWidth: StyleSheet.hairlineWidth },
  optionsLabel: { paddingHorizontal: 8 },
  canvasTitle: { alignSelf: 'flex-start', width: '100%', maxWidth: 420, paddingVertical: 4, outlineWidth: 0 },
  zoomBadge: { position: 'absolute', right: 12, bottom: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
});
