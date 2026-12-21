/**
 * Dữ liệu mẫu khởi tạo 2 tầng tách biệt — port của data/local/ClanSeedData.kt.
 * Tầng 1 (Public RAG): tri thức công khai ngotoc.vn. Tầng 2 (Private DB): chi họ Ngô 5 đời.
 */
import { convertSolar2Lunar, todaySolarVietnam } from './lunarCalendar';
import type {
  Collection,
  KnowledgeCategory,
  Member,
  MemorialInfo,
  NgoTocKnowledge,
  RelationType,
  Relationship,
  RsvpStatus,
  SupportRequest,
  SupportVisibility,
  TetParticipant,
  TetSchedule,
} from './types';

/** Tạo Member với giá trị mặc định giống data class Kotlin, chỉ truyền trường khác biệt. */
const member = (spec: Pick<Member, 'id' | 'fullName' | 'aliases' | 'generation'> & Partial<Member>): Member => ({
  isDeceased: false,
  avatarUrl: '',
  phone: '',
  zaloLink: '',
  location: '',
  occupation: '',
  mentorTags: [],
  isMentorAvailable: false,
  memorialInfo: null,
  ...spec,
});

const memorial = (lunarDay: number, lunarMonth: number, graveLat: number, graveLng: number, biography: string): MemorialInfo => ({
  lunarDay,
  lunarMonth,
  isLeapMonth: false,
  graveLat,
  graveLng,
  biography,
});

const rel = (id: string, fromMemberId: string, toMemberId: string, relationType: RelationType): Relationship =>
  ({ id, fromMemberId, toMemberId, relationType });

const participant = (memberId: string, memberName: string, status: RsvpStatus): TetParticipant =>
  ({ memberId, memberName, status });

const support = (
  id: string,
  title: string,
  description: string,
  visibility: SupportVisibility,
  createdBy: string,
  createdByName: string,
  createdAtMillis: number,
): SupportRequest => ({ id, title, description, visibility, status: 'OPEN', createdBy, createdByName, createdAtMillis });

const knowledge = (
  id: string,
  category: KnowledgeCategory,
  title: string,
  contentChunk: string,
  sourceUrl: string,
  keywords: string[],
): NgoTocKnowledge => ({ id, category, title, contentChunk, sourceUrl, keywords });

