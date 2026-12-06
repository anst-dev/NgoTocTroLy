/**
 * Sơ đồ Gia phả — port của ui/tree/FamilyTreeScreen.kt:
 * canvas pan/zoom + danh sách theo đời + sheet chi tiết + dialog thêm thành viên.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  Bot,
  Focus,
  List,
  MapPin,
  MessageCircle,
  Network,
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
import { findMatchingMembers, resolveRelation } from '../../domain/kinship';
import { formatSolarVietnamese, nextMemorialOccurrence } from '../../domain/lunarCalendar';
import { buildTreeLayout } from '../../domain/treeLayout';
import type { FamilyTreeGraphLayout } from '../../domain/treeLayout';
import type { Member, RelationType, Relationship } from '../../domain/types';
import type { AddMemberInput } from '../../app/contracts';
import { useApp, useAppState, useDb } from '../../app/context';
import { dialPhone, openGoogleMaps, openZalo } from '../../platform/intents';
import s from './tree.module.css';

type TreeDisplayMode = 'DIAGRAM' | 'GENERATION_LIST';

const RELATION_OPTIONS: readonly [RelationType, string][] = [
  ['FATHER', 'Con của Cha'],
  ['MOTHER', 'Con của Mẹ'],
  ['SPOUSE', 'Vợ / Chồng'],
];

/** Màn hình Sơ đồ Gia phả (FamilyTreeScreen). */
export function TreeScreen(): ReactNode {
  const controller = useApp();
  const state = useAppState();
  const db = useDb();
  const [displayMode, setDisplayMode] = useState<TreeDisplayMode>('DIAGRAM');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);

  const matchedIds = useMemo(
    () =>
      searchQuery.trim() === ''
        ? new Set<string>()
        : new Set(findMatchingMembers(searchQuery, db.members).map((m) => m.id)),
    [searchQuery, db.members],
  );
  const layout = useMemo(() => buildTreeLayout(db.members, db.relationships), [db.members, db.relationships]);
  const matchingMembers = useMemo(() => db.members.filter((m) => matchedIds.has(m.id)), [db.members, matchedIds]);

  return (
    <div className={s.screen}>
      <div className={s.toolbar}>
        <TextField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Tìm tên hoặc biệt danh trong cây…"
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
        {searchQuery.trim() !== '' &&
          (matchingMembers.length === 0 ? (
            <p className={`t-body-small ${s.searchEmpty}`}>{`Không tìm thấy thành viên khớp "${searchQuery}".`}</p>
          ) : (
            <div className={s.searchChips}>
              {matchingMembers.map((m) => (
                <FilterChip key={m.id} selected onClick={() => setSelectedMember(m)}>
                  {`${m.fullName} (Đời ${m.generation})`}
                </FilterChip>
              ))}
            </div>
          ))}
      </div>
      <div className={s.divider} />

      <div className={s.content}>
        {displayMode === 'DIAGRAM' ? (
          <TreeCanvas
            layout={layout}
            activeMemberId={state.activeMember?.id ?? null}
            highlightedIds={matchedIds}
            onNodeClicked={setSelectedMember}
          />
        ) : (
          <GenerationalMemberList
            members={db.members}
            relationships={db.relationships}
            activeMember={state.activeMember}
            highlightedIds={matchedIds}
            onMemberClicked={setSelectedMember}
          />
        )}
        <div className={s.fabWrap}>
          <Fab
            testId="tree_add_member_fab"
            icon={<Plus size={22} strokeWidth={2} aria-hidden />}
            label="Thêm thành viên"
            onClick={() => setShowAddDialog(true)}
          />
        </div>
      </div>

      {selectedMember && (
        <MemberTreeDetailSheet
          member={selectedMember}
          allMembers={db.members}
          relationships={db.relationships}
          activeMember={state.activeMember}
          onSetAsActiveMember={() => {
            controller.selectActiveMember(selectedMember);
            setSelectedMember(null);
          }}
          onAskAi={() => {
            setSelectedMember(null);
            controller.askAiFromOtherTab(`Tìm ${selectedMember.fullName}`);
          }}
          onDismiss={() => setSelectedMember(null)}
        />
      )}
      {showAddDialog && (
        <AddMemberDialog
          existingMembers={db.members}
          onDismiss={() => setShowAddDialog(false)}
          onConfirmAdd={(input) => {
            controller.addMemberDirectly(input);
            setShowAddDialog(false);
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
  onNodeClicked,
}: {
  layout: FamilyTreeGraphLayout;
  activeMemberId: string | null;
  highlightedIds: ReadonlySet<string>;
  onNodeClicked: (member: Member) => void;
}): ReactNode {
  const [view, setView] = useState<ViewState>(DEFAULT_VIEW);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ pointerId: number; lastX: number; lastY: number; moved: number; target: EventTarget | null } | null>(null);
  const pinch = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const memberById = useMemo(() => new Map(layout.nodes.map((n) => [n.member.id, n.member])), [layout]);

  // Zoom bằng bánh xe chuột quanh con trỏ — cần listener không passive để chặn cuộn trang.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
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
      return;
    }
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.moved += Math.hypot(dx, dy);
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
        {layout.generationBands.map((band) => (
          <div key={`label_${band.generation}`} className={s.genLabel} style={{ left: 10, top: band.y + 34 }}>
            <span className={`t-label-medium ${s.genLabelText}`}>{`Đời ${band.generation}`}</span>
          </div>
        ))}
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

      <div className={s.hint}>
        <span className="t-label-small">Kéo để di chuyển • Chạm vào từng thẻ</span>
      </div>
      <div className={s.zoomBar}>
        <IconButton
          testId="tree_zoom_out_btn"
          label="Thu nhỏ sơ đồ cây"
          icon={<ZoomOut size={22} strokeWidth={2} aria-hidden />}
          onClick={() => setView((v) => ({ ...v, scale: Math.max(v.scale - 0.18, TREE_MIN_SCALE) }))}
        />
        <IconButton
          testId="tree_reset_view_btn"
          label="Đặt lại góc nhìn sơ đồ"
          icon={<Focus size={22} strokeWidth={2} aria-hidden />}
          onClick={() => setView(DEFAULT_VIEW)}
        />
        <IconButton
          testId="tree_zoom_in_btn"
          label="Phóng to sơ đồ cây"
          icon={<ZoomIn size={22} strokeWidth={2} aria-hidden />}
          onClick={() => setView((v) => ({ ...v, scale: Math.min(v.scale + 0.18, TREE_MAX_SCALE) }))}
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
      style={{ left: x, top: y, width: 176, height: 108 }}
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
  onSetAsActiveMember,
  onAskAi,
  onDismiss,
}: {
  member: Member;
  allMembers: Member[];
  relationships: Relationship[];
  activeMember: Member | null;
  onSetAsActiveMember: () => void;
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
            Đặt làm tôi (tính lại vai vế theo người này)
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
  onDismiss,
  onConfirmAdd,
}: {
  existingMembers: Member[];
  onDismiss: () => void;
  onConfirmAdd: (input: AddMemberInput) => void;
}): ReactNode {
  const [fullName, setFullName] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [generationText, setGenerationText] = useState('5');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('Nghệ An');
  const [occupation, setOccupation] = useState('');
  const [isDeceased, setIsDeceased] = useState(false);
  const [lunarDayText, setLunarDayText] = useState('15');
  const [lunarMonthText, setLunarMonthText] = useState('7');
  // Khởi tạo = thành viên sống đầu tiên (giống selectedParentId của Kotlin)
  const [relatedMemberId, setRelatedMemberId] = useState<string | null>(
    existingMembers.find((m) => !m.isDeceased)?.id ?? null,
  );
  const [relationType, setRelationType] = useState<RelationType>('FATHER');

  // Giống IntOrNull của Kotlin: chuỗi rỗng / không phải số → null
  const toIntOrNull = (text: string): number | null => {
    const parsed = Number.parseInt(text, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };

  return (
    <Dialog
      open
      onClose={onDismiss}
      title="Thêm thành viên vào Sơ đồ cây"
      confirmText="Lưu vào gia phả"
      dismissText="Hủy"
      confirmDisabled={fullName.trim().length < 2}
      testId="tree_add_member_dialog"
      onConfirm={() =>
        onConfirmAdd({
          fullName,
          aliasesText,
          generation: toIntOrNull(generationText) ?? 5,
          phone,
          location,
          occupation,
          isDeceased,
          lunarDay: isDeceased ? toIntOrNull(lunarDayText) : null,
          lunarMonth: isDeceased ? toIntOrNull(lunarMonthText) : null,
          relatedMemberId,
          relationType: relatedMemberId !== null ? relationType : null,
        })
      }
    >
      <TextField value={fullName} onChange={setFullName} label="Họ và tên *" testId="tree_add_name_input" />
      <TextField value={aliasesText} onChange={setAliasesText} label="Tên thường gọi / Biệt danh (cách nhau dấu phẩy)" />
      <div className={s.dialogRow}>
        <TextField
          value={generationText}
          onChange={(v) => setGenerationText(v.replace(/\D/g, ''))}
          label="Đời thứ"
          inputMode="numeric"
          style={{ flex: 4 }}
        />
        <TextField value={phone} onChange={setPhone} label="Số điện thoại" type="tel" inputMode="tel" style={{ flex: 6 }} />
      </div>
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
      <p className={`t-label-large ${s.relationLabel}`}>Gắn nhánh quan hệ trên sơ đồ:</p>
      <div className={s.chipRow}>
        {RELATION_OPTIONS.map(([type, label]) => (
          <FilterChip key={type} selected={relationType === type} onClick={() => setRelationType(type)}>
            {label}
          </FilterChip>
        ))}
      </div>
      <div className={s.chipRow}>
        {existingMembers.map((candidate) => (
          <FilterChip
            key={candidate.id}
            selected={relatedMemberId === candidate.id}
            onClick={() => setRelatedMemberId((current) => (current === candidate.id ? null : candidate.id))}
          >
            {`${candidate.fullName} (Đ${candidate.generation})`}
          </FilterChip>
        ))}
      </div>
    </Dialog>
  );
}
