/**
 * Sơ đồ Gia phả — port của ui/tree/FamilyTreeScreen.kt:
 * canvas pan/zoom + danh sách theo đời + sheet chi tiết + dialog thêm thành viên,
 * kèm Danh bạ Gia tộc nằm luôn cạnh cây (iPad / máy tính) hoặc dưới cây (điện thoại).
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Focus,
  List,
  MapPin,
  MessageCircle,
  Minus,
  Network,
  Pencil,
  Phone,
  Plus,
  Search,
  Star,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button, Dialog, Fab, FilterChip, IconButton, MemberAvatar, Segmented, Sheet, SwitchRow, TextField } from '../prims';
import { normalizeVietnamese, resolveRelation } from '../../domain/kinship';
import { formatSolarVietnamese, nextMemorialOccurrence } from '../../domain/lunarCalendar';
import { buildTreeLayout, TREE_NODE_SIZE } from '../../domain/treeLayout';
import type { FamilyTreeGraphLayout } from '../../domain/treeLayout';
import type { Member, RelationType, Relationship } from '../../domain/types';
import type { AddMemberInput } from '../../app/contracts';
import { useApp, useAppState, useDb } from '../../app/context';
import { facebookProfileUrl } from '../../lib/utils';
import { dialPhone, openFacebook, openGoogleMaps, openZalo } from '../../platform/intents';
import { DirectoryView, matchesDirectoryQuery } from './DirectoryView';
import s from './tree.module.css';

type TreeDisplayMode = 'DIAGRAM' | 'GENERATION_LIST';

/** Theo dõi một media query (SSR/jsdom không có matchMedia → false). */
function useMediaQuery(query: string): boolean {
  const compute = (): boolean => typeof matchMedia === 'function' && matchMedia(query).matches;
  const [matches, setMatches] = useState(compute);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mql = matchMedia(query);
    const onChange = (): void => setMatches(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => {
      mql.removeEventListener?.('change', onChange);
    };
  }, [query]);
  return matches;
}

const RELATION_OPTIONS: readonly [RelationType, string][] = [
  ['FATHER', 'Con của Cha'],
  ['MOTHER', 'Con của Mẹ'],
  ['SPOUSE', 'Vợ / Chồng'],
  ['CHILD', 'Cha / Mẹ'],
];

interface AddMemberPreset {
  anchorMember: Member | null;
  relationType: RelationType;
}

function computeAutoGeneration(anchor: Member | null, relationType: RelationType): number {
  if (anchor === null) return 5;
  if (relationType === 'FATHER' || relationType === 'MOTHER') return Math.min(12, anchor.generation + 1);
  if (relationType === 'SPOUSE') return Math.max(1, Math.min(12, anchor.generation));
  return Math.max(1, anchor.generation - 1);
}

function relationSummaryLabel(relationType: RelationType): string {
  return RELATION_OPTIONS.find(([t]) => t === relationType)?.[1] ?? 'Con của Cha';
}

function buildPreviewText(fullName: string, anchor: Member | null, relationType: RelationType, generation: number): string {
  const name = fullName.trim() !== '' ? fullName.trim() : 'Người mới';
  if (anchor === null) return `${name} • Đời ${generation} (chưa gắn nhánh)`;
  const role =
    relationType === 'SPOUSE'
      ? `Vợ / Chồng của ${anchor.fullName}`
      : relationType === 'CHILD'
        ? `Cha / Mẹ của ${anchor.fullName}`
        : `Con của ${anchor.fullName}`;
  return `${name} là ${role} • Tự xếp Đời ${generation}`;
}