export function initialMembers(): Member[] {
  // Tính ngày Âm lịch hiện tại để đặt 2 ngày giỗ mẫu rơi vào sắp tới trong vòng ~5–22 ngày
  // giúp người dùng trải nghiệm ngay tính năng quy đổi Âm-Dương chính xác cho "Giỗ sắp tới".
  const todaySolar = todaySolarVietnam();
  const nearLunar1 = convertSolar2Lunar(todaySolar.day, todaySolar.month, todaySolar.year);
  const upcomingDay1 = ((nearLunar1.day + 5 - 1) % 28) + 1;
  const upcomingMonth1 = nearLunar1.day + 5 > 28 ? (nearLunar1.month % 12) + 1 : nearLunar1.month;

  const upcomingDay2 = ((nearLunar1.day + 18 - 1) % 28) + 1;
  const upcomingMonth2 = nearLunar1.day + 18 > 28 ? (nearLunar1.month % 12) + 1 : nearLunar1.month;

  return [
    member({
      id: 'm_cu_to',
      fullName: 'Ngô Đình Khôi',
      aliases: ['Cụ Tổ Đời 1', 'Cụ Khôi', 'Ông Cố Khôi'],
      generation: 1,
      isDeceased: true,
      location: 'Nam Đàn, Nghệ An',
      occupation: 'Thầy đồ khai canh chi họ',
      memorialInfo: memorial(
        upcomingDay2,
        upcomingMonth2,
        18.6982,
        105.5024,
        'Cụ thủy tổ lập nên chi họ Ngô tại xã Kim Liên, huyện Nam Đàn, Nghệ An. Nổi tiếng hiếu học và đức độ trong vùng.',
      ),
    }),
    member({
      id: 'm_ong_noi',
      fullName: 'Ngô Văn Phúc',
      aliases: ['Ông Nội', 'Cụ Phúc', 'Ông Phúc'],
      generation: 2,
      isDeceased: true,
      location: 'TP. Vinh, Nghệ An',
      occupation: 'Cán bộ giáo dục về hưu',
      memorialInfo: memorial(
        upcomingDay1,
        upcomingMonth1,
        18.6795,
        105.6813,
        'Cả đời gắn bó với sự nghiệp trồng người tại Nghệ An, người gìn giữ cuốn gia phả chữ Hán-Nôm của chi họ.',
      ),
    }),
    member({
      id: 'm_ba_noi',
      fullName: 'Nguyễn Thị Hoa',
      aliases: ['Bà Nội', 'Bà Phúc'],
      generation: 2,
      isDeceased: true,
      location: 'TP. Vinh, Nghệ An',
      occupation: 'Nội trợ & Buôn bán vải',
      memorialInfo: memorial(
        15,
        7,
        18.6798,
        105.6819,
        'Người bà tần tảo nuôi dạy 3 người con trưởng thành, luôn căn dặn con cháu giữ hòa khí và đùm bọc nhau.',
      ),
    }),
    member({
      id: 'm_bac_ca',
      fullName: 'Ngô Văn Hùng',
      aliases: ['Bác Cả', 'Ông Hùng', 'Trưởng tộc nhánh'],
      generation: 3,
      phone: '0912345601',
      zaloLink: 'https://zalo.me/0912345601',
      location: 'TP. Vinh, Nghệ An',
      occupation: 'Nguyên Trưởng phòng Nông nghiệp',
      mentorTags: ['Nông nghiệp', 'Gia phả chi họ', 'Nghi lễ cổ truyền'],
      isMentorAvailable: true,
    }),
    member({
      id: 'm_chu_ba',
      fullName: 'Ngô Văn An',
      aliases: ['Chú Ba', 'Ông Cuội', 'Chú An'],
      generation: 3,
      phone: '0912345603',
      zaloLink: 'https://zalo.me/0912345603',
      location: 'Nghệ An',
      occupation: 'Kỹ sư xây dựng',
      mentorTags: ['Xây dựng', 'Thủ tục đất đai', 'Sửa chữa nhà thờ họ'],
      isMentorAvailable: true,
    }),
    member({
      id: 'm_co_ut',
      fullName: 'Ngô Thị Mai',
      aliases: ['Cô Út', 'Bà Mai', 'Bác sĩ Mai'],
      generation: 3,
      phone: '0988112233',
      zaloLink: 'https://zalo.me/0988112233',
      facebookLink: 'https://www.facebook.com/bsmai.ngo',
      location: 'Cầu Giấy, Hà Nội',
      occupation: 'Bác sĩ Chuyên khoa II Nội tổng hợp',
      mentorTags: ['Y tế', 'Sức khỏe người cao tuổi', 'Dinh dưỡng'],
      isMentorAvailable: true,
    }),
    member({
      id: 'm_anh_minh',
      fullName: 'Ngô Đức Minh',
      aliases: ['Anh Minh', 'Minh IT', 'Minh Trưởng đoàn'],
      generation: 4,
      phone: '0904556677',
      zaloLink: 'https://zalo.me/0904556677',
      facebookLink: 'https://www.facebook.com/ngoducminh.it',
      location: 'Thanh Xuân, Hà Nội',
      occupation: 'Kỹ sư Phần mềm cao cấp',
      mentorTags: ['Công nghệ thông tin', 'Lập trình', 'Học bổng du học'],
      isMentorAvailable: true,
    }),
    member({
      id: 'm_chi_huong',
      fullName: 'Ngô Thu Hương',
      aliases: ['Chị Hương', 'Hương Kế toán'],
      generation: 4,
      phone: '0938778899',
      zaloLink: 'https://zalo.me/0938778899',
      facebookLink: 'https://www.facebook.com/thuhuong.ketoan',
      location: 'Quận 3, TP. Hồ Chí Minh',
      occupation: 'Kế toán trưởng doanh nghiệp',
      mentorTags: ['Kế toán', 'Thuế doanh nghiệp', 'Tài chính cá nhân'],
      isMentorAvailable: true,
    }),
    member({
      id: 'm_chau_lan',
      fullName: 'Ngô Thị Lan',
      aliases: ['Cháu Lan', 'Bé Lan', 'Lan Út'],
      generation: 5,
      phone: '0977223344',
      zaloLink: 'https://zalo.me/0977223344',
      facebookLink: 'https://www.facebook.com/lan.ngo.798',
      location: 'TP. Hồ Chí Minh',
      occupation: 'Cử nhân Kế toán mới tốt nghiệp',
      mentorTags: [],
      isMentorAvailable: false,
    }),
    member({
      id: 'm_chau_nam',
      fullName: 'Ngô Quang Nam',
      aliases: ['Cháu Nam', 'Cu Bi'],
      generation: 5,
      phone: '0966889900',
      zaloLink: 'https://zalo.me/0966889900',
      facebookLink: 'https://www.facebook.com/quangnam.cauduong',
      location: 'Hải Châu, Đà Nẵng',
      occupation: 'Kỹ sư cầu đường',
      mentorTags: ['Xây dựng', 'Cầu đường'],
      isMentorAvailable: true,
    }),
  ];
}

