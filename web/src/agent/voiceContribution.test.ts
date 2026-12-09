/**
 * Test bot phân tích giọng nói đóng góp: bộ quy tắc cục bộ (parseTranscriptToDraft)
 * và đường dẫn Gemini (parseAudioWithGemini) — trả về BẢN NHÁP để người dùng soát.
 */
import { describe, expect, it } from 'vitest';
import { parseAudioWithGemini, parseTranscriptToDraft, type GeminiChatLike } from './voiceContribution';
import { initialMembers } from '../domain/seed';

const members = initialMembers();

describe('parseTranscriptToDraft (bộ quy tắc tiếng Việt cục bộ)', () => {
  it('Nói "thêm cháu … con của Ông Cuội" → tự điền tên/đời/SĐT + gắn nhánh FATHER m_chu_ba', () => {
    const result = parseTranscriptToDraft(
      'Thêm cháu Ngô Gia Bảo con của Ông Cuội đời 6 số điện thoại 0912345678',
      members,
    );
    expect(result.fields.fullName).toBe('Ngô Gia Bảo');
    expect(result.fields.generation).toBe(6);
    expect(result.fields.phone).toBe('0912345678');
    expect(result.fields.relatedMemberId).toBe('m_chu_ba');
    expect(result.fields.relationType).toBe('FATHER');
    expect(result.unresolvedRelationName).toBeNull();
  });

  it('Nói "…vợ của anh Minh, ở Đà Nẵng" → SPOUSE + m_anh_minh + nơi ở', () => {
    const result = parseTranscriptToDraft('Ngô Thị Hồng vợ của anh Minh, ở Đà Nẵng', members);
    expect(result.fields.fullName).toBe('Ngô Thị Hồng');
    expect(result.fields.relationType).toBe('SPOUSE');
    expect(result.fields.relatedMemberId).toBe('m_anh_minh');
    expect(result.fields.location).toBe('Đà Nẵng');
  });

  it('Nói ngày giỗ Âm lịch nhuận → isDeceased + memorial 15/7 nhuận', () => {
    const result = parseTranscriptToDraft('Cụ Ngô Văn Tài ngày giỗ 15 tháng 7 nhuận đã khuất', members);
    expect(result.fields.fullName).toBe('Ngô Văn Tài');
    expect(result.fields.isDeceased).toBe(true);
    expect(result.fields.memorial).toEqual({ lunarDay: 15, lunarMonth: 7, isLeapMonth: true });
  });

  it('Không nhắc quan hệ → không gắn nhánh, không hỏi lại', () => {
    const result = parseTranscriptToDraft('Ngô Văn Bình đời 5 ở Hà Đông', members);
    expect(result.fields.relatedMemberId).toBeUndefined();
    expect(result.unresolvedRelationName).toBeNull();
  });

  it('Quan hệ không khớp ai trong gia phả → giữ tên chưa rõ để hỏi lại', () => {
    const result = parseTranscriptToDraft('Ngô Gia Hân con của bác Tám đời 7', members);
    expect(result.fields.relationType).toBe('FATHER');
    expect(result.fields.relatedMemberId).toBeUndefined();
    expect(result.unresolvedRelationName).toBe('Tám');
  });

  it('Nói nghề nghiệp → occupation có chứa "kế toán"', () => {
    const result = parseTranscriptToDraft('làm kế toán tại Quận 3', members);
    expect(result.fields.occupation).toContain('kế toán');
  });
});

describe('parseAudioWithGemini (đường dẫn Cloud)', () => {
  it('Gemini trả JSON hợp lệ → ánh xạ đủ trường + memorial + quan hệ dạng query:<tên>', async () => {
    const json = JSON.stringify({
      fullName: 'Ngô Gia Bảo',
      aliases: ['Bé Bảo'],
      generation: 6,
      phone: '0912345678',
      location: 'Hàm Thuận Bắc, Bình Thuận',
      occupation: null,
      isDeceased: true,
      lunarDay: 15,
      lunarMonth: 7,
      isLeapMonth: true,
      relationQuery: 'Chú Ba Ngô Văn An',
      relationType: 'FATHER',
      note: 'Con cháu nói chuyện với bác Hòa',
    });
    const chatFactory = async (): Promise<GeminiChatLike> => ({
      sendMessage: async () => ({ text: `Đây là kết quả: ${json}` }),
    });
    const result = await parseAudioWithGemini({ blob: new Blob(['fake-audio-bytes']), durationMillis: 1200, mimeType: 'audio/webm', sizeBytes: 16 }, chatFactory);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fields.fullName).toBe('Ngô Gia Bảo');
    expect(result.value.fields.aliases).toEqual(['Bé Bảo']);
    expect(result.value.fields.generation).toBe(6);
    expect(result.value.fields.phone).toBe('0912345678');
    expect(result.value.fields.isDeceased).toBe(true);
    expect(result.value.fields.memorial).toEqual({ lunarDay: 15, lunarMonth: 7, isLeapMonth: true });
    expect(result.value.fields.relatedMemberId).toBe('query:Chú Ba Ngô Văn An');
    expect(result.value.unresolvedRelationName).toBe('Chú Ba Ngô Văn An');
    expect(result.value.transcript).toBe('Con cháu nói chuyện với bác Hòa');
  });

  it('Gemini trả văn bản không có JSON → thất bại (bot rót về bộ quy tắc cục bộ)', async () => {
    const chatFactory = async (): Promise<GeminiChatLike> => ({
      sendMessage: async () => ({ text: 'Xin lỗi, tôi nghe không rõ đoạn ghi âm này.' }),
    });
    const result = await parseAudioWithGemini({ blob: new Blob(['fake-audio-bytes']), durationMillis: 1200, mimeType: 'audio/webm', sizeBytes: 16 }, chatFactory);
    expect(result.ok).toBe(false);
  });
});