/** Màn hình Sơ đồ Gia phả (FamilyTreeScreen). */
export function TreeScreen(): ReactNode {
  const controller = useApp();
  const state = useAppState();
  const db = useDb();
  const [displayMode, setDisplayMode] = useState<TreeDisplayMode>('DIAGRAM');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  // Thành viên đang được sửa hồ sơ (dialog nạp sẵn dữ liệu cũ — giữ id, giữ quan hệ hiện có)
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [addPreset, setAddPreset] = useState<AddMemberPreset | null>(null);
  // Danh bạ nằm luôn trong màn này:
  //  - iPad / máy tính (≥900px): khung danh bạ bên phải cây.
  //  - iPad dọc (600–899px, đủ cao): cây ở trên, danh bạ mở sẵn ở dưới.
  //  - Điện thoại: thanh "Gọi nhanh" dưới cây; bấm tiêu đề hoặc gõ tìm kiếm → mở danh sách đầy đủ (cây tạm ẩn).
  const wideLayout = useMediaQuery('(min-width: 900px)');
  const splitLayout = useMediaQuery('(min-width: 600px) and (max-width: 899px) and (min-height: 640px)');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; nonce: number } | null>(null);
  // Danh bạ đang mở chỉ vì có từ khóa tìm kiếm mà người dùng bấm thu gọn → tạm thu (cây vẫn tô sáng kết quả)
  const [searchDockDismissed, setSearchDockDismissed] = useState(false);
  const searching = searchQuery.trim() !== '';
  const directoryExpanded = wideLayout || splitLayout || directoryOpen || (searching && !searchDockDismissed);
  const treeHidden = !wideLayout && !splitLayout && directoryExpanded;

  // Đổi từ khóa → danh bạ mở lại theo kết quả tìm kiếm
  useEffect(() => {
    setSearchDockDismissed(false);
  }, [searchQuery]);

  /** Điện thoại: mở / thu danh bạ. Đang mở chỉ vì từ khóa tìm → thu về cây (giữ từ khóa). */
  const toggleDirectory = (): void => {
    if (searching && !searchDockDismissed) setSearchDockDismissed(true);
    else setDirectoryOpen((v) => !v);
  };

  // Một ô tìm kiếm dùng chung: cây tô sáng người khớp, danh bạ lọc đúng những người đó
  const normalizedQuery = normalizeVietnamese(searchQuery);
  const matchedIds = useMemo(
    () =>
      normalizedQuery === ''
        ? new Set<string>()
        : new Set(db.members.filter((m) => matchesDirectoryQuery(m, normalizedQuery)).map((m) => m.id)),
    [normalizedQuery, db.members],
  );
  // Người vừa chọn từ danh bạ được tô nổi trên cây (kể cả khi không thuộc kết quả tìm kiếm)
  const highlightedIds = useMemo(
    () => (focusRequest !== null && !matchedIds.has(focusRequest.id) ? new Set([...matchedIds, focusRequest.id]) : matchedIds),
    [matchedIds, focusRequest],
  );
  const layout = useMemo(() => buildTreeLayout(db.members, db.relationships), [db.members, db.relationships]);

  // Sau khi lưu sửa hồ sơ, sheet chi tiết phải hiện dữ liệu mới → luôn lấy bản mới nhất trong db theo id
  const selectedMemberLive = useMemo(
    () => (selectedMember === null ? null : (db.members.find((m) => m.id === selectedMember.id) ?? null)),
    [selectedMember, db.members],
  );

  /** Chọn người từ danh bạ → mở hồ sơ và đưa thẻ của người đó về giữa sơ đồ. */
  const openFromDirectory = (member: Member): void => {
    setSelectedMember(member);
    setFocusRequest({ id: member.id, nonce: Date.now() });
  };

  return (
    <div className={s.screen}>
      <div className={s.toolbar}>
        <TextField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Tìm người trong gia phả…"
          leadingIcon={<Search size={20} strokeWidth={2} aria-hidden />}
          trailingIcon={
            searchQuery !== '' ? (
              <IconButton icon={<X size={18} strokeWidth={2} aria-hidden />} label="Xóa tìm kiếm" onClick={() => setSearchQuery('')} style={{ width: 40, height: 40 }} />
            ) : undefined
          }
          testId="tree_search_input"
        />
        <Segmented<TreeDisplayMode>
          value={displayMode}
          onChange={setDisplayMode}
          options={[
            { value: 'DIAGRAM', label: 'Sơ đồ cây', icon: <Network size={18} strokeWidth={2} aria-hidden /> },
            { value: 'GENERATION_LIST', label: 'Theo từng đời', icon: <List size={18} strokeWidth={2} aria-hidden /> },
          ]}
          testId="tree_mode_toggle"
          ariaLabel="Chế độ hiển thị sơ đồ gia phả"
        />
      </div>
      <div className={s.divider} />

      <div className={s.content}>
        <div
          className={`${s.treePane}${treeHidden ? ` ${s.treePaneHidden}` : ''}`}
          data-testid="tree_pane"
        >
          {displayMode === 'DIAGRAM' ? (
            db.members.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  height: '100%',
                  minHeight: 280,
                  padding: 24,
                  textAlign: 'center',
                }}
              >
                {state.auth.isFirebaseConfigured && !state.auth.isSignedIn ? (
                  <>
                    <p className="t-body-large" style={{ maxWidth: 420 }}>
                      Chưa có dữ liệu gia phả trên thiết bị. Vui lòng đăng nhập tài khoản Họ Ngô để tải sơ đồ gia phả thật từ máy chủ.
                    </p>
                    <Button
                      testId="tree_empty_login_btn"
                      onClick={() => controller.setProfileSheetVisible(true)}
                    >
                      Đăng nhập ngay
                    </Button>
                  </>
                ) : (
                  <p className="t-body-large" style={{ maxWidth: 420 }}>
                    Chưa có thành viên nào trong sổ gia phả. Bấm nút + để thêm thành viên đầu tiên.
                  </p>
                )}
              </div>
            ) : (
              <TreeCanvas
                layout={layout}
                activeMemberId={state.activeMember?.id ?? null}
                highlightedIds={highlightedIds}
                focusRequest={focusRequest}
                hidden={treeHidden}
                onNodeClicked={setSelectedMember}
              />
            )
          ) : (
            <GenerationalMemberList
              members={db.members}
              relationships={db.relationships}
              activeMember={state.activeMember}
              highlightedIds={highlightedIds}
              onMemberClicked={setSelectedMember}
            />
          )}
          <div className={s.fabWrap}>
            <Fab
              testId="tree_add_member_fab"
              icon={<Plus size={22} strokeWidth={2} aria-hidden />}
              label={wideLayout ? 'Thêm thành viên' : undefined}
              ariaLabel="Thêm thành viên"
              onClick={() => setAddPreset({ anchorMember: null, relationType: 'FATHER' })}
            />
          </div>
        </div>
        <DirectoryView
          members={db.members}
          query={searchQuery}
          open={directoryExpanded}
          onToggleOpen={wideLayout || splitLayout ? undefined : toggleDirectory}
          onMemberClicked={openFromDirectory}
        />
      </div>

      {selectedMemberLive && (
        <MemberTreeDetailSheet
          member={selectedMemberLive}
          allMembers={db.members}
          relationships={db.relationships}
          activeMember={state.activeMember}
          onQuickAddRelative={(relationType) => {
            setSelectedMember(null);
            setAddPreset({ anchorMember: selectedMemberLive, relationType });
          }}
          onSetAsActiveMember={() => {
            controller.selectActiveMember(selectedMemberLive);
            setSelectedMember(null);
          }}
          onEdit={() => {
            setEditingMember(selectedMemberLive);
            setSelectedMember(null);
          }}
          onAskAi={() => {
            setSelectedMember(null);
            controller.askAiFromOtherTab(`Tìm ${selectedMemberLive.fullName}`);
          }}
          onDismiss={() => setSelectedMember(null)}
        />
      )}
      {addPreset && (
        <AddMemberDialog
          existingMembers={db.members}
          activeMember={state.activeMember}
          preset={addPreset}
          onDismiss={() => setAddPreset(null)}
          onConfirmAdd={(input, keepOpen) => {
            controller.addMemberDirectly(input);
            if (!keepOpen) setAddPreset(null);
          }}
        />
      )}
      {editingMember && (
        <AddMemberDialog
          existingMembers={db.members}
          activeMember={state.activeMember}
          initialMember={editingMember}
          onDismiss={() => setEditingMember(null)}
          onConfirmAdd={(input) => {
            controller.updateMemberDirectly(editingMember.id, input);
            setEditingMember(null);
          }}
        />
      )}
    </div>
  );
}