export function initialRelationships(): Relationship[] {
  return [
    // Đời 1 -> Đời 2
    rel('r1', 'm_ong_noi', 'm_cu_to', 'FATHER'),
    rel('r2', 'm_ong_noi', 'm_ba_noi', 'SPOUSE'),
    // Đời 2 -> Đời 3
    rel('r3', 'm_bac_ca', 'm_ong_noi', 'FATHER'),
    rel('r4', 'm_bac_ca', 'm_ba_noi', 'MOTHER'),
    rel('r5', 'm_chu_ba', 'm_ong_noi', 'FATHER'),
    rel('r6', 'm_chu_ba', 'm_ba_noi', 'MOTHER'),
    rel('r7', 'm_co_ut', 'm_ong_noi', 'FATHER'),
    rel('r8', 'm_co_ut', 'm_ba_noi', 'MOTHER'),
    // Đời 3 -> Đời 4
    rel('r9', 'm_anh_minh', 'm_bac_ca', 'FATHER'),
    rel('r10', 'm_chi_huong', 'm_chu_ba', 'FATHER'),
    // Đời 4 -> Đời 5
    rel('r11', 'm_chau_lan', 'm_chi_huong', 'MOTHER'),
    rel('r12', 'm_chau_nam', 'm_anh_minh', 'FATHER'),
  ];
}

export function initialTetSchedules(): TetSchedule[] {
  return [
    {
      id: 'tet_mung1',
      title: 'Tuyến chúc Tết sáng Mùng 1',
      startTimeIso: '08:00 • Sáng Mùng 1 Tết (06/02/2027)',
      stops: ['Từ đường Chi họ Ngô', 'Nhà Bác Cả (Ngô Văn Hùng)', 'Nhà Chú Ba (Ông Cuội)', 'Nhà Cô Út'],
      leaderName: 'Anh Minh (Ngô Đức Minh)',
      participants: [
        participant('m_bac_ca', 'Bác Cả Hùng', 'JOINED'),
        participant('m_chu_ba', 'Chú Ba An', 'JOINED'),
        participant('m_anh_minh', 'Anh Minh', 'JOINED'),
        participant('m_chau_nam', 'Cháu Nam', 'JOINED'),
      ],
    },
    {
      id: 'tet_mung2',
      title: 'Đoàn dâng hương & tảo mộ chiều Mùng 2',
      startTimeIso: '14:00 • Chiều Mùng 2 Tết (07/02/2027)',
      stops: ['Phần mộ Cụ Tổ Đời 1 (Nam Đàn)', 'Phần mộ Ông Bà Nội (TP. Vinh)', 'Gặp mặt con cháu xa quê'],
      leaderName: 'Bác Cả (Ngô Văn Hùng)',
      participants: [
        participant('m_bac_ca', 'Bác Cả Hùng', 'JOINED'),
        participant('m_co_ut', 'Cô Út Mai', 'JOINED'),
        participant('m_chi_huong', 'Chị Hương', 'DECLINED'),
      ],
    },
  ];
}

