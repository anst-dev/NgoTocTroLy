/**
 * Danh bạ Gia tộc — nằm luôn trong màn Sơ đồ cây (không phải chế độ riêng):
 *  - iPad / máy tính: khung danh bạ bên phải cây, luôn mở.
 *  - Điện thoại: thanh "Gọi nhanh" dính dưới cây; bấm tiêu đề hoặc gõ tìm kiếm → mở danh sách đầy đủ.
 * Nhóm A–Z theo tên gọi, tìm nhanh không dấu, Gọi/Zalo/Facebook ngay trên từng dòng.
 */
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp, Phone, Share2 } from 'lucide-react';
import { Badge, IconButton, MemberAvatar } from '../prims';
import { normalizeVietnamese } from '../../domain/kinship';
import type { Member } from '../../domain/types';
import { facebookProfileUrl } from '../../lib/utils';
import { dialPhone, openFacebook, openZalo, shareToZaloOrChooser } from '../../platform/intents';
import d from './directory.module.css';

/** 29 chữ cái tiếng Việt — mỗi chữ một nhóm (Đ, Ă, Â… tách riêng như danh bạ điện thoại). */
const ALPHABET = [
  'A', 'Ă', 'Â', 'B', 'C', 'D', 'Đ', 'E', 'Ê', 'G', 'H', 'I', 'K', 'L', 'M',
  'N', 'O', 'Ô', 'Ơ', 'P', 'Q', 'R', 'S', 'T', 'U', 'Ư', 'V', 'X', 'Y',
];

const viCollator = new Intl.Collator('vi', { sensitivity: 'base' });
/** 5 dấu thanh tiếng Việt (NFD) — bỏ đi thì Ứ → Ư, Ấ → Â. */
const TONE_MARKS = /[\u0300\u0301\u0303\u0309\u0323]/g;

/** Tên gọi = từ cuối trong fullName ("Ngô Văn An" → "An") — cách người thân thường gọi nhau. */
const callingName = (member: Member): string => {
  const words = member.fullName.trim().split(/\s+/);
  return words[words.length - 1] ?? member.fullName;
};

/** Nhóm của thành viên = chữ đầu TÊN GỌI; ngoài bảng chữ cái tiếng Việt → '#' xếp cuối. */
const letterOf = (member: Member): string => {
  const initial = callingName(member).charAt(0).normalize('NFD').replace(TONE_MARKS, '').normalize('NFC').toUpperCase();
  return ALPHABET.includes(initial) ? initial : '#';
};

const groupOrder = (letter: string): number => {
  const index = ALPHABET.indexOf(letter);
  return index >= 0 ? index : ALPHABET.length;
};

/** Trong nhóm: xếp theo tên gọi (cùng họ "Ngô…" thì xếp theo họ tên không có ý nghĩa). */
const byCallingName = (a: Member, b: Member): number =>
  viCollator.compare(callingName(a), callingName(b)) || viCollator.compare(a.fullName, b.fullName);

/** Danh bạ có bộ lọc riêng — khớp fullName, aliases, phone, occupation (không phân biệt dấu). */
export const matchesDirectoryQuery = (m: Member, normalizedQuery: string): boolean =>
  normalizedQuery === '' ||
  normalizeVietnamese(m.fullName).includes(normalizedQuery) ||
  m.aliases.some((alias) => normalizeVietnamese(alias).includes(normalizedQuery)) ||
  m.phone.includes(normalizedQuery) ||
  normalizeVietnamese(m.occupation).includes(normalizedQuery);

/** Tên hiển thị khi chia sẻ: biệt danh ở trước vì người thân gọi nhau bằng biệt danh. */
const displayName = (m: Member): string => (m.aliases.length > 0 ? `${m.aliases[0]} (${m.fullName})` : m.fullName);

/** Chia sẻ danh bạ qua Zalo/hộp chia sẻ: tối đa 15 người còn sống + dòng đếm phần còn lại. */
function buildShareText(members: Member[]): string {
  const alive = members.filter((m) => !m.isDeceased);
  const lines = alive
    .slice(0, 15)
    .map((m) => `• ${displayName(m)} (Đời ${m.generation}) — ${m.phone.trim() !== '' ? m.phone : m.location}`);
  if (alive.length > 15) lines.push(`… và ${alive.length - 15} người khác`);
  return `Danh bạ họ Ngô — ${members.length} người: \n${lines.join('\n')}`;
}

/** Dấu hiệu thương hiệu — lucide 1.88 không có icon Zalo/Facebook. */
const ZaloGlyph = (): ReactNode => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M5 4H19V7L11 17H19V20H5V17L13 7H5Z" />
  </svg>
);