// ───────────────────────── Canvas pan/zoom ─────────────────────────


interface ViewState {
  x: number;
  y: number;
  scale: number;
}

const TREE_MIN_SCALE = 0.5;
const TREE_MAX_SCALE = 1.75;
const DEFAULT_VIEW: ViewState = { scale: 0.82, x: -40, y: 8 };
/** Mức thu nhỏ thấp nhất được phép khi tự căn cả gia phả vừa khung: nhỏ hơn nữa thì chữ trong thẻ khó đọc. */
const FIT_MIN_SCALE = 0.62;
/** Chiều cao dưới đáy khung cây dành cho bộ thu/phóng + nút thêm (không để thẻ bị che). */
const CHROME_RESERVE = 72;
const clampX = (x: number) => Math.min(800, Math.max(-2200, x));
const clampY = (y: number) => Math.min(600, Math.max(-2200, y));
const clampScale = (v: number) => Math.min(TREE_MAX_SCALE, Math.max(TREE_MIN_SCALE, v));

/** Thu/phóng quanh điểm tâm (con trỏ / giữa 2 ngón) cộng thêm phần pan. */
function zoomAround(view: ViewState, factor: number, cx: number, cy: number, panX = 0, panY = 0): ViewState {
  const scale = clampScale(view.scale * factor);
  const px = (cx - view.x) / view.scale;
  const py = (cy - view.y) / view.scale;
  return { scale, x: clampX(cx - px * scale + panX), y: clampY(cy - py * scale + panY) };
}

