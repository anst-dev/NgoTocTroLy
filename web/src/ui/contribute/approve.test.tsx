/**
 * Test đường dữ liệu Facebook khi Ban trị sự duyệt đóng góp:
 * NEW_MEMBER ghi link (chuẩn hóa https), CORRECTION để trống thì giữ link cũ của người đó.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getContributionStore, submitContribution } from '../../data/contributionStore';
import { emptyDraft, type ContributionKind, type MemberDraft } from '../../domain/contribution';
import { renderTree } from '../tree/testUtils';
import { ContributeScreen } from './ContributeScreen';

/** Thêm 1 đóng góp PENDING vào hàng chờ (store singleton của app) → trả về id. Gói act() để màn hình vẽ lại card. */
const queue = (kind: ContributionKind, draft: Partial<MemberDraft>): string => {
  let id = '';
  act(() => {
    id = submitContribution(getContributionStore(), {
      draft: { ...emptyDraft(), fullName: 'Ngô Gia Bảo', generation: 6, ...draft },
      kind,
      submitterName: 'Cháu Lan',
      submitterContact: '',
      note: '',
    }).id;
  });
  return id;
};

describe('ContributeScreen — duyệt đóng góp có link Facebook', () => {
  it('Form có ô Facebook; ô hiện cảnh báo khi link không phải trang Facebook', () => {
    renderTree(<ContributeScreen />);
    const field = screen.getByTestId('field_facebook');
    fireEvent.change(field, { target: { value: 'https://zalo.me/giabao' } });
    expect(screen.getByTestId('draft_warnings_box')).toHaveTextContent('Link Facebook nên là địa chỉ trang cá nhân');
  });

  it('NEW_MEMBER: link thiếu https:// được chuẩn hóa rồi ghi vào hồ sơ', () => {
    const { controller } = renderTree(<ContributeScreen />, { isAdminOrElder: true });
    const id = queue('NEW_MEMBER', { facebookLink: 'www.facebook.com/giabao' });
    fireEvent.click(screen.getByTestId(`approve_${id}`));
    expect(controller.repo.upsertMember).toHaveBeenCalledWith(
      expect.objectContaining({ fullName: 'Ngô Gia Bảo', facebookLink: 'https://www.facebook.com/giabao' }),
    );
  });

  it('CORRECTION: để trống giữ link cũ; nhập link mới thì ghi đè', () => {
    const { controller } = renderTree(<ContributeScreen />, { isAdminOrElder: true });

    const keepId = queue('CORRECTION', { targetMemberId: 'm_anh_minh' });
    fireEvent.click(screen.getByTestId(`approve_${keepId}`));
    expect(controller.repo.upsertMember).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'm_anh_minh', facebookLink: 'https://www.facebook.com/ngoducminh.it' }),
    );

    const setId = queue('CORRECTION', { targetMemberId: 'm_bac_ca', facebookLink: 'facebook.com/hung.truongtoc' });
    fireEvent.click(screen.getByTestId(`approve_${setId}`));
    expect(controller.repo.upsertMember).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'm_bac_ca', facebookLink: 'https://facebook.com/hung.truongtoc' }),
    );
  });
});