const FacebookGlyph = (): ReactNode => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M15.5 4h-2.6c-2.4 0-4 1.6-4 4.1v2.1H6.8v3.3h2.1V21h3.4v-7.5h2.7l.4-3.3h-3.1V8.5c0-.9.4-1.4 1.5-1.4h1.7z" />
  </svg>
);

const OUTLINED_ICON_BUTTON = { border: '1px solid var(--outline)' } as const;

/** Khung Danh bạ — tiêu đề + (điện thoại thu gọn: thanh Gọi nhanh | đang mở: danh sách A–Z). */
export function DirectoryView({
  members,
  query,
  open,
  onToggleOpen,
  onMemberClicked,
}: {
  members: Member[];
  /** Ô tìm kiếm dùng chung với sơ đồ cây (đã lọc cả hai phía cùng một quy tắc). */
  query: string;
  open: boolean;
  /** Không truyền (iPad / máy tính luôn mở) → ẩn nút thu gọn. */
  onToggleOpen?: () => void;
  onMemberClicked: (member: Member) => void;
}): ReactNode {
  const normalizedQuery = normalizeVietnamese(query);
  const filtered = useMemo(
    () => (normalizedQuery === '' ? members : members.filter((m) => matchesDirectoryQuery(m, normalizedQuery))),
    [members, normalizedQuery],
  );

  const groups = useMemo(() => {
    const byLetter = new Map<string, Member[]>();
    for (const m of filtered) {
      const letter = letterOf(m);
      const list = byLetter.get(letter);
      if (list) list.push(m);
      else byLetter.set(letter, [m]);
    }
    return [...byLetter.entries()]
      .map(([letter, list]) => [letter, [...list].sort(byCallingName)] as const)
      .sort((a, b) => groupOrder(a[0]) - groupOrder(b[0]));
  }, [filtered]);

  // Số liệu đếm trên CÙNG một tập (toàn bộ danh bạ) để không lẫn mốc: "10 người • 7 SĐT • 5 Facebook"
  const withPhone = members.filter((m) => m.phone.trim() !== '').length;
  const withFacebook = members.filter((m) => facebookProfileUrl(m.facebookLink) !== null).length;

  return (
    <section className={`${d.root}${open ? ` ${d.rootOpen}` : ''}`} data-testid="tree_directory" aria-label="Danh bạ họ Ngô">
      <header className={d.header}>
        <div className={d.headerTexts}>
          <h3 className={`t-title-medium ${d.title}`}>Danh bạ họ Ngô</h3>
          <p className={`t-body-small ${d.stats}`}>
            {`${members.length} người • ${withPhone} SĐT • ${withFacebook} Facebook`}
          </p>
        </div>
        <IconButton
          icon={<Share2 size={22} strokeWidth={2} aria-hidden />}
          label="Chia sẻ danh bạ"
          testId="directory_share_btn"
          onClick={() => void shareToZaloOrChooser(buildShareText(members), 'Chia sẻ danh bạ họ Ngô')}
        />
        {onToggleOpen !== undefined && (
          <IconButton
            icon={open ? <ChevronDown size={24} strokeWidth={2.4} aria-hidden /> : <ChevronUp size={24} strokeWidth={2.4} aria-hidden />}
            label={open ? 'Thu gọn danh bạ, xem sơ đồ cây' : 'Mở toàn bộ danh bạ'}
            testId="directory_toggle_btn"
            onClick={onToggleOpen}
          />
        )}
      </header>

      {open ? (
        groups.length === 0 ? (
          // Phân biệt: danh bạ trống hẳn (chưa có ai) với có người nhưng không ai khớp từ khóa
          <p className={`t-body-medium ${d.empty}`}>
            {members.length === 0 ? 'Chưa có ai trong danh bạ.' : 'Không có ai khớp với từ khóa tìm kiếm.'}
          </p>
        ) : (
          <div className={d.list}>
            {groups.map(([letter, list]) => (
              <section key={letter} className={d.group} data-testid={`directory_group_${letter}`}>
                <div className={d.groupHeader}>
                  <span className={`t-label-large ${d.groupHeaderText}`}>{`${letter} (${list.length})`}</span>
                </div>
                <div className={d.contactGrid}>
                  {list.map((member) => (
                    <ContactRow key={member.id} member={member} onOpen={() => onMemberClicked(member)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        <QuickRail members={members.filter((m) => !m.isDeceased)} onMemberClicked={onMemberClicked} />
      )}
    </section>
  );
}

/** Thanh "Gọi nhanh" của điện thoại: người còn sống xếp theo tên gọi, cuộn ngang. */
function QuickRail({ members, onMemberClicked }: { members: Member[]; onMemberClicked: (member: Member) => void }): ReactNode {
  const quick = useMemo(() => [...members].sort(byCallingName), [members]);
  if (quick.length === 0) return <p className={`t-body-medium ${d.railEmpty}`}>Chưa có ai trong danh bạ.</p>;
  return (
    <div className={d.rail} data-testid="directory_rail">
      {quick.map((member) => (
        <QuickChip key={member.id} member={member} onOpen={() => onMemberClicked(member)} />
      ))}
    </div>
  );
}

/** Thẻ gọi nhanh: chạm ảnh/tên mở hồ sơ; nút điện thoại nhỏ ở góc ảnh gọi thẳng. */
function QuickChip({ member, onOpen }: { member: Member; onOpen: () => void }): ReactNode {
  const hasPhone = member.phone.trim() !== '';
  return (
    <div className={d.chip}>
      <button type="button" className={d.chipMain} data-testid={`directory_rail_${member.id}`} title={member.fullName} onClick={onOpen}>
        <MemberAvatar member={member} size={48} />
        <span className={`t-label-small ${d.chipName}`}>{member.aliases.length > 0 ? member.aliases[0] : callingName(member)}</span>
      </button>
      {hasPhone && (
        <button
          type="button"
          className={d.chipCall}
          data-testid={`directory_rail_call_${member.id}`}
          aria-label={`Gọi cho ${member.fullName}`}
          onClick={() => dialPhone(member.phone)}
        >
          <Phone size={13} strokeWidth={0} fill="currentColor" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Một dòng danh bạ: chạm phần tên mở hồ sơ; bên phải là 3 nút tròn Gọi / Zalo / Facebook. */
function ContactRow({ member, onOpen }: { member: Member; onOpen: () => void }): ReactNode {
  const memorial = member.memorialInfo;
  const facebookUrl = facebookProfileUrl(member.facebookLink);
  const subParts = [
    member.aliases[0],
    `Đời ${member.generation}`,
    member.occupation.trim() !== '' ? member.occupation : member.location,
  ].filter((part) => part !== undefined && part.trim() !== '');

  return (
    <div className={`${d.card}${member.isDeceased ? ` ${d.cardDeceased}` : ''}`}>
      <button type="button" className={d.cardMain} data-testid={`directory_contact_${member.id}`} onClick={onOpen}>
        <MemberAvatar member={member} size={44} />
        <span className={d.cardTexts}>
          <span className={`t-title-small ${d.cardName}`}>{member.fullName}</span>
          <span className={`t-body-small ${d.cardSub}`}>{subParts.join(' • ')}</span>
        </span>
      </button>
      {member.isDeceased ? (
        memorial && (
          <div className={d.badgeRow}>
            <Badge tone="secondary">{`Giỗ ${memorial.lunarDay}/${memorial.lunarMonth} ÂL`}</Badge>
          </div>
        )
      ) : (
        <div className={d.actionRow}>
          {/* Thiếu dữ liệu thì tắt nút tương ứng — không mở trang "đoán" */}
          <IconButton
            icon={<Phone size={22} strokeWidth={0} fill="currentColor" aria-hidden />}
            label={`Gọi cho ${member.fullName}`}
            disabled={member.phone === ''}
            testId={`directory_call_${member.id}`}
            style={{ background: 'var(--tertiary-container)', color: 'var(--on-tertiary-container)' }}
            onClick={() => dialPhone(member.phone)}
          />
          <IconButton
            icon={<ZaloGlyph />}
            label={`Nhắn Zalo cho ${member.fullName}`}
            disabled={member.zaloLink === '' && member.phone === ''}
            testId={`directory_zalo_${member.id}`}
            style={{ ...OUTLINED_ICON_BUTTON, color: 'var(--brand-zalo)' }}
            onClick={() => openZalo(member.zaloLink, member.phone)}
          />
          <IconButton
            icon={<FacebookGlyph />}
            label={facebookUrl === null ? `Facebook (${member.fullName} chưa có link)` : `Facebook của ${member.fullName}`}
            disabled={facebookUrl === null}
            testId={`directory_fb_${member.id}`}
            style={{ ...OUTLINED_ICON_BUTTON, color: 'var(--brand-facebook)' }}
            onClick={() => openFacebook(member.facebookLink ?? '', member.fullName)}
          />
        </div>
      )}
    </div>
  );
}