function TreeCanvas({
  layout,
  activeMemberId,
  highlightedIds,
  focusRequest,
  hidden,
  onNodeClicked,
}: {
  layout: FamilyTreeGraphLayout;
  activeMemberId: string | null;
  highlightedIds: ReadonlySet<string>;
  /** Danh bạ chọn một người → đưa thẻ của người đó về giữa khung nhìn. */
  focusRequest: { id: string; nonce: number } | null;
  /** Cây đang bị ẩn (điện thoại mở danh bạ) → chờ hiện lại mới canh giữa, vì lúc ẩn khung có kích thước 0. */
  hidden: boolean;
  onNodeClicked: (member: Member) => void;
}): ReactNode {
  const [view, setView] = useState<ViewState>(DEFAULT_VIEW);
  // Gợi ý kéo chỉ hiện tới lần kéo / cuộn đầu tiên
  const [hintVisible, setHintVisible] = useState(true);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ pointerId: number; lastX: number; lastY: number; moved: number; target: EventTarget | null } | null>(null);
  const pinch = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  // true khi người dùng đã tự kéo / thu phóng / chọn người từ danh bạ → không tự căn lại khi khung đổi kích thước
  const userMoved = useRef(false);
  const memberById = useMemo(() => new Map(layout.nodes.map((n) => [n.member.id, n.member])), [layout]);
  // Phạm vi các thẻ trên canvas — để đặt góc nhìn mặc định nằm giữa khung
  const nodeSpan = useMemo(
    () => ({
      minX: Math.min(...layout.nodes.map((n) => n.x)),
      maxX: Math.max(...layout.nodes.map((n) => n.x + TREE_NODE_SIZE.width)),
      minY: Math.min(...layout.nodes.map((n) => n.y)),
      maxY: Math.max(...layout.nodes.map((n) => n.y + TREE_NODE_SIZE.height)),
    }),
    [layout],
  );
  // Nhãn "Đời N" nằm ở đầu trái của đúng hàng đó (thẻ có đỉnh trùng đỉnh hàng) nên đi theo thẻ khi kéo
  const bandLabelX = useMemo(() => {
    const map = new Map<number, number>();
    for (const band of layout.generationBands) {
      const xs = layout.nodes.filter((n) => n.y === band.y).map((n) => n.x);
      if (xs.length > 0) map.set(band.generation, Math.min(...xs));
    }
    return map;
  }, [layout]);

  /** Góc nhìn mặc định theo kích thước khung thật: cụm thẻ nằm giữa khung theo chiều ngang. Cả gia phả
   *  thu vừa chiều cao (và còn trên mức chữ đọc được) thì thu để thấy hết các đời; không vừa thì giữ cỡ mặc định. */
  const fitDefaultView = (): ViewState => {
    const viewport = viewportRef.current;
    const { minX, maxX, minY, maxY } = nodeSpan;
    if (!viewport || viewport.clientWidth <= 0 || !Number.isFinite(minX)) return DEFAULT_VIEW;
    const fitScale = (viewport.clientHeight - CHROME_RESERVE) / (maxY - minY);
    const scale = fitScale >= FIT_MIN_SCALE ? Math.min(fitScale, DEFAULT_VIEW.scale) : DEFAULT_VIEW.scale;
    return {
      scale,
      x: clampX((viewport.clientWidth - (maxX - minX) * scale) / 2 - minX * scale),
      y: DEFAULT_VIEW.y,
    };
  };

  // Mở màn (hoặc gia phả đổi) → đặt góc nhìn mặc định
  useEffect(() => {
    userMoved.current = false;
    setView(fitDefaultView());
  }, [layout, nodeSpan]);

  // Khung cây đổi kích thước (xoay máy, co giãn cửa sổ, điện thoại thu gọn danh bạ) → căn lại góc nhìn,
  // trừ khi người dùng đã tự kéo / thu phóng (tôn trọng góc nhìn họ đang chọn)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    let lastWidth = el.clientWidth;
    let lastHeight = el.clientHeight;
    const refitIfResized = (): void => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      // Khung đang ẩn (điện thoại mở danh bạ) → không tính
      if (width === 0 || height === 0 || userMoved.current) return;
      setView(fitDefaultView());
    };
    // ResizeObserver chỉ báo khi trang đang được vẽ → nghe thêm resize của cửa sổ cho chắc
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refitIfResized);
    observer?.observe(el);
    window.addEventListener('resize', refitIfResized);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', refitIfResized);
    };
  }, [layout, nodeSpan]);

  // Chỉ chạy khi chọn người khác hoặc khi cây hiện lại sau lúc ẩn — KHÔNG chạy khi gia phả (layout) đổi,
  // để không kéo góc nhìn của người dùng về người đã chọn cũ khi họ đang xem chỗ khác
  // (effect luôn dùng `layout` của lần render hiện tại nên dữ liệu không cũ)
  useEffect(() => {
    if (focusRequest === null || hidden) return;
    const node = layout.nodes.find((n) => n.member.id === focusRequest.id);
    const viewport = viewportRef.current;
    if (!node || !viewport) return;
    userMoved.current = true;
    setView((v) => ({
      ...v,
      x: clampX(viewport.clientWidth / 2 - (node.x + TREE_NODE_SIZE.width / 2) * v.scale),
      y: clampY(viewport.clientHeight / 2 - (node.y + TREE_NODE_SIZE.height / 2) * v.scale),
    }));
  }, [focusRequest, hidden]);

  // Zoom bằng bánh xe chuột quanh con trỏ — cần listener không passive để chặn cuộn trang.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setHintVisible(false);
      userMoved.current = true;
      const rect = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      setView((v) => zoomAround(v, factor, e.clientX - rect.left, e.clientY - rect.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const gestureOf = (): { dist: number; midX: number; midY: number } | null => {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return null;
    return {
      dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // jsdom/môi trường không có pointer active — bỏ qua
    }
    if (pointers.current.size === 1) {
      pinch.current = null;
      drag.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, moved: 0, target: e.target };
    } else {
      drag.current = null;
      pinch.current = gestureOf();
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2) {
      const prev = pinch.current;
      const g = gestureOf();
      if (!prev || !g || prev.dist <= 0) return;
      const rect = viewportRef.current?.getBoundingClientRect();
      const left = rect?.left ?? 0;
      const top = rect?.top ?? 0;
      setView((v) => zoomAround(v, g.dist / prev.dist, g.midX - left, g.midY - top, g.midX - prev.midX, g.midY - prev.midY));
      pinch.current = g;
      setHintVisible(false);
      return;
    }
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.moved += Math.hypot(dx, dy);
    if (d.moved >= 6) {
      setHintVisible(false);
      userMoved.current = true;
    }
    // Pan theo pixel màn hình (giống detectTransformGestures của Compose)
    setView((v) => ({ ...v, x: clampX(v.x + dx), y: clampY(v.y + dy) }));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (pointers.current.size === 1) {
      // Còn 1 ngón sau khi pinch → tiếp tục pan nhưng không tính là click
      const [id, pos] = [...pointers.current.entries()][0];
      drag.current = { pointerId: id, lastX: pos.x, lastY: pos.y, moved: 99, target: null };
      return;
    }
    // Di chuyển < 6px tính là chạm vào thẻ thành viên
    if (d.moved < 6 && d.target instanceof Element) {
      const id = d.target.closest('[data-node-id]')?.getAttribute('data-node-id');
      const member = typeof id === 'string' ? memberById.get(id) : undefined;
      if (member) onNodeClicked(member);
    }
  };

  return (
    <div
      ref={viewportRef}
      className={s.viewport}
      data-testid="family_tree_canvas_viewport"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className={s.canvas}
        style={{
          width: layout.canvasWidth,
          height: layout.canvasHeight,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
        }}
      >
        <svg width={layout.canvasWidth} height={layout.canvasHeight} aria-hidden="true">
          <defs>
            <pattern id="tree-dot-grid" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="translate(28 28)">
              <circle className={s.dotCircle} cx="0" cy="0" r="1.3" />
            </pattern>
          </defs>
          <rect width={layout.canvasWidth} height={layout.canvasHeight} fill="url(#tree-dot-grid)" />
          {layout.generationBands.map((band) => {
            const y = Math.max(band.y - 20, 8);
            return <line key={`band_${band.generation}`} className={s.bandLine} x1="16" x2={layout.canvasWidth - 16} y1={y} y2={y} />;
          })}
          {layout.parentChildLinks.map((link) => (
            <g key={`edge_${link.childId}`}>
              <path
                className={s.edge}
                d={`M ${link.parentAnchorX} ${link.parentAnchorY} V ${(link.parentAnchorY + link.childTopY) / 2} H ${link.childTopX} V ${link.childTopY}`}
              />
              <circle className={s.edgeDot} cx={link.childTopX} cy={link.childTopY} r="3.5" />
            </g>
          ))}
          {layout.spouseLinks.map((link) => (
            <g key={`spouse_${link.leftMemberId}_${link.rightMemberId}`}>
              <line className={s.spouseLine} x1={link.startX} x2={link.endX} y1={link.y} y2={link.y} />
              <circle className={s.spouseDot} cx={(link.startX + link.endX) / 2} cy={link.y} r="4.5" />
            </g>
          ))}
        </svg>
        {layout.generationBands.map((band) => {
          const labelX = bandLabelX.get(band.generation);
          // Trên đường phân cách đời, sát thẻ đầu tiên của hàng — không bị cắt ở mép khung nữa
          return labelX === undefined ? null : (
            <div key={`label_${band.generation}`} className={s.genLabel} style={{ left: labelX - 4, top: band.y - 34 }}>
              <span className={`t-label-medium ${s.genLabelText}`}>{`Đời ${band.generation}`}</span>
            </div>
          );
        })}
        {layout.nodes.map((node) => (
          <TreeMemberNodeCard
            key={node.member.id}
            member={node.member}
            x={node.x}
            y={node.y}
            isSelf={node.member.id === activeMemberId}
            isHighlighted={highlightedIds.has(node.member.id)}
            onClick={() => onNodeClicked(node.member)}
          />
        ))}
      </div>

      {hintVisible && (
        <div className={s.hint}>
          <span className="t-label-small">Kéo để di chuyển • Chạm vào từng thẻ</span>
        </div>
      )}
      <div className={s.zoomBar}>
        <IconButton
          testId="tree_zoom_out_btn"
          label="Thu nhỏ sơ đồ cây"
          icon={<ZoomOut size={22} strokeWidth={2} aria-hidden />}
          onClick={() => {
            userMoved.current = true;
            setView((v) => ({ ...v, scale: Math.max(v.scale - 0.18, TREE_MIN_SCALE) }));
          }}
        />
        <IconButton
          testId="tree_reset_view_btn"
          label="Đặt lại góc nhìn sơ đồ"
          icon={<Focus size={22} strokeWidth={2} aria-hidden />}
          onClick={() => {
            userMoved.current = false;
            setView(fitDefaultView());
          }}
        />
        <IconButton
          testId="tree_zoom_in_btn"
          label="Phóng to sơ đồ cây"
          icon={<ZoomIn size={22} strokeWidth={2} aria-hidden />}
          onClick={() => {
            userMoved.current = true;
            setView((v) => ({ ...v, scale: Math.min(v.scale + 0.18, TREE_MAX_SCALE) }));
          }}
        />
      </div>
    </div>
  );
}

