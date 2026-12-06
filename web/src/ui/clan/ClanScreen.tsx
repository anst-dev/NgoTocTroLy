/**
 * Màn "Chi họ" 5 mục — port của ui/directory/ClanDirectoryScreen.kt:
 * Ngày giỗ / Chúc Tết / Mentor / Hỗ trợ / Lịch sử, dialog tạo tuyến Tết + yêu cầu hỗ trợ,
 * lọc Mentor theo lĩnh vực, lọc tri thức theo chuyên mục, nghe kể chuyện TTS.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, CalendarDays, HeartHandshake, PartyPopper, Plus, UsersRound } from 'lucide-react';
import type { KnowledgeCategory, SupportVisibility } from '../../domain/types';
import {
  CATEGORY_LABEL,
  KNOWLEDGE_CATEGORIES,
  MANDATORY_NGOTOC_ATTRIBUTION,
  VISIBILITY_LABEL,
} from '../../domain/types';
import { normalizeVietnamese } from '../../domain/kinship';
import { useApp, useAppState, useDb } from '../../app/context';
import { useStore } from '../../lib/store';
import { useWindowSizeClass } from '../shell/BottomNav';
import { Button, Dialog, EmptyState, FilterChip, SectionHeader, TextField } from '../prims';
import {
  HistoryStoryRichCard,
  MentorListRichCard,
  MemorialCardList,
  SupportListRichCard,
  TetRsvpRichCard,
} from '../cards';
import s from './clan.module.css';

type Section = 'MEMORIALS' | 'TET' | 'MENTORS' | 'SUPPORT' | 'HISTORY';

const SECTIONS: readonly { id: Section; label: string; Icon: typeof CalendarDays }[] = [
  { id: 'MEMORIALS', label: 'Ngày giỗ', Icon: CalendarDays },
  { id: 'TET', label: 'Chúc Tết', Icon: PartyPopper },
  { id: 'MENTORS', label: 'Mentor', Icon: UsersRound },
  { id: 'SUPPORT', label: 'Hỗ trợ', Icon: HeartHandshake },
  { id: 'HISTORY', label: 'Lịch sử', Icon: BookOpen },
];

const MENTOR_TOPICS = ['Tất cả', 'Xây dựng', 'Kế toán', 'Y tế', 'Công nghệ', 'Nông nghiệp'];

export function ClanScreen(): ReactNode {
  const controller = useApp();
  const state = useAppState();
  const db = useDb();
  const speakingMessageId = useStore(controller.tts.speakingMessageId, (v) => v);
  const sizeClass = useWindowSizeClass();
  // Expanded: các danh sách card trải đa cột; compact/medium giữ 1 cột như trên điện thoại
  const isExpanded = sizeClass === 'expanded';
  const gridVariant = isExpanded ? ('grid' as const) : ('list' as const);

  const [section, setSection] = useState<Section>('MEMORIALS');
  const [mentorTopic, setMentorTopic] = useState('Tất cả');
  const [historyCategory, setHistoryCategory] = useState<KnowledgeCategory | null>(null);
  const [showTetDialog, setShowTetDialog] = useState(false);
  const [showSupportDialog, setShowSupportDialog] = useState(false);

  // Lọc Mentor theo chủ đề — như remember(allMembers, selectedMentorTopic) của Kotlin (mentorTags + occupation + location)
  const mentors = useMemo(() => {
    const base = db.members.filter((m) => !m.isDeceased && m.isMentorAvailable);
    if (mentorTopic === 'Tất cả') return base;
    const normTopic = normalizeVietnamese(mentorTopic);
    return base.filter((mentor) =>
      normalizeVietnamese([mentor.mentorTags.join(' '), mentor.occupation, mentor.location].join(' ')).includes(normTopic),
    );
  }, [db.members, mentorTopic]);

  const supportRequests = state.isAdminOrElder
    ? db.supportRequests
    : db.supportRequests.filter((r) => r.visibility === 'ALL_CLAN');
  const history = historyCategory === null ? db.knowledge : db.knowledge.filter((item) => item.category === historyCategory);

  return (
    <div className={isExpanded ? `${s.screen} ${s.screenExpanded}` : s.screen}>
      {/* Thanh chuyển 5 mục trực quan (không cần gõ chat) */}
      <div className={s.sectionBar} data-testid="directory_section_bar">
        {SECTIONS.map(({ id, label, Icon }) => (
          <FilterChip
            key={id}
            selected={section === id}
            onClick={() => setSection(id)}
            testId={`directory_tab_${id.toLowerCase()}`}
            icon={<Icon size={18} strokeWidth={2} aria-hidden="true" />}
          >
            {label}
          </FilterChip>
        ))}
      </div>
      <div className={s.divider} />

      <div className={s.list} data-testid="directory_content_list">
        {section === 'MEMORIALS' && (
          <>
            <SectionHeader
              title={`Lịch Giỗ Tổ Tiên (${state.upcomingMemorials.length})`}
              subtitle="Tự động quy đổi ngày Âm lịch sang Dương lịch gần nhất kèm chỉ đường Google Maps."
            />
            {state.upcomingMemorials.length === 0 ? (
              <EmptyState>Chưa có ngày giỗ nào được ghi nhận trong gia phả.</EmptyState>
            ) : (
              <MemorialCardList memorials={state.upcomingMemorials} variant={gridVariant} />
            )}
          </>
        )}

        {section === 'TET' && (
          <>
            <SectionHeader
              title={`Tuyến Chúc Tết (${db.tetSchedules.length})`}
              subtitle="Bấm Tham gia / Bận trực tiếp hoặc chia sẻ nhanh sang Zalo."
            />
            <Button
              block
              icon={<Plus size={18} strokeWidth={2} aria-hidden="true" />}
              testId="hub_add_tet_button"
              onClick={() => setShowTetDialog(true)}
            >
              Lập tuyến chúc Tết
            </Button>
            <div className={isExpanded ? s.grid2 : s.stack}>
              {db.tetSchedules.map((schedule) => (
                <TetRsvpRichCard
                  key={schedule.id}
                  schedule={schedule}
                  activeMemberId={state.activeMember?.id ?? null}
                  onRsvpSelected={(status) => controller.updateTetRsvpDirect(schedule.id, status)}
                />
              ))}
            </div>
          </>
        )}

        {section === 'MENTORS' && (
          <>
            <SectionHeader
              title="Mạng lưới Mentor Chi họ"
              subtitle="Kết nối 1 chạm với các cô chú, anh chị sẵn sàng tư vấn nghề nghiệp & đời sống."
            />
            <div className={s.chipRow}>
              {MENTOR_TOPICS.map((topic) => (
                <FilterChip key={topic} selected={mentorTopic === topic} onClick={() => setMentorTopic(topic)}>
                  {topic}
                </FilterChip>
              ))}
            </div>
            {mentors.length === 0 ? (
              <EmptyState>{`Chưa có Mentor khớp lĩnh vực "${mentorTopic}".`}</EmptyState>
            ) : (
              <MentorListRichCard queryTopic={mentorTopic} mentors={mentors} variant={gridVariant} />
            )}
          </>
        )}

        {section === 'SUPPORT' && (
          <>
            <SectionHeader
              title={`Vòng tròn Hỗ trợ (${supportRequests.length})`}
              subtitle={
                state.isAdminOrElder
                  ? 'Đang hiển thị đầy đủ cả Toàn chi họ và mục riêng Chỉ Bô lão / Ban trị sự.'
                  : 'Đang hiển thị các yêu cầu phạm vi Toàn chi họ.'
              }
            />
            <Button
              block
              icon={<Plus size={18} strokeWidth={2} aria-hidden="true" />}
              testId="hub_add_support_button"
              onClick={() => setShowSupportDialog(true)}
            >
              Tạo yêu cầu hỗ trợ
            </Button>
            {supportRequests.length === 0 ? (
              <EmptyState>Chưa có yêu cầu hỗ trợ nào.</EmptyState>
            ) : (
              <SupportListRichCard
                requests={supportRequests}
                canManageStatus={state.isAdminOrElder}
                onToggleResolved={(requestId) => controller.toggleSupportResolvedDirect(requestId)}
                variant={gridVariant}
              />
            )}
          </>
        )}

        {section === 'HISTORY' && (
          <>
            <SectionHeader
              title="Kho Tri thức Họ Ngô (ngotoc.vn)"
              subtitle="Tầng 1 công khai tách biệt hoàn toàn với gia phả nội bộ. Chạm để nghe kể chuyện."
            />
            <div className={s.chipRow}>
              <FilterChip selected={historyCategory === null} onClick={() => setHistoryCategory(null)}>
                Tất cả
              </FilterChip>
              {KNOWLEDGE_CATEGORIES.map((cat) => (
                <FilterChip key={cat} selected={historyCategory === cat} onClick={() => setHistoryCategory(cat)}>
                  {CATEGORY_LABEL[cat]}
                </FilterChip>
              ))}
            </div>
            <div className={isExpanded ? s.grid2 : s.stack}>
              {history.map((item) => {
                const speakKey = `hub_history_${item.id}`;
                return (
                  <HistoryStoryRichCard
                    key={item.id}
                    messageId={speakKey}
                    knowledge={item}
                    sourceAttribution={MANDATORY_NGOTOC_ATTRIBUTION}
                    isCurrentlySpeaking={speakingMessageId === speakKey}
                    onTogglePlayAudio={(narration) => controller.toggleSpeakMessage(speakKey, narration)}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>

      {showTetDialog && (
        <CreateTetDialog
          defaultLeader={state.activeMember?.fullName ?? 'Anh Minh'}
          onClose={() => setShowTetDialog(false)}
          onConfirm={(title, time, stopsText, leader) => {
            controller.createTetScheduleDirectly(title, time, stopsText, leader);
            setShowTetDialog(false);
          }}
        />
      )}
      {showSupportDialog && (
        <CreateSupportDialog
          onClose={() => setShowSupportDialog(false)}
          onConfirm={(title, description, visibility) => {
            controller.createSupportRequestDirectly(title, description, visibility);
            setShowSupportDialog(false);
          }}
        />
      )}
    </div>
  );
}

/** Dialog "Lập tuyến lịch chúc Tết mới" — nguyên văn 4 trường + mặc định của Kotlin. */
function CreateTetDialog({
  defaultLeader,
  onClose,
  onConfirm,
}: {
  defaultLeader: string;
  onClose: () => void;
  onConfirm: (title: string, startTimeIso: string, stopsText: string, leaderName: string) => void;
}): ReactNode {
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('08:30 • Sáng Mùng 2 Tết (07/02/2027)');
  const [stopsText, setStopsText] = useState('Từ đường Chi họ Ngô, Nhà Bác Cả, Nhà Chú Ba');
  const [leader, setLeader] = useState(defaultLeader);
  return (
    <Dialog
      open
      title="Lập tuyến lịch chúc Tết mới"
      onClose={onClose}
      confirmText="Lưu tuyến Tết"
      confirmDisabled={title.trim().length < 3}
      onConfirm={() => onConfirm(title, startTime, stopsText, leader)}
    >
      <div className={s.dialogCol}>
        <TextField value={title} onChange={setTitle} label="Tên tuyến chúc Tết *" testId="tet_dialog_title" />
        <TextField value={startTime} onChange={setStartTime} label="Thời gian xuất phát" testId="tet_dialog_time" />
        <TextField
          value={stopsText}
          onChange={setStopsText}
          label="Các điểm đến (ngăn cách dấu phẩy)"
          multiline
          rows={2}
          maxRows={3}
          testId="tet_dialog_stops"
        />
        <TextField value={leader} onChange={setLeader} label="Trưởng đoàn" testId="tet_dialog_leader" />
      </div>
    </Dialog>
  );
}

/** Dialog "Tạo yêu cầu Vòng tròn hỗ trợ" — tiêu đề + mô tả + phạm vi hiển thị (2 FilterChip). */
function CreateSupportDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (title: string, description: string, visibility: SupportVisibility) => void;
}): ReactNode {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SupportVisibility>('ALL_CLAN');
  return (
    <Dialog
      open
      title="Tạo yêu cầu Vòng tròn hỗ trợ"
      onClose={onClose}
      confirmText="Đăng yêu cầu"
      confirmDisabled={title.trim().length < 3}
      onConfirm={() => onConfirm(title, description, visibility)}
    >
      <div className={s.dialogCol}>
        <TextField value={title} onChange={setTitle} label="Tiêu đề yêu cầu *" testId="support_dialog_title" />
        <TextField
          value={description}
          onChange={setDescription}
          label="Mô tả chi tiết"
          multiline
          rows={3}
          maxRows={5}
          testId="support_dialog_desc"
        />
        <span className={`t-label-large ${s.visibilityLabel}`}>Phạm vi hiển thị:</span>
        <div className={s.chipRow}>
          {(Object.keys(VISIBILITY_LABEL) as SupportVisibility[]).map((option) => (
            <FilterChip
              key={option}
              selected={visibility === option}
              onClick={() => setVisibility(option)}
              testId={`support_visibility_${option}`}
            >
              {VISIBILITY_LABEL[option]}
            </FilterChip>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
