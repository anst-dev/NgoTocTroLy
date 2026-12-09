/**
 * Hồ sơ & Quản trị Chi họ — port của ui/chat/components/ProfileAdminSheet.kt:
 * trợ năng + quyền Admin, chọn danh tính, quick tools, tài khoản Cloud,
 * trạng thái dữ liệu 2 tầng, cùng mục cài PWA (web thêm).
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  CaseSensitive,
  CheckCircle,
  CircleUserRound,
  Cloud,
  CloudOff,
  CloudUpload,
  Database,
  Download,
  HeartHandshake,
  Inbox,
  ListPlus,
  LogOut,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useApp, useAppState, useDb, usePrefs } from '../../app/context';
import { getContributionStore } from '../../data/contributionStore';
import { isStandalone, useInstallPrompt } from '../../platform/pwa';
import { useStore } from '../../lib/store';
import { Button, InfoRow, Sheet, SwitchRow, TextField } from '../prims';
import s from './profilesheet.module.css';

export function ProfileSheet(): ReactNode {
  const controller = useApp();
  const state = useAppState();
  const prefs = usePrefs();
  const db = useDb();
  const { canInstall, ios, install } = useInstallPrompt();
  // Số bản đóng góp đang chờ Ban trị sự duyệt (hàng chờ cục bộ)
  const contributionsStore = getContributionStore();
  const waitingReview = useStore(contributionsStore, (list) => list.filter((c) => c.status === 'PENDING').length);

  const [showEmailForm, setShowEmailForm] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const auth = state.auth;
  const configured = auth.isFirebaseConfigured;
  const quickPromptAndClose = (query: string): void => {
    controller.setProfileSheetVisible(false);
    controller.askAiFromOtherTab(query);
  };

  return (
    <Sheet
      open={state.showProfileSheet}
      onClose={() => controller.setProfileSheetVisible(false)}
      title="Hồ sơ & Quản trị Chi họ"
      testId="profile_admin_sheet"
    >
      <div className={s.col}>
        {/* Tùy chọn trợ năng & quyền quản trị */}
        <div className={s.group55}>
          <SwitchRow
            checked={prefs.largeTextMode}
            onChange={() => controller.toggleLargeTextMode()}
            icon={<CaseSensitive size={24} strokeWidth={2} style={{ color: 'var(--primary)' }} aria-hidden="true" />}
            title="Cỡ chữ lớn cho người lớn tuổi"
            subtitle="Tăng kích thước chữ toàn ứng dụng (+18%)"
            testId="toggle_large_text_row"
          />
          <div className={s.divider} />
          <SwitchRow
            checked={state.isAdminOrElder}
            onChange={() => controller.toggleAdminOrElder()}
            icon={<ShieldCheck size={24} strokeWidth={2} style={{ color: 'var(--secondary)' }} aria-hidden="true" />}
            title="Quyền Ban trị sự / Bô lão (Admin)"
            subtitle="Xem mục riêng tư Bô lão & duyệt ghi gia phả"
            testId="toggle_admin_mode_row"
          />
        </div>

        {/* Chọn danh tính đang tra cứu để tính vai vế chính xác */}
        <h3 className="t-title-medium">Danh tính thành viên đang tra cứu</h3>
        <div className={s.col8}>
          {db.members
            .filter((m) => !m.isDeceased)
            .slice(0, 5)
            .map((member) => {
              const isSelected = state.activeMember?.id === member.id;
              const meta = [member.aliases[0] ?? null, member.location.trim() !== '' ? member.location : null]
                .filter((part): part is string => part !== null)
                .join(' • ');
              return (
                <button
                  key={member.id}
                  type="button"
                  className={`${s.memberRow}${isSelected ? ` ${s.memberSelected}` : ''}`}
                  data-testid={`select_member_${member.id}`}
                  onClick={() => controller.selectActiveMember(member)}
                >
                  <span className={s.memberTexts}>
                    <span className={`t-title-small ${s.memberName}`}>{`${member.fullName} (Đời ${member.generation})`}</span>
                    <span className={`t-body-small ${s.memberMeta}`}>{meta}</span>
                  </span>
                  {isSelected && <CheckCircle size={22} strokeWidth={2} style={{ color: 'var(--primary)' }} aria-label="Đang chọn" />}
                </button>
              );
            })}
        </div>

        {/* Thao tác nhanh Admin / Human-in-the-Loop */}
        <h3 className="t-title-medium">Thao tác nhanh & Ghi dữ liệu (Cần xác nhận)</h3>
        <div className={s.col8}>
          <Button
            variant="outlined"
            block
            icon={<HeartHandshake size={18} strokeWidth={2} aria-hidden="true" />}
            testId="sheet_view_support_btn"
            style={{ minHeight: 48 }}
            onClick={() => quickPromptAndClose('Xem vòng tròn hỗ trợ')}
          >
            Xem Vòng tròn hỗ trợ chi họ
          </Button>
          <Button
            variant="outlined"
            block
            icon={<ListPlus size={18} strokeWidth={2} aria-hidden="true" />}
            testId="sheet_draft_support_btn"
            style={{ minHeight: 48 }}
            onClick={() => quickPromptAndClose('Tạo yêu cầu hỗ trợ: Kết nối thực tập ngành xây dựng cho cháu Nam')}
          >
            Soạn yêu cầu Vòng tròn hỗ trợ (Xác nhận)
          </Button>
          <Button
            variant="outlined"
            block
            icon={<UserPlus size={18} strokeWidth={2} aria-hidden="true" />}
            testId="sheet_draft_member_btn"
            style={{ minHeight: 48 }}
            onClick={() => quickPromptAndClose('Thêm thành viên: Ngô Gia Bảo, 0912998877')}
          >
            Thêm thành viên gia phả mới (Xác nhận)
          </Button>
          {state.isAdminOrElder && (
            <Button
              variant="outlined"
              block
              icon={<Inbox size={18} strokeWidth={2} aria-hidden="true" />}
              testId="review_contributions_btn"
              style={{ minHeight: 48 }}
              onClick={() => {
                controller.setProfileSheetVisible(false);
                controller.selectTab('CONTRIBUTE');
                controller.notify('Đã mở hàng chờ đóng góp — mời Ban trị sự duyệt giúp.');
              }}
            >
              {`Duyệt đóng góp (${waitingReview} chờ duyệt)`}
            </Button>
          )}
        </div>

        {/* Tài khoản Cloud & Đồng bộ Firebase */}
        <h3 className="t-title-medium">Tài khoản & Đồng bộ Cloud Chi họ</h3>
        <div className={s.group45}>
          {!configured ? (
            <p className={`t-body-small ${s.muted}`} data-testid="auth_local_mode_text">
              Chế độ cục bộ (chưa nạp cấu hình Firebase google-services.json). Dữ liệu vẫn hoạt động bình thường trên máy.
            </p>
          ) : auth.isSignedIn ? (
            <>
              <div className={s.row8}>
                <CircleUserRound size={24} strokeWidth={2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                <div>
                  <p className="t-title-small">{auth.displayName ?? 'Thành viên Họ Ngô'}</p>
                  <p className={`t-body-small ${s.muted}`}>{`${auth.email ?? ''} • Quyền: ${auth.role}`}</p>
                </div>
              </div>
              <div className={s.btnRow}>
                <Button
                  variant="outlined"
                  icon={<CloudUpload size={18} strokeWidth={2} aria-hidden="true" />}
                  testId="auth_sync_cloud_btn"
                  onClick={() => void controller.syncSeedDataToCloud()}
                >
                  Đồng bộ Cloud
                </Button>
                <Button
                  variant="outlined"
                  icon={<LogOut size={18} strokeWidth={2} aria-hidden="true" />}
                  testId="auth_sign_out_btn"
                  onClick={() => void controller.signOutAccount()}
                >
                  Đăng xuất
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className={`t-body-small ${s.muted}`}>
                Đăng nhập bằng Google để đồng bộ gia phả chi họ trực tuyến và sử dụng trợ lý Gemini AI.
              </p>
              <Button block disabled={auth.isBusy} testId="auth_google_btn" onClick={() => void controller.signInWithGoogle()}>
                {auth.isBusy ? 'Đang đăng nhập…' : 'Đăng nhập bằng Google'}
              </Button>
              <button type="button" className={`t-label-large ${s.textBtn}`} data-testid="auth_toggle_email_btn" onClick={() => setShowEmailForm(!showEmailForm)}>
                {showEmailForm ? 'Ẩn đăng nhập Email' : 'Hoặc đăng nhập bằng Email / Mật khẩu'}
              </button>
              {showEmailForm && (
                <div className={s.col8}>
                  <TextField value={nameInput} onChange={setNameInput} label="Họ tên (khi tạo mới)" testId="auth_name_input" />
                  <TextField value={emailInput} onChange={setEmailInput} label="Email" type="email" testId="auth_email_input" />
                  <TextField value={passwordInput} onChange={setPasswordInput} label="Mật khẩu (>= 6 ký tự)" type="password" testId="auth_password_input" />
                  <div className={s.btnRow}>
                    <Button
                      variant="outlined"
                      testId="auth_email_sign_in_btn"
                      onClick={() => void controller.signInWithEmail(emailInput, passwordInput)}
                    >
                      Đăng nhập
                    </Button>
                    <Button testId="auth_email_register_btn" onClick={() => void controller.registerWithEmail(emailInput, passwordInput, nameInput)}>
                      Đăng ký
                    </Button>
                  </div>
                </div>
              )}
              {auth.errorMessage !== null && <p className={`t-body-small ${s.error}`}>{auth.errorMessage}</p>}
            </>
          )}
        </div>

        {/* Trạng thái kiến trúc dữ liệu 2 tầng */}
        <h3 className="t-title-medium">Trạng thái kiến trúc dữ liệu 2 tầng</h3>
        <div className={s.group50}>
          <InfoRow icon={<Database size={20} strokeWidth={2} style={{ color: 'var(--tertiary)' }} aria-hidden="true" />}>
            <span className="t-body-small">
              {configured
                ? `Tầng 1 (Public RAG ngotoc.vn): ${db.knowledge.length} bài • Đồng bộ Cloud Firestore`
                : `Tầng 1 (Public RAG ngotoc.vn): ${db.knowledge.length} bài mẫu • Chờ nối RAG nội bộ`}
            </span>
          </InfoRow>
          <InfoRow icon={<Database size={20} strokeWidth={2} style={{ color: 'var(--primary)' }} aria-hidden="true" />}>
            <span className="t-body-small">
              {configured
                ? `Tầng 2 (Private DB Chi họ): ${db.members.length} hồ sơ (Room + Cloud Firestore)`
                : `Tầng 2 (Private DB Chi họ): ${db.members.length} hồ sơ gia phả (lưu cục bộ trên máy)`}
            </span>
          </InfoRow>
          <InfoRow
            icon={
              state.isCloudGeminiConnected ? (
                <Cloud size={20} strokeWidth={2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              ) : (
                <CloudOff size={20} strokeWidth={2} style={{ color: 'var(--secondary)' }} aria-hidden="true" />
              )
            }
          >
            <span className="t-body-small">
              {state.isCloudGeminiConnected
                ? 'Gemini AI trực tuyến: Đã bật Firebase AI Logic (Gemini 3.8 Flash)'
                : 'Gemini AI trực tuyến: Đang dùng chế độ mẫu (cần bật Firebase AI Logic)'}
            </span>
          </InfoRow>
        </div>

        {/* Cài đặt PWA (web thêm) */}
        {(canInstall || ios || isStandalone()) && (
          <div className={s.group50} data-testid="pwa_section">
            {canInstall && (
              <Button
                block
                icon={<Download size={18} strokeWidth={2} aria-hidden="true" />}
                testId="pwa_install_button"
                onClick={() => void install()}
              >
                Cài đặt ứng dụng trên thiết bị (PWA)
              </Button>
            )}
            {ios && !isStandalone() && (
              <p className={`t-body-small ${s.muted}`} data-testid="pwa_ios_hint">
                Trên iPhone: nhấn Chia sẻ → 'Thêm vào Màn hình chính' để cài.
              </p>
            )}
            {isStandalone() && <p className={`t-body-small ${s.muted}`}>Đang chạy ở chế độ ứng dụng.</p>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