function TreeMemberNodeCard({
  member,
  x,
  y,
  isSelf,
  isHighlighted,
  onClick,
}: {
  member: Member;
  /** Tọa độ trong canvas (dp = px CSS) — khớp đường nối SVG cùng hệ tọa độ. */
  x: number;
  y: number;
  isSelf: boolean;
  isHighlighted: boolean;
  onClick: () => void;
}): ReactNode {
  const memorial = member.memorialInfo;
  const bottomTag =
    member.isDeceased && memorial
      ? `Giỗ ${memorial.lunarDay}/${memorial.lunarMonth} ÂL`
      : isSelf
        ? 'Đang xem (Bạn)'
        : member.occupation.trim() !== ''
          ? member.occupation
          : member.location;
  const cls = `${s.node}${member.isDeceased ? ` ${s.nodeDeceased}` : ''}${isSelf ? ` ${s.nodeSelf}` : ''}${
    isHighlighted ? ` ${s.nodeHighlighted}` : ''
  }`;
  return (
    <button
      type="button"
      data-testid={`tree_node_${member.id}`}
      data-node-id={member.id}
      className={cls}
      style={{ left: x, top: y, width: TREE_NODE_SIZE.width, height: TREE_NODE_SIZE.height }}
      onClick={onClick}
    >
      <span className={s.nodeTop}>
        <MemberAvatar member={member} size={30} />
        <span className={s.nodeNames}>
          <span className={`t-title-small ${s.nodeName}`}>{member.fullName}</span>
          <span className={`t-label-small ${s.nodeSubtitle}`}>
            {member.aliases.length > 0 ? member.aliases[0] : `Đời ${member.generation}`}
          </span>
        </span>
      </span>
      <span className={s.nodeBottom}>
        <span className={`t-label-small ${s.nodeTag}`}>{bottomTag}</span>
        {member.isMentorAvailable && <Star size={16} strokeWidth={2} className={s.nodeStar} aria-hidden />}
      </span>
    </button>
  );
}

// ───────────────────────── Danh sách theo từng đời ─────────────────────────