export function initialSupportRequests(): SupportRequest[] {
  return [
    support(
      'sup_1',
      'Hỗ trợ tìm việc làm kế toán cho cháu Lan tại TP.HCM',
      'Cháu Ngô Thị Lan (Đời 5) mới tốt nghiệp loại Giỏi chuyên ngành Kế toán kiểm toán. Rất mong cô chú anh chị trong chi họ có đầu mối doanh nghiệp giới thiệu hoặc hướng dẫn phỏng vấn.',
      'ALL_CLAN',
      'm_chi_huong',
      'Chị Hương (Ngô Thu Hương)',
      Date.now() - 86_400_000 * 2,
    ),
    support(
      'sup_2',
      'Dự trù kinh phí tu sửa mái ngói Từ đường chi họ',
      'Qua mùa mưa vừa rồi, phần mái sau của Từ đường có hiện tượng dột nhẹ. Chú Ba (Kỹ sư xây dựng) đã khảo sát và đề nghị các Bô lão họp thống nhất phương án trùng tu trước dịp giỗ Tổ.',
      'CORE_ELDERS_ONLY',
      'm_chu_ba',
      'Chú Ba (Ngô Văn An)',
      Date.now() - 86_400_000 * 5,
    ),
  ];
}

/**
 * Tầng 1 (Public RAG) — Nguồn công khai từ https://ngotoc.vn/
 * Tách biệt hoàn toàn khỏi Tầng 2 (Private DB).
 */
