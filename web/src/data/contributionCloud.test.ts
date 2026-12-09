/**
 * Test đồng bộ hàng chờ đóng góp lên Cloud: mapper round-trip contribution, doc lỗi → null,
 * và quy tắc gộp mergeContributionLists (cloud thắng trùng id, bản cục bộ cloud chưa có thì giữ).
 */
import { describe, expect, it } from 'vitest';
import { emptyDraft, type Contribution } from '../domain/contribution';
import {
  contributionToMap,
  docToContribution,
  mergeContributionLists,
  CONTRIBUTIONS_COLLECTION,
} from './contributionCloud';

const makeContribution = (over: Partial<Contribution> = {}): Contribution => ({
  id: 'ctb_rt',
  kind: 'NEW_MEMBER',
  status: 'PENDING',
  draft: {
    ...emptyDraft(),
    fullName: 'Ngô Gia Bảo',
    aliases: ['Bé Bảo'],
    generation: 6,
    phone: '0912345678',
    facebookLink: 'https://www.facebook.com/giabao',
    location: 'Hàm Thuận Bắc, Bình Thuận',
    occupation: 'Học sinh',
    mentorTags: [],
    isMentorAvailable: false,
    avatarUrl: 'data:image/jpeg;base64,abc',
    isDeceased: true,
    memorial: { lunarDay: 15, lunarMonth: 7, isLeapMonth: true, graveLat: 21.0285, graveLng: 105.8542, biography: 'Cháu của bác Hòa' },
    relatedMemberId: 'm_chu_ba',
    relationType: 'FATHER',
    targetMemberId: null,
  },
  submitterName: 'Cháu Lan',
  submitterContact: '0977223344',
  note: 'Gắn nhánh giúp cháu ạ',
  createdAtMillis: 1_700_000_000_000,
  reviewedAtMillis: null,
  reviewNote: '',
  ...over,
});

describe('contributionToMap / docToContribution', () => {
  it('round-trip đầy đủ (draft có memorial + relation + avatar) → doc → contribution bằng nhau', () => {
    const c = makeContribution();
    expect(docToContribution(c.id, contributionToMap(c, 'uid_1'))).toEqual(c);

    const correction = makeContribution({
      id: 'ctb_fix',
      kind: 'CORRECTION',
      status: 'APPROVED',
      reviewedAtMillis: 1_700_000_999_000,
      reviewNote: 'Đã ghi vào gia phả.',
      draft: { ...emptyDraft(), fullName: 'Ngô Văn An', facebookLink: '', avatarUrl: '', relatedMemberId: null, relationType: null, targetMemberId: 'm_chu_ba' },
    });
    expect(docToContribution(correction.id, contributionToMap(correction, 'uid_2'))).toEqual(correction);
  });

  it('doc Cloud gửi lên có facebook_link; doc cũ chưa có trường → facebookLink ""', () => {
    expect(contributionToMap(makeContribution(), 'uid_1')['draft']).toMatchObject({
      phone: '0912345678',
      facebook_link: 'https://www.facebook.com/giabao',
    });
    const legacy = docToContribution('ctb_old', {
      kind: 'CORRECTION',
      draft: { full_name: 'Ngô Văn An', phone: '0912345603', target_member_id: 'm_chu_ba' },
    });
    expect(legacy?.draft.facebookLink).toBe('');
  });

  it('thiếu trường bắt buộc (kind / draft / draft.full_name) hoặc data undefined → null', () => {
    const c = makeContribution();
    expect(docToContribution(c.id, contributionToMap(c, 'uid_1'))).not.toBeNull();
    expect(docToContribution('ctb_x', undefined)).toBeNull();
    expect(docToContribution('ctb_x', { status: 'PENDING' })).toBeNull(); // thiếu kind
    expect(docToContribution('ctb_x', { kind: 'NEW_MEMBER' })).toBeNull(); // thiếu draft
    expect(docToContribution('ctb_x', { kind: 'NEW_MEMBER', draft: { generation: 3 } })).toBeNull(); // thiếu full_name
    expect(docToContribution('ctb_x', { kind: 'SAI', draft: { full_name: 'Ngô A' } })).toBeNull(); // kind sai enum
  });

  it('collection đúng tên "contributions" và author_uid nằm trong payload', () => {
    expect(CONTRIBUTIONS_COLLECTION).toBe('contributions');
    expect(contributionToMap(makeContribution(), 'uid_9')['author_uid']).toBe('uid_9');
  });
});

describe('mergeContributionLists', () => {
  it('cloud thắng khi trùng id; bản cục bộ cloud chưa có thì giữ; sắp mới nhất lên đầu', () => {
    const localA = makeContribution({ id: 'ctb_a', status: 'PENDING', createdAtMillis: 1_700_000_100_000 });
    const localOffline = makeContribution({ id: 'ctb_offline', status: 'PENDING', createdAtMillis: 1_700_000_500_000 });
    const remoteA = makeContribution({ id: 'ctb_a', status: 'APPROVED', reviewedAtMillis: 1, createdAtMillis: 1_700_000_100_000 });
    const remoteB = makeContribution({ id: 'ctb_b', submitterName: 'Chú Hòa', createdAtMillis: 1_700_000_900_000 });

    const merged = mergeContributionLists([localOffline, localA], [remoteA, remoteB]);
    expect(merged.map((c) => c.id)).toEqual(['ctb_b', 'ctb_offline', 'ctb_a']);
    expect(merged.find((c) => c.id === 'ctb_a')?.status).toBe('APPROVED'); // cloud thắng
    expect(merged.find((c) => c.id === 'ctb_offline')?.status).toBe('PENDING'); // cục bộ giữ
  });

  it('remote rỗng → giữ nguyên cục bộ; local rỗng → nhận hết cloud', () => {
    const local = [makeContribution({ id: 'ctb_a' })];
    expect(mergeContributionLists(local, [])).toEqual(local);
    const remote = [makeContribution({ id: 'ctb_x', createdAtMillis: 5 }), makeContribution({ id: 'ctb_y', createdAtMillis: 9 })];
    expect(mergeContributionLists([], remote).map((c) => c.id)).toEqual(['ctb_y', 'ctb_x']);
  });
});