function GenerationalMemberList({
  members,
  relationships,
  activeMember,
  highlightedIds,
  onMemberClicked,
}: {
  members: Member[];
  relationships: Relationship[];
  activeMember: Member | null;
  highlightedIds: ReadonlySet<string>;
  onMemberClicked: (member: Member) => void;
}): ReactNode {
  const grouped = useMemo(() => {
    const map = new Map<number, Member[]>();
    members.forEach((m) => {
      const list = map.get(m.generation);
      if (list) list.push(m);
      else map.set(m.generation, [m]);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [members]);

  return (
    <div className={s.genList} data-testid="tree_generation_list">
      {grouped.map(([gen, genMembers]) => (
        <Fragment key={gen}>
          <div className={s.genHeader}>
            <span className={`t-title-small ${s.genHeaderText}`}>{`Đời thứ ${gen} (${genMembers.length} thành viên)`}</span>
          </div>
          {genMembers.map((member) => {
            const resolved = resolveRelation(activeMember, member, members, relationships);
            const meta =
              member.isDeceased && member.memorialInfo
                ? `Giỗ ${member.memorialInfo.lunarDay}/${member.memorialInfo.lunarMonth} Âm lịch • ${member.location}`
                : [member.occupation, member.location]
                    .filter((v) => v.trim() !== '')
                    .join(' • ');
            return (
              <button
                key={member.id}
                type="button"
                data-testid={`gen_list_item_${member.id}`}
                className={`${s.genItem}${member.isDeceased ? ` ${s.genItemDeceased}` : ''}${
                  member.id === activeMember?.id ? ` ${s.genItemSelf}` : ''
                }${highlightedIds.has(member.id) ? ` ${s.genItemHighlighted}` : ''}`}
                onClick={() => onMemberClicked(member)}
              >
                <MemberAvatar member={member} size={46} />
                <span className={s.genItemTexts}>
                  <span className={`t-title-medium ${s.genItemName}`}>{member.fullName}</span>
                  <span className={`t-body-medium ${s.genItemAddressing}`}>{resolved.suggestedAddressing}</span>
                  {meta !== '' && <span className={`t-body-small ${s.genItemMeta}`}>{meta}</span>}
                </span>
              </button>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}

// ───────────────────────── Sheet chi tiết thành viên ─────────────────────────

function MemberTreeDetailSheet({
  member,
  allMembers,
  relationships,
  activeMember,
  onQuickAddRelative,
  onSetAsActiveMember,
  onEdit,
  onAskAi,
  onDismiss,
}: {
  member: Member;
  allMembers: Member[];
  relationships: Relationship[];
  activeMember: Member | null;
  onQuickAddRelative: (relationType: RelationType) => void;
  onSetAsActiveMember: () => void;
  onEdit: () => void;
  onAskAi: () => void;
  onDismiss: () => void;
}): ReactNode {
  const resolved = useMemo(
    () => resolveRelation(activeMember, member, allMembers, relationships),
    [activeMember, member, allMembers, relationships],
  );
  const memorial = member.memorialInfo;
  const occurrence = useMemo(
    () =>
      member.isDeceased && memorial
        ? nextMemorialOccurrence(memorial.lunarDay, memorial.lunarMonth, memorial.isLeapMonth)
        : null,
    [member, memorial],
  );
  // Tách biến để giữ narrow non-null bên trong closure của onClick
  const grave =
    member.isDeceased && memorial && memorial.graveLat !== null && memorial.graveLng !== null
      ? { lat: memorial.graveLat, lng: memorial.graveLng }
      : null;

  return (
    <Sheet open onClose={onDismiss}>
      <div className={s.sheetBody}>
        <div className={s.sheetHeader}>
          <MemberAvatar member={member} size={56} />
          <div className={s.sheetHeaderTexts}>
            <h2 className="t-headline-small">{member.fullName}</h2>
            <p className={`t-body-medium ${s.sheetGen}`}>
              {`Đời thứ ${member.generation}${member.aliases.length > 0 ? ` • ${member.aliases.join(', ')}` : ''}`}
            </p>
          </div>
        </div>

        <div className={s.relBox}>
          <p className={`t-title-small ${s.relBoxAddressing}`}>{resolved.suggestedAddressing}</p>
          <p className={`t-body-small ${s.relBoxSummary}`}>{resolved.relationSummary}</p>
        </div>

        <div className={s.quickAddCard}>
          <p className={`t-label-large ${s.quickAddTitle}`}>{`Thêm nhanh người thân của ${member.fullName}:`}</p>
          <div className={s.quickAddButtons}>
            <Button
              variant="outlined"
              testId="tree_sheet_quick_add_child"
              onClick={() => onQuickAddRelative('FATHER')}
            >
              + Con
            </Button>
            <Button
              variant="outlined"
              testId="tree_sheet_quick_add_spouse"
              onClick={() => onQuickAddRelative('SPOUSE')}
            >
              + Vợ/Chồng
            </Button>
            <Button
              variant="outlined"
              testId="tree_sheet_quick_add_parent"
              onClick={() => onQuickAddRelative('CHILD')}
            >
              + Cha/Mẹ
            </Button>
          </div>
        </div>

        {member.isDeceased && memorial && occurrence ? (
          <div className={s.memorialBox}>
            <p className={`t-title-small ${s.memorialLunar}`}>{`Ngày giỗ Âm lịch: ${memorial.lunarDay}/${memorial.lunarMonth} ÂL`}</p>
            <p className="t-body-medium">
              {`Quy đổi Dương lịch gần nhất: ${formatSolarVietnamese(occurrence.solarDate)} (còn ${occurrence.daysRemaining} ngày)`}
            </p>
            {memorial.biography.trim() !== '' && <p className={`t-body-small ${s.memorialBio}`}>{memorial.biography}</p>}
          </div>
        ) : (
          <div className={s.infoLines}>
            {member.occupation.trim() !== '' && <p className="t-body-large">{`Nghề nghiệp: ${member.occupation}`}</p>}
            {member.location.trim() !== '' && <p className="t-body-large">{`Nơi ở: ${member.location}`}</p>}
            {member.phone.trim() !== '' && <p className="t-body-large">{`Điện thoại: ${member.phone}`}</p>}
          </div>
        )}

        <Button variant="outlined" block icon={<Pencil size={18} strokeWidth={2} aria-hidden />} onClick={onEdit} testId="tree_edit_member_btn">
          Sửa hồ sơ
        </Button>
        {!member.isDeceased && member.phone.trim() !== '' && (
          <div className={s.actionRow}>
            <Button icon={<Phone size={18} strokeWidth={2} aria-hidden />} onClick={() => dialPhone(member.phone)}>
              Gọi điện
            </Button>
            <Button
              variant="outlined"
              icon={<MessageCircle size={18} strokeWidth={2} aria-hidden />}
              onClick={() => openZalo(member.zaloLink, member.phone)}
            >
              Nhắn Zalo
            </Button>
          </div>
        )}
        {/* Facebook hiện cả với người đã khuất (tìm trang tưởng niệm); thiếu link → nút nói rõ là tìm kiếm theo tên */}
        <Button
          variant="outlined"
          block
          onClick={() => openFacebook(member.facebookLink ?? '', member.fullName)}
        >
          {facebookProfileUrl(member.facebookLink) !== null ? 'Facebook' : 'Tìm trên Facebook'}
        </Button>
        {grave && (
          <Button
            block
            icon={<MapPin size={18} strokeWidth={2} aria-hidden />}
            onClick={() => openGoogleMaps(grave.lat, grave.lng, `Phần mộ ${member.fullName}`)}
          >
            Chỉ đường Google Maps
          </Button>
        )}
        {!member.isDeceased && member.id !== activeMember?.id && (
          <Button variant="outlined" block icon={<UserCheck size={18} strokeWidth={2} aria-hidden />} onClick={onSetAsActiveMember}>
            Đặt làm tôi (đổi cách xưng hô)
          </Button>
        )}
        <Button variant="outlined" block icon={<Bot size={18} strokeWidth={2} aria-hidden />} onClick={onAskAi}>
          Hỏi Trợ lý AI về người này
        </Button>
      </div>
    </Sheet>
  );
}

// ───────────────────────── Dialog thêm thành viên ─────────────────────────

function AddMemberDialog({
  existingMembers,
  activeMember = null,
  initialMember = null,
  preset = null,
  onDismiss,
  onConfirmAdd,
}: {
  existingMembers: Member[];
  activeMember?: Member | null;
  /** Có mặt = chế độ SỬA: form nạp sẵn dữ liệu cũ, ẩn phần gắn nhánh quan hệ (giữ nguyên quan hệ hiện có). */
  initialMember?: Member | null;
  /** Mở nhanh từ 1 thành viên trên cây: tự điền người nối nhánh & tính Đời thứ. */
  preset?: AddMemberPreset | null;
  onDismiss: () => void;
  onConfirmAdd: (input: AddMemberInput, keepOpen?: boolean) => void;
}): ReactNode {
  const editing = initialMember !== null;
  const defaultAnchor = useMemo(
    () =>
      editing
        ? null
        : (preset?.anchorMember ?? activeMember ?? existingMembers.find((m) => !m.isDeceased) ?? existingMembers[0] ?? null),
    [editing, preset, activeMember, existingMembers],
  );
  const initialRelation: RelationType = preset?.relationType ?? 'FATHER';

  const [fullName, setFullName] = useState(initialMember?.fullName ?? '');
  const [aliasesText, setAliasesText] = useState(initialMember?.aliases.join(', ') ?? '');
  const [relatedMemberId, setRelatedMemberId] = useState<string | null>(defaultAnchor?.id ?? null);
  const [relationType, setRelationType] = useState<RelationType>(initialRelation);
  const [generationText, setGenerationText] = useState(
    String(initialMember?.generation ?? computeAutoGeneration(defaultAnchor, initialRelation)),
  );
  const [generationManual, setGenerationManual] = useState(editing);
  const [phone, setPhone] = useState(initialMember?.phone ?? '');
  const [location, setLocation] = useState(initialMember !== null ? initialMember.location : 'Nghệ An');
  const [occupation, setOccupation] = useState(initialMember?.occupation ?? '');
  const [isDeceased, setIsDeceased] = useState(initialMember?.isDeceased ?? false);
  const [lunarDayText, setLunarDayText] = useState(String(initialMember?.memorialInfo?.lunarDay ?? 15));
  const [lunarMonthText, setLunarMonthText] = useState(String(initialMember?.memorialInfo?.lunarMonth ?? 7));

  // Mở từ thẻ người thân → thu gọn bộ chọn người nối nhánh để chỉ cần gõ tên là lưu ngay
  const [showAnchorPicker, setShowAnchorPicker] = useState(preset?.anchorMember === null || preset === null);
  const [anchorSearch, setAnchorSearch] = useState('');
  // Chế độ sửa mở sẵn toàn bộ trường; chế độ thêm mới thu gọn phần phụ để đỡ rối mắt
  const [showMoreFields, setShowMoreFields] = useState(editing);
  const [lastSavedName, setLastSavedName] = useState<string | null>(null);

  // Giống IntOrNull của Kotlin: chuỗi rỗng / không phải số → null
  const toIntOrNull = (text: string): number | null => {
    const parsed = Number.parseInt(text, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };

  const selectedAnchor = useMemo(
    () => existingMembers.find((m) => m.id === relatedMemberId) ?? null,
    [existingMembers, relatedMemberId],
  );
  const currentGeneration = toIntOrNull(generationText) ?? computeAutoGeneration(selectedAnchor, relationType);

  const filteredCandidates = useMemo(() => {
    const q = normalizeVietnamese(anchorSearch);
    const ordered = [...existingMembers].sort((a, b) => {
      if (a.id === preset?.anchorMember?.id) return -1;
      if (b.id === preset?.anchorMember?.id) return 1;
      if (a.id === activeMember?.id) return -1;
      if (b.id === activeMember?.id) return 1;
      return a.generation - b.generation;
    });
    if (q === '') return ordered;
    return ordered.filter((m) =>
      normalizeVietnamese([m.fullName, `doi ${m.generation}`, ...m.aliases].join(' ')).includes(q),
    );
  }, [existingMembers, activeMember, preset, anchorSearch]);

  const applyAnchorOrRelation = (nextAnchor: Member | null, nextRelation: RelationType): void => {
    setRelatedMemberId(nextAnchor?.id ?? null);
    setRelationType(nextRelation);
    if (!generationManual) {
      setGenerationText(String(computeAutoGeneration(nextAnchor, nextRelation)));
    }
  };

  const buildPayload = (): AddMemberInput => ({
    fullName,
    aliasesText,
    generation: currentGeneration,
    phone,
    location,
    occupation,
    isDeceased,
    lunarDay: isDeceased ? toIntOrNull(lunarDayText) : null,
    lunarMonth: isDeceased ? toIntOrNull(lunarMonthText) : null,
    relatedMemberId: editing ? null : relatedMemberId,
    relationType: !editing && relatedMemberId !== null ? relationType : null,
  });

  const handleSaveAndNext = (): void => {
    const cleanName = fullName.trim();
    if (cleanName.length < 2) return;
    onConfirmAdd(buildPayload(), true);
    setLastSavedName(cleanName);
    setFullName('');
    setPhone('');
    setAliasesText('');
    setIsDeceased(false);
  };

  return (
    <Dialog
      open
      onClose={onDismiss}
      title={editing ? `Sửa hồ sơ: ${initialMember.fullName}` : 'Thêm thành viên vào Sơ đồ cây'}
      confirmText={editing ? 'Lưu thay đổi' : 'Lưu vào gia phả'}
      dismissText="Hủy"
      confirmDisabled={fullName.trim().length < 2}
      testId="tree_add_member_dialog"
      onConfirm={() => onConfirmAdd(buildPayload(), false)}
    >
      {lastSavedName !== null && (
        <div className={`t-body-medium ${s.savedBanner}`} data-testid="tree_add_saved_banner">
          {`Đã lưu ${lastSavedName}! Nhập người tiếp theo bên dưới.`}
        </div>
      )}

      {!editing && (
        <div className={`t-body-medium ${s.previewBanner}`} data-testid="tree_add_preview_banner">
          {buildPreviewText(fullName, selectedAnchor, relationType, currentGeneration)}
        </div>
      )}

      <TextField
        value={fullName}
        onChange={setFullName}
        label="Họ và tên *"
        placeholder="Ví dụ: Ngô Minh Khang"
        testId="tree_add_name_input"
      />

      <TextField
        value={phone}
        onChange={setPhone}
        label="Số điện thoại (không bắt buộc)"
        placeholder="Để gọi điện / nhắn Zalo nhanh"
        type="tel"
        inputMode="tel"
      />

      {!editing && (
        <div className={s.anchorCard}>
          <div className={s.anchorCardHeader}>
            <p className={`t-label-large ${s.relationLabel}`}>Gắn nhánh quan hệ trên sơ đồ:</p>
            {!showAnchorPicker && (
              <Button
                variant="text"
                testId="tree_add_change_anchor_btn"
                onClick={() => setShowAnchorPicker(true)}
              >
                Đổi người / quan hệ
              </Button>
            )}
          </div>

          {!showAnchorPicker && selectedAnchor !== null ? (
            <p className="t-body-large">
              {`${relationSummaryLabel(relationType)}: ${selectedAnchor.fullName} (Đời ${selectedAnchor.generation})`}
            </p>
          ) : (
            <>
              <div className={s.relationGrid}>
                {RELATION_OPTIONS.map(([type, label]) => (
                  <FilterChip
                    key={type}
                    selected={relationType === type && relatedMemberId !== null}
                    onClick={() => applyAnchorOrRelation(selectedAnchor ?? defaultAnchor, type)}
                  >
                    {label}
                  </FilterChip>
                ))}
              </div>
              {existingMembers.length > 6 && (
                <TextField
                  value={anchorSearch}
                  onChange={setAnchorSearch}
                  placeholder="Tìm nhanh người để nối nhánh…"
                  leadingIcon={<Search size={18} strokeWidth={2} aria-hidden />}
                  testId="tree_add_anchor_search"
                />
              )}
              <div className={s.chipRow}>
                <FilterChip
                  selected={relatedMemberId === null}
                  onClick={() => setRelatedMemberId(null)}
                >
                  Chưa gắn nhánh
                </FilterChip>
                {filteredCandidates.map((candidate) => (
                  <FilterChip
                    key={candidate.id}
                    selected={relatedMemberId === candidate.id}
                    onClick={() => applyAnchorOrRelation(candidate, relationType)}
                  >
                    {`${candidate.fullName} (Đ${candidate.generation})`}
                  </FilterChip>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {!editing && (
        <Button
          variant="outlined"
          block
          testId="tree_add_more_toggle"
          icon={showMoreFields ? <ChevronUp size={18} strokeWidth={2} aria-hidden /> : <ChevronDown size={18} strokeWidth={2} aria-hidden />}
          onClick={() => setShowMoreFields((v) => !v)}
        >
          {showMoreFields
            ? 'Thu gọn thông tin bổ sung'
            : `Thêm chi tiết (Đời ${currentGeneration}, biệt danh, quê quán, ngày giỗ…)`}
        </Button>
      )}

      {showMoreFields && (
        <div className={s.moreSection}>
          <div className={s.stepperRow}>
            <TextField
              value={generationText}
              onChange={(v) => {
                setGenerationManual(true);
                setGenerationText(v.replace(/\D/g, ''));
              }}
              label="Đời thứ"
              inputMode="numeric"
              style={{ flex: 1 }}
            />
            <div className={s.stepperControls}>
              <IconButton
                icon={<Minus size={18} strokeWidth={2} aria-hidden />}
                label="Giảm đời thứ"
                onClick={() => {
                  setGenerationManual(true);
                  setGenerationText(String(Math.max(1, currentGeneration - 1)));
                }}
              />
              <IconButton
                icon={<Plus size={18} strokeWidth={2} aria-hidden />}
                label="Tăng đời thứ"
                onClick={() => {
                  setGenerationManual(true);
                  setGenerationText(String(Math.min(12, currentGeneration + 1)));
                }}
              />
            </div>
          </div>
          <TextField value={aliasesText} onChange={setAliasesText} label="Tên thường gọi / Biệt danh (cách nhau dấu phẩy)" />
          <TextField value={occupation} onChange={setOccupation} label="Nghề nghiệp" />
          <TextField value={location} onChange={setLocation} label="Nơi sinh sống / Quê quán" />
          <SwitchRow
            checked={isDeceased}
            onChange={setIsDeceased}
            title="Người đã khuất (nhập ngày giỗ Âm lịch)"
            testId="tree_add_deceased_switch"
          />
          {isDeceased && (
            <div className={s.dialogRow}>
              <TextField
                value={lunarDayText}
                onChange={(v) => setLunarDayText(v.replace(/\D/g, ''))}
                label="Ngày ÂL"
                inputMode="numeric"
                style={{ flex: 1 }}
              />
              <TextField
                value={lunarMonthText}
                onChange={(v) => setLunarMonthText(v.replace(/\D/g, ''))}
                label="Tháng ÂL"
                inputMode="numeric"
                style={{ flex: 1 }}
              />
            </div>
          )}
        </div>
      )}

      {!editing && (
        <Button
          variant="outlined"
          block
          disabled={fullName.trim().length < 2}
          testId="tree_add_save_and_next_btn"
          icon={<Plus size={18} strokeWidth={2} aria-hidden />}
          onClick={handleSaveAndNext}
        >
          Lưu & thêm người tiếp theo
        </Button>
      )}
    </Dialog>
  );
}