export function initialNgoTocKnowledge(): NgoTocKnowledge[] {
  return [
    knowledge(
      'k_lich_su_ngo_quyen',
      'LICH_SU',
      'Đức Vương Ngô Quyền và chiến thắng Bạch Đằng năm 938',
      'Mùa đông năm 938, Đức Vương Ngô Quyền (898–944), người làng Đường Lâm (Sơn Tây, Hà Nội), đã bày trận địa cọc gỗ bịt sắt nhọn trên sông Bạch Đằng, đánh tan đạo quân Nam Hán do Lưu Hoằng Tháo chỉ huy. Chiến thắng vang dội này chấm dứt hơn một nghìn năm Bắc thuộc, mở ra kỷ nguyên độc lập tự chủ lâu dài cho dân tộc Việt Nam. Năm 939, Ngài xưng Vương, đóng đô ở Cổ Loa, khai mở triều Ngô và trở thành vị Tổ trung hưng của dân tộc.',
      'https://ngotoc.vn/lich-su-ho-ngo-viet-nam',
      ['lịch sử', 'ngô quyền', 'bạch đằng', '938', 'cổ loa', 'tổ trung hưng', 'họ ngô'],
    ),
    knowledge(
      'k_di_tich_duong_lam',
      'DI_TICH',
      'Đền thờ và Lăng Đức Vương Ngô Quyền tại Đường Lâm',
      'Quần thể Lăng và Đền thờ Đức Vương Ngô Quyền tọa lạc trên đồi Cấm, xã Đường Lâm, thị xã Sơn Tây, Hà Nội, hướng mặt ra cánh đồng và đầm Mông Phụ. Phía trước đền là rặng duối cổ nghìn năm tuổi tương truyền là nơi Ngô Quyền buộc voi chiến trước khi ra trận. Hằng năm vào ngày 18 tháng Giêng (ngày kỵ) và 12 tháng Ba Âm lịch (ngày sinh), con cháu họ Ngô cả nước đều hành hương về Đường Lâm dâng hương tưởng niệm.',
      'https://ngotoc.vn/di-tich-tho-tu',
      ['di tích', 'đền thờ', 'lăng', 'đường lâm', 'sơn tây', 'rặng duối', 'thờ tự'],
    ),
    knowledge(
      'k_danh_nhan_ngo_si_lien',
      'DANH_NHAN',
      'Danh nhân sử học Ngô Sĩ Liên và bộ Đại Việt sử ký toàn thư',
      'Ngô Sĩ Liên (thế kỷ XV), quê ở xã Chúc Lý, huyện Chương Mỹ (Hà Nội), đỗ Tiến sĩ khoa Nhâm Tuất năm 1442 dưới triều Lê Thái Tông. Ông giữ chức Lễ bộ Hữu Thị lang kiêm Sử quán Tu soạn và là người biên soạn hoàn chỉnh bộ quốc sử Đại Việt sử ký toàn thư năm 1479. Tác phẩm đồ sộ gồm 15 quyển này là di sản sử học vô giá ghi chép xuyên suốt từ thời Hồng Bàng đến đầu triều Lê sơ.',
      'https://ngotoc.vn/danh-nhan-ho-ngo',
      ['danh nhân', 'ngô sĩ liên', 'sử học', 'đại việt sử ký toàn thư', 'tiến sĩ'],
    ),
    knowledge(
      'k_dai_pha_ho_ngo',
      'DAI_PHA',
      'Khái quát Đại phả Họ Ngô Việt Nam qua các thời kỳ',
      'Họ Ngô Việt Nam là một dòng họ lớn có bề dày truyền thống văn hiến và yêu nước, phát tích từ vùng châu thổ sông Hồng và lan tỏa mạnh mẽ vào Thanh Hóa, Nghệ An, Hà Tĩnh, miền Trung và Nam Bộ. Theo Đại phả Họ Ngô Việt Nam, từ thủy tổ Tiền Ngô Vương cùng các danh thần như Ngô Miễn, Ngô Từ, Ngô Sĩ Liên, Ngô Thì Nhậm cho tới các nhà khoa học, văn nghệ sĩ hiện đại, tinh thần hiếu học và đoàn kết dòng tộc luôn được gìn giữ qua nhiều thế hệ.',
      'https://ngotoc.vn/dai-pha',
      ['đại phả', 'gia phả', 'nguồn gốc', 'ngô thì nhậm', 'ngô từ', 'nghệ an', 'truyền thống'],
    ),
    knowledge(
      'k_thong_bao_le_gio',
      'THONG_BAO',
      'Thông báo Hội đồng Họ Ngô Việt Nam về Lễ giỗ Đức Vương Ngô Quyền',
      'Hội đồng Họ Ngô Việt Nam trân trọng thông báo tới các Hội đồng Họ Ngô tỉnh, thành phố và bà con dòng tộc về kế hoạch tổ chức Lễ dâng hương tưởng niệm ngày kỵ Đức Vương Ngô Quyền vào ngày 18 tháng Giêng Âm lịch tại Khu di tích Đường Lâm. Ban tổ chức khuyến khích các chi họ tổ chức đoàn con cháu về nguồn, kết nối giao lưu khuyến học khuyến tài giữa các thế hệ.',
      'https://ngotoc.vn/thong-bao',
      ['thông báo', 'hội đồng', 'lễ giỗ', '18 tháng giêng', 'khuyến học', 'họp họ'],
    ),
  ];
}

/** Tập ID dữ liệu mẫu để tự loại bỏ sạch khi có dữ liệu thật hoặc chạy chế độ nối backend ABP. */
export const SAMPLE_SEED_IDS: Record<Collection, ReadonlySet<string>> = {
  members: new Set(initialMembers().map((x) => x.id)),
  relationships: new Set(initialRelationships().map((x) => x.id)),
  tetSchedules: new Set(initialTetSchedules().map((x) => x.id)),
  supportRequests: new Set(initialSupportRequests().map((x) => x.id)),
  knowledge: new Set(initialNgoTocKnowledge().map((x) => x.id)),
};
