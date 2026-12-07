/**
 * Tab "Đóng góp" — bot giúp người thân gửi thông tin dòng họ từ điện thoại/iPad/desktop:
 * phỏng vấn bằng giọng nói (NÓI → TỰ ĐIỀN FORM → người dùng soát rồi bấm gửi),
 * form đơn giản có kiểm chuẩn trực tiếp, hàng chờ PENDING cho Ban trị sự duyệt.
 * Không bao giờ tự ghi thẳng gia phả — duyệt mới ghi (qua repo.upsertMember).
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { MapPin, Mic, Share2, Square, X } from 'lucide-react';
import type { Contribution, ContributionKind, MemberDraft } from '../../domain/contribution';
import { draftSummaryLines, emptyDraft, hasBlockingErrors, normalizeDraft, validateDraft } from '../../domain/contribution';
import { findMatchingMembers } from '../../domain/kinship';
import type { Member, MemorialInfo, Relationship } from '../../domain/types';
import { useApp, useAppState, useDb } from '../../app/context';
import type { SpeechRecognizer, VoiceRecorder } from '../../app/contracts';
import { getContributionStore, setContributionStatus, submitContribution } from '../../data/contributionStore';
import { createStandaloneVoiceChatFactory } from '../../agent/geminiRepository';
import { parseAudioWithGemini, parseTranscriptToDraft, type ParsedContribution } from '../../agent/voiceContribution';
import { createRecorder } from '../../platform/recorder';
import { createSpeechRecognizer as createSpeechRecognizerPlatform } from '../../platform/speechRecognition';
import { openGoogleMaps, shareToZaloOrChooser } from '../../platform/intents';
import { isStandalone, useInstallPrompt } from '../../platform/pwa';
import { useStore } from '../../lib/store';
import { facebookProfileUrl, uid } from '../../lib/utils';
import {
  applyAnswerToDraft,
  confirmationVi,
  INTERVIEW_DONE_LINE,
  INTERVIEW_STEPS,
  REPEAT_QUESTION_LINE,
  STEP_LABEL,
} from './interview';
import { Badge, Button, FilterChip, SectionHeader, SwitchRow, TextField } from '../prims';
import s from './contribute.module.css';

const KIND_LABEL: Record<ContributionKind, string> = { NEW_MEMBER: 'Người mới', CORRECTION: 'Chỉnh sửa' };
const CONTRIBUTOR_KEY = 'ngotoc.contributor.v1';

/** Thông tin người đóng góp lưu máy để lần sau tự điền. */
function loadContributor(): { name: string; contact: string } {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CONTRIBUTOR_KEY) ?? 'null');
    if (parsed !== null && typeof parsed === 'object') {
      const p = parsed as { name?: unknown; contact?: unknown };
      return { name: typeof p.name === 'string' ? p.name : '', contact: typeof p.contact === 'string' ? p.contact : '' };
    }
  } catch {
    // Dữ liệu hỏng → bỏ qua
  }
  return { name: '', contact: '' };
}

function saveContributor(name: string, contact: string): void {
  try {
    localStorage.setItem(CONTRIBUTOR_KEY, JSON.stringify({ name, contact }));
  } catch {
    // Ignored
  }
}

/** Dựng MemorialInfo từ bản nháp (chỉ khi đã khuất + đủ ngày/tháng ÂL). */
function memorialFromDraft(d: MemberDraft): MemorialInfo | null {
  if (!d.isDeceased || d.memorial.lunarDay === null || d.memorial.lunarMonth === null) return null;
  return {
    lunarDay: d.memorial.lunarDay,
    lunarMonth: d.memorial.lunarMonth,
    isLeapMonth: d.memorial.isLeapMonth,
    graveLat: d.memorial.graveLat,
    graveLng: d.memorial.graveLng,
    biography: d.memorial.biography,
  };
}

const two = (n: number): string => String(n).padStart(2, '0');
const formatMillis = (ms: number): string => {
  const date = new Date(ms);
  return `${two(date.getDate())}/${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(date.getMinutes())}`;
};
const parseNumberOrNull = (v: string): number | null => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
};

type VoicePhase = 'idle' | 'listening' | 'processing';

/** Theo dõi navigator.onLine cho offline-first (bắn lại khi online/offline đổi). */
const subscribeOnline = (cb: () => void): (() => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

/** Nén ảnh chân dung qua canvas: max 512px JPEG 0.8; quá 200KB → hạ 384px/0.6. Trả dataURL. */
async function compressAvatar(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được ảnh'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Ảnh không mở được'));
    el.src = dataUrl;
  });
  const draw = (maxSide: number, quality: number): string => {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('Thiếu Canvas 2D');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  };
  let out = draw(512, 0.8);
  const approxBytes = (raw: string): number => Math.max(0, Math.round(((raw.length - raw.indexOf(',') - 1) * 3) / 4));
  if (approxBytes(out) > 200 * 1024) out = draw(384, 0.6);
  return out;
}

export function ContributeScreen(): ReactNode {
  const controller = useApp();
  const state = useAppState();
  const db = useDb();
  const members = db.members;

  const contributionStore = getContributionStore();
  const contributions = useStore(contributionStore, (l) => l);
  const pending = useMemo(() => contributions.filter((c) => c.status === 'PENDING'), [contributions]);

  const [kind, setKind] = useState<ContributionKind>('NEW_MEMBER');
  const [draft, setDraft] = useState<MemberDraft>(emptyDraft);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [heard, setHeard] = useState<string | null>(null);
  const [unresolvedName, setUnresolvedName] = useState<string | null>(null);
  const [geoText, setGeoText] = useState<string | null>(null);
  const [relationQuery, setRelationQuery] = useState('');
  const [relationResults, setRelationResults] = useState<Member[]>([]);
  const [correctionQuery, setCorrectionQuery] = useState('');
  const [correctionResults, setCorrectionResults] = useState<Member[]>([]);
  const [submitterName, setSubmitterName] = useState(() => loadContributor().name);
  const [submitterContact, setSubmitterContact] = useState(() => loadContributor().contact);
  const [note, setNote] = useState('');

  // W9 — chế độ phỏng vấn từng bước cho người lớn tuổi
  const [interviewOn, setInterviewOn] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  // W9 — ảnh chân dung kèm đóng góp
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  // W9 — link mời ?invite=<tên> (tối đa 40 ký tự)
  const [inviteName] = useState<string | null>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('invite');
      if (raw === null || raw.trim() === '') return null;
      try {
        return decodeURIComponent(raw).slice(0, 40);
      } catch {
        return raw.slice(0, 40); // URLSearchParams đã decode sẵn
      }
    } catch {
      return null;
    }
  });
  // W9 — offline-first: cảnh báo khi mất mạng + tự đẩy hàng chờ khi có mạng lại
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const wasOnlineRef = useRef(true);

  // Recorder/recognizer tạo MỘT lần cho cả phiên (đỡ xin quyền lại)
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const recognizerRef = useRef<SpeechRecognizer | null>(null);
  const voiceChatFactoryRef = useRef<ReturnType<typeof createStandaloneVoiceChatFactory> | null>(null);
  const speechAvailable = useMemo(() => createSpeechRecognizerPlatform().isAvailable, []);
  const { canInstall, ios, install } = useInstallPrompt();

  const canPushCloud = controller.cloud.isConfigured && state.auth.isSignedIn;

  // Online trở lại → đẩy toàn bộ PENDING lên Cloud (setDoc merge idempotent, lỗi im lặng)
  useEffect(() => {
    if (wasOnlineRef.current === online) return;
    wasOnlineRef.current = online;
    if (!online || !canPushCloud) return;
    const waiting = contributions.filter((c) => c.status === 'PENDING');
    for (const c of waiting) controller.cloud.onLocalWrite('contributions', c.id);
    if (waiting.length > 0) controller.notify(`Đã đồng bộ ${waiting.length} đóng góp khi có mạng lại.`);
  }, [online, contributions, canPushCloud, controller]);

  // Kiểm chuẩn trực tiếp — lỗi chặn gửi, cảnh báo không chặn
  const issues = useMemo(() => validateDraft(draft, members, kind), [draft, members, kind]);
  const blocking = hasBlockingErrors(issues);
  const similarMembers = useMemo(
    () => (draft.fullName.trim().length >= 2 && !blocking ? findMatchingMembers(draft.fullName, members).slice(0, 3) : []),
    [draft.fullName, members, blocking],
  );
  const unresolvedSuggestions = useMemo(
    () => (unresolvedName !== null ? findMatchingMembers(unresolvedName, members).slice(0, 3) : []),
    [unresolvedName, members],
  );

  // ───────────────── Giọng nói: merge kết quả phân tích vào form ─────────────────
  const applyParsed = (parsed: ParsedContribution): void => {
    const fields = parsed.fields;
    // relatedMemberId dạng `query:<tên>` (từ Gemini) hoặc tên chưa rõ → thử khớp gia phả 1 lần
    let relatedId = fields.relatedMemberId ?? null;
    let unresolved = parsed.unresolvedRelationName;
    if (relatedId !== null && relatedId.startsWith('query:')) {
      const hit = findMatchingMembers(relatedId.slice('query:'.length), members)[0];
      if (hit !== undefined) relatedId = hit.id;
      else {
        unresolved = relatedId.slice('query:'.length);
        relatedId = null;
      }
    } else if (relatedId === null && unresolved !== null) {
      const hit = findMatchingMembers(unresolved, members)[0];
      if (hit !== undefined) {
        relatedId = hit.id;
        unresolved = null;
      }
    } else if (relatedId !== null) {
      unresolved = null;
    }
    setHeard(parsed.transcript);
    if (unresolved !== null) {
      setUnresolvedName(unresolved);
      setRelationQuery(unresolved); // prefill ô tìm quan hệ để chọn lại
      setRelationResults(findMatchingMembers(unresolved, members).slice(0, 3));
    } else {
      setUnresolvedName(null);
    }
    // Chỉ đè những trường bot parse được
    setDraft((d) => ({
      ...d,
      fullName: fields.fullName ?? d.fullName,
      aliases: fields.aliases ?? d.aliases,
      generation: fields.generation ?? d.generation,
      phone: fields.phone ?? d.phone,
      location: fields.location ?? d.location,
      occupation: fields.occupation ?? d.occupation,
      isDeceased: fields.isDeceased ?? d.isDeceased,
      relatedMemberId: relatedId ?? d.relatedMemberId,
      relationType: fields.relationType ?? d.relationType,
      memorial: { ...d.memorial, ...(fields.memorial ?? {}) },
    }));
  };

  const startListening = async (): Promise<void> => {
    const recorder = (recorderRef.current ??= createRecorder());
    const started = await recorder.startRecording();
    if (!started) {
      controller.notify('Chưa mở được micro — kiểm tra quyền truy cập, hoặc gõ vào form bên dưới ạ.');
      return;
    }
    (recognizerRef.current ??= createSpeechRecognizerPlatform()).begin();
    setVoicePhase('listening');
  };

  const stopAndParse = async (): Promise<void> => {
    const recorder = recorderRef.current;
    if (recorder === null) return;
    setVoicePhase('processing');
    const recorded = await recorder.stopRecording();
    const transcript = recognizerRef.current !== null ? await recognizerRef.current.finish() : '';
    // Đã nối Gemini Cloud → gửi thẳng tệp ghi âm; thất bại thì rót về bộ quy tắc cục bộ
    if (state.isCloudGeminiConnected && recorded !== null) {
      const factory = (voiceChatFactoryRef.current ??= createStandaloneVoiceChatFactory());
      const gemini = await parseAudioWithGemini(recorded, factory);
      if (gemini.ok) {
        applyParsed(gemini.value);
        setVoicePhase('idle');
        return;
      }
    }
    if (transcript !== '') {
      applyParsed(parseTranscriptToDraft(transcript, members));
      setVoicePhase('idle');
      return;
    }
    setVoicePhase('idle');
    controller.notify('Trình duyệt không nghe được — hãy gõ vào form bên dưới, vẫn gửi được bình thường.');
  };

  const onMicClick = (): void => {
    if (voicePhase === 'processing') return;
    if (voicePhase === 'listening') {
      void (interviewOn ? finishInterviewRound() : stopAndParse());
    } else {
      void (interviewOn ? startInterviewRound() : startListening());
    }
  };

  // ───────────────── Phỏng vấn từng bước (TTS đọc câu hỏi + xác nhận) ─────────────────
  const startInterviewRound = async (): Promise<void> => {
    const rec = (recognizerRef.current ??= createSpeechRecognizerPlatform());
    if (!rec.isAvailable) {
      setInterviewOn(false);
      controller.notify('Thiết bị chưa hỗ trợ nhận dạng giọng nói — mời gõ câu trả lời vào form bên dưới ạ.');
      return;
    }
    rec.begin(); // mỗi vòng chỉ nghe MỘT câu trả lời (không ghi âm gửi Gemini)
    setVoicePhase('listening');
  };

  const finishInterviewRound = async (): Promise<void> => {
    const rec = recognizerRef.current;
    if (rec === null) return;
    setVoicePhase('processing');
    const transcript = await rec.finish();
    setVoicePhase('idle');
    const step = INTERVIEW_STEPS[Math.min(stepIndex, INTERVIEW_STEPS.length - 1)];
    const { patch, done } = applyAnswerToDraft(step, transcript, members);
    setHeard(done && transcript !== '' ? transcript : null);
    if (Object.keys(patch).length > 0) {
      setDraft((d) => ({ ...d, ...patch, memorial: { ...d.memorial, ...(patch.memorial ?? {}) } }));
    }
    const prefix = !done
      ? `${REPEAT_QUESTION_LINE} `
      : Object.keys(patch).length > 0
        ? `${confirmationVi(step, patch)} `
        : 'Vâng ạ. ';
    const nextIndex = done ? stepIndex + 1 : stepIndex;
    if (nextIndex >= INTERVIEW_STEPS.length) {
      setInterviewOn(false);
      setStepIndex(0);
      controller.tts.speak(`${prefix}${INTERVIEW_DONE_LINE}`, 'interview');
    } else {
      setStepIndex(nextIndex);
      controller.tts.speak(`${prefix}${INTERVIEW_STEPS[nextIndex].questionVi}`, 'interview');
    }
  };

  const stopInterviewNow = (): void => {
    recognizerRef.current?.cancel();
    controller.tts.stop();
    setInterviewOn(false);
    setStepIndex(0);
    setVoicePhase('idle');
  };

  const onInterviewToggle = (next: boolean): void => {
    if (next) {
      setInterviewOn(true);
      setStepIndex(0);
      controller.tts.speak(INTERVIEW_STEPS[0].questionVi, 'interview');
    } else {
      stopInterviewNow();
    }
  };

  // ───────────────── Ảnh chân dung kèm đóng góp ─────────────────
  const onAvatarFile = (ev: ChangeEvent<HTMLInputElement>): void => {
    const file = ev.target.files?.[0];
    ev.target.value = ''; // chọn lại cùng một file vẫn bắn change
    if (file === undefined) return;
    void compressAvatar(file)
      .then((dataUrl) => setDraft((d) => ({ ...d, avatarUrl: dataUrl })))
      .catch(() => controller.notify('Không đọc được ảnh này — mời chọn ảnh khác giúp ạ.'));
  };

  // ───────────────── Link mời chia sẻ ─────────────────
  const onInviteShare = (): void => {
    void shareToZaloOrChooser(`Mời bạn cùng bổ sung Gia phả Họ Ngô: ${window.location.origin}${window.location.pathname}#/contribute`);
  };

  // ───────────────── Gắn nhánh quan hệ & người cần chỉnh sửa ─────────────────
  const chooseRelationTarget = (member: Member): void => {
    setUnresolvedName(null);
    setDraft((d) => ({ ...d, relatedMemberId: member.id, relationType: d.relationType ?? 'FATHER' }));
  };

  const onRelationQuery = (q: string): void => {
    setRelationQuery(q);
    const clean = q.trim();
    setRelationResults(clean.length >= 2 ? findMatchingMembers(clean, members).slice(0, 5) : []);
  };

  const onCorrectionQuery = (q: string): void => {
    setCorrectionQuery(q);
    const clean = q.trim();
    setCorrectionResults(clean.length >= 2 ? findMatchingMembers(clean, members).slice(0, 5) : []);
  };

  const switchToCorrection = (member: Member): void => {
    setKind('CORRECTION');
    setCorrectionQuery(member.fullName);
    setDraft((d) => ({ ...d, targetMemberId: member.id }));
  };

  // ───────────────── Định vị mộ phần ─────────────────
  const locateGrave = (): void => {
    const geo = (navigator as { geolocation?: Geolocation }).geolocation;
    if (geo === undefined) {
      controller.notify('Thiết bị chưa hỗ trợ định vị — bác/cô/chú có thể ghi chú vị trí mộ phần giúp ạ.');
      return;
    }
    geo.getCurrentPosition(
      (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lng = parseFloat(pos.coords.longitude.toFixed(6));
        setDraft((d) => ({ ...d, memorial: { ...d.memorial, graveLat: lat, graveLng: lng } }));
        const fmt = (v: number): string => v.toFixed(5).replace('.', ',');
        setGeoText(`Đã định vị: ${fmt(lat)} · ${fmt(lng)}`);
      },
      () => controller.notify('Chưa lấy được vị trí mộ phần — bác/cô/chú thử lại khi tín hiệu tốt giúp ạ.'),
      { timeout: 8000 },
    );
  };

  // ───────────────── Gửi vào hàng chờ ─────────────────
  const onSubmit = (): void => {
    if (blocking || submitterName.trim() === '') return;
    const submitted = submitContribution(contributionStore, {
      draft: normalizeDraft(draft),
      kind,
      submitterName,
      submitterContact,
      note,
    });
    saveContributor(submitterName.trim(), submitterContact.trim());
    if (canPushCloud) controller.cloud.onLocalWrite('contributions', submitted.id);
    controller.notify(online ? 'Đã gửi! Ban trị sự sẽ duyệt sớm.' : 'Đã gửi! Ban trị sự sẽ duyệt sớm. (ngoại tuyến — sẽ tự đồng bộ)');
    // Reset form nhưng giữ người đóng góp + loại đóng góp
    setDraft(emptyDraft());
    setHeard(null);
    setUnresolvedName(null);
    setRelationQuery('');
    setRelationResults([]);
    setCorrectionQuery('');
    setCorrectionResults([]);
    setGeoText(null);
    setNote('');
  };

  // ───────────────── Ban trị sự duyệt / từ chối ─────────────────
  const approveContribution = (c: Contribution): void => {
    const d = c.draft;
    if (c.kind === 'NEW_MEMBER') {
      const memberId = `m_${uid().slice(0, 8)}`;
      const member: Member = {
        id: memberId,
        fullName: d.fullName,
        aliases: d.aliases,
        generation: d.generation ?? 1,
        isDeceased: d.isDeceased,
        avatarUrl: d.avatarUrl,
        phone: d.phone,
        zaloLink: d.phone !== '' ? `https://zalo.me/${d.phone}` : '',
        facebookLink: facebookProfileUrl(d.facebookLink) ?? '',
        location: d.location,
        occupation: d.occupation,
        mentorTags: d.mentorTags,
        isMentorAvailable: d.isMentorAvailable,
        memorialInfo: memorialFromDraft(d),
      };
      controller.repo.upsertMember(member);
      controller.cloud.onLocalWrite('members', member.id);
      if (d.relatedMemberId !== null && d.relationType !== null) {
        // Quan hệ nhìn từ người mới về người có sẵn; CHILD thì đảo chiều con → bố/mẹ
        const isChild = d.relationType === 'CHILD';
        const rel: Relationship = {
          id: `r_${uid().slice(0, 8)}`,
          fromMemberId: isChild ? d.relatedMemberId : member.id,
          toMemberId: isChild ? member.id : d.relatedMemberId,
          relationType: d.relationType,
        };
        controller.repo.upsertRelationship(rel);
        controller.cloud.onLocalWrite('relationships', rel.id);
      }
    } else {
      const target = members.find((m) => m.id === d.targetMemberId);
      if (target === undefined) {
        controller.notify('Không tìm thấy người cần chỉnh sửa trong gia phả — mời kiểm tra lại.');
        return;
      }
      const merged: Member = {
        ...target,
        fullName: d.fullName.trim() !== '' ? d.fullName : target.fullName,
        aliases: d.aliases.length > 0 ? d.aliases : target.aliases,
        generation: d.generation ?? target.generation,
        phone: d.phone !== '' ? d.phone : target.phone,
        zaloLink: d.phone !== '' ? `https://zalo.me/${d.phone}` : target.zaloLink,
        // Bản sửa để trống (hoặc link không nhận ra) thì giữ link cũ
        facebookLink: facebookProfileUrl(d.facebookLink) ?? (target.facebookLink ?? ''),
        location: d.location !== '' ? d.location : target.location,
        occupation: d.occupation !== '' ? d.occupation : target.occupation,
        mentorTags: d.isMentorAvailable && d.mentorTags.length > 0 ? d.mentorTags : target.mentorTags,
        isMentorAvailable: d.isMentorAvailable || target.isMentorAvailable,
        avatarUrl: d.avatarUrl !== '' ? d.avatarUrl : target.avatarUrl,
        memorialInfo: memorialFromDraft(d) ?? target.memorialInfo,
      };
      controller.repo.upsertMember(merged);
      controller.cloud.onLocalWrite('members', merged.id);
    }
    const updated = setContributionStatus(contributionStore, c.id, 'APPROVED', 'Đã ghi vào gia phả.');
    if (updated !== null && canPushCloud) controller.cloud.onLocalWrite('contributions', updated.id);
    controller.notify(`Đã duyệt và ghi vào gia phả: ${d.fullName}.`);
  };

  const rejectContribution = (c: Contribution): void => {
    const updated = setContributionStatus(
      contributionStore,
      c.id,
      'REJECTED',
      'Ban trị sự đã từ chối — mời gửi lại thông tin đầy đủ hơn.',
    );
    if (updated !== null && canPushCloud) controller.cloud.onLocalWrite('contributions', updated.id);
    controller.notify('Đã từ chối đóng góp.');
  };

  // ───────────────── Render ─────────────────
  const currentStep = INTERVIEW_STEPS[Math.min(stepIndex, INTERVIEW_STEPS.length - 1)];
  const voiceStatus =
    voicePhase === 'listening'
      ? interviewOn
        ? 'Đang nghe câu trả lời — bác/cô/chú nói chậm và rõ giúp cháu ạ.'
        : 'Đang nghe… nói rõ: tên, đời thứ, con của ai, số điện thoại, nơi ở'
      : voicePhase === 'processing'
        ? 'Đang phân tích lời nói…'
        : interviewOn
          ? currentStep.questionVi
          : 'Bấm mic rồi nói một câu hoàn chỉnh — bot sẽ tự điền form giúp bác/cô/chú.';
  const graveLat = draft.memorial.graveLat;
  const graveLng = draft.memorial.graveLng;

  return (
    <div className={s.screen}>
      <div className={s.scroll}>
        {!online && (
          <div className={s.offlineChip} data-testid="offline_banner" role="status">
            <span className="t-body-small">Ngoại tuyến — đóng góp vẫn được lưu và tự đồng bộ khi có mạng.</span>
          </div>
        )}
        {inviteName !== null && (
          <div className={s.inviteBanner} data-testid="invite_banner">
            <span className="t-body-medium">{`💌 ${inviteName} mời bạn cùng bổ sung gia phả!`}</span>
          </div>
        )}
        <header>
          <h2 className={`t-headline-small ${s.headerTitle}`} data-testid="contribute_title">
            Đóng góp cho Gia phả Họ Ngô
          </h2>
          <p className={`t-body-medium ${s.headerIntro}`}>
            Người thân ở xa cũng có thể bổ sung gia phả — nói hoặc gõ, Ban trị sự sẽ duyệt trước khi ghi vào sổ chuẩn.
          </p>
        </header>

        {/* Thẻ giọng nói — nổi bật nhất */}
        <section className={s.voiceCard}>
          <button
            type="button"
            className={`${s.micButton}${voicePhase === 'listening' ? ` ${s.micListening}` : ''}`}
            data-testid="voice_mic_button"
            aria-label={voicePhase === 'listening' ? 'Bấm lần nữa để dừng ghi âm' : 'Bấm để nói thông tin thành viên cần đóng góp'}
            disabled={voicePhase === 'processing'}
            onClick={onMicClick}
          >
            {voicePhase === 'listening' ? <Square size={30} strokeWidth={2} aria-hidden="true" /> : <Mic size={30} strokeWidth={2} aria-hidden="true" />}
          </button>
          <p className={`t-body-small ${s.statusText}`} data-testid="voice_status_text">
            {voiceStatus}
          </p>
          {heard !== null && (
            <div className={s.transcriptRow}>
              <span className={`t-body-small ${s.transcriptText}`}>{`Đã nghe: "${heard}"`}</span>
              <Badge tone="primary">Đã điền sẵn — hãy kiểm tra</Badge>
            </div>
          )}
          {unresolvedName !== null && (
            <div className={s.relBlock} data-testid="unresolved_relation_box">
              <span className="t-body-small">Ý bạn là ai trong:</span>
              <div className={s.chipRow}>
                {unresolvedSuggestions.map((m) => (
                  <FilterChip key={m.id} testId={`unresolved_suggestion_${m.id}`} onClick={() => chooseRelationTarget(m)}>
                    {`${m.fullName} (Đời ${m.generation})`}
                  </FilterChip>
                ))}
              </div>
            </div>
          )}
          {speechAvailable ? (
            <div className={s.fullWidth}>
              <SwitchRow
                checked={interviewOn}
                onChange={onInterviewToggle}
                title="Hỏi từng bước (cho người lớn tuổi)"
                subtitle="Bot hỏi từng thông tin một và đọc to câu trả lời để bác/cô/chú soát"
                testId="interview_mode_toggle"
              />
              {interviewOn && (
                <div className={s.interviewBar}>
                  <p className={`t-label-large ${s.interviewStep}`} data-testid="interview_progress">
                    {`Bước ${stepIndex + 1}/${INTERVIEW_STEPS.length}: ${STEP_LABEL[currentStep.field]}`}
                  </p>
                  <button type="button" className={`t-label-medium ${s.interviewEnd}`} data-testid="end_interview_btn" onClick={stopInterviewNow}>
                    Kết thúc phỏng vấn
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className={`t-body-small ${s.pwaHint}`}>Thiết bị này chưa hỗ trợ phỏng vấn từng bước bằng giọng nói.</p>
          )}
          {(canInstall || (ios && !isStandalone())) && (
            <div className={s.pwaSlot} data-testid="pwa_install_slot">
              <span className={`t-body-small ${s.pwaHint}`}>Cài app cho nhanh:</span>
              {canInstall ? (
                <Button variant="text" testId="pwa_install_btn" onClick={() => void install()}>
                  Cài ứng dụng
                </Button>
              ) : (
                <span className={`t-body-small ${s.pwaHint}`}>Chia sẻ → Thêm vào Màn hình chính</span>
              )}
            </div>
          )}
        </section>

        {/* Chọn loại đóng góp + mời người thân cùng đóng góp */}
        <div className={s.chipRow}>
          <FilterChip selected={kind === 'NEW_MEMBER'} testId="kind_chip_new" onClick={() => setKind('NEW_MEMBER')}>
            Người mới
          </FilterChip>
          <FilterChip selected={kind === 'CORRECTION'} testId="kind_chip_correction" onClick={() => setKind('CORRECTION')}>
            Chỉnh sửa người có sẵn
          </FilterChip>
          <Button
            variant="outlined"
            icon={<Share2 size={18} strokeWidth={2} aria-hidden="true" />}
            testId="invite_share_btn"
            onClick={onInviteShare}
          >
            Mời người thân cùng đóng góp
          </Button>
        </div>

        {kind === 'CORRECTION' && (
          <div className={s.relBlock}>
            <TextField
              value={correctionQuery}
              onChange={onCorrectionQuery}
              label="Người cần chỉnh sửa (tìm theo tên hoặc biệt danh) *"
              testId="correction_target_search"
              error={issues.errors.target}
            />
            <div className={s.chipRow}>
              {correctionResults.map((m) => (
                <FilterChip key={m.id} selected={draft.targetMemberId === m.id} testId={`correction_target_${m.id}`} onClick={() => switchToCorrection(m)}>
                  {`${m.fullName} (Đời ${m.generation})`}
                </FilterChip>
              ))}
            </div>
          </div>
        )}

        {/* Form thông tin */}
        <TextField
          value={draft.fullName}
          onChange={(v) => setDraft((d) => ({ ...d, fullName: v }))}
          label="Họ và tên *"
          testId="field_full_name"
          error={issues.errors.fullName}
        />
        <TextField
          value={draft.aliases.join(', ')}
          onChange={(v) => setDraft((d) => ({ ...d, aliases: v.split(',').map((a) => a.trim()).filter(Boolean) }))}
          label="Biệt danh (ngăn cách dấu phẩy)"
          testId="field_aliases"
        />
        <TextField
          value={draft.generation === null ? '' : String(draft.generation)}
          onChange={(v) => setDraft((d) => ({ ...d, generation: parseNumberOrNull(v) }))}
          label="Đời thứ (1–15) *"
          inputMode="numeric"
          testId="field_generation"
          error={issues.errors.generation}
        />
        <TextField
          value={draft.phone}
          onChange={(v) => setDraft((d) => ({ ...d, phone: v }))}
          label="Điện thoại / Zalo"
          inputMode="tel"
          testId="field_phone"
          error={issues.errors.phone}
        />
        <TextField
          value={draft.facebookLink ?? ''}
          onChange={(v) => setDraft((d) => ({ ...d, facebookLink: v }))}
          label="Facebook (địa chỉ trang cá nhân)"
          placeholder="facebook.com/ten"
          autoComplete="off"
          maxLength={300}
          testId="field_facebook"
        />
        <TextField
          value={draft.location}
          onChange={(v) => setDraft((d) => ({ ...d, location: v }))}
          label="Nơi ở"
          testId="field_location"
        />
        <TextField
          value={draft.occupation}
          onChange={(v) => setDraft((d) => ({ ...d, occupation: v }))}
          label="Nghề nghiệp"
          testId="field_occupation"
        />

        {/* Ảnh chân dung (tuỳ chọn) — tự nén qua canvas để gửi nhanh */}
        <div className={s.avatarRow}>
          {draft.avatarUrl !== '' ? (
            <span className={s.avatarPreview}>
              <img src={draft.avatarUrl} alt="Ảnh chân dung đã chọn" />
              <button
                type="button"
                className={s.avatarClear}
                data-testid="avatar_clear_btn"
                aria-label="Xoá ảnh chân dung"
                onClick={() => setDraft((d) => ({ ...d, avatarUrl: '' }))}
              >
                <X size={13} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <span className={`t-body-small ${s.avatarSlotEmpty}`}>Chưa có ảnh</span>
          )}
          <div className={s.avatarPickCol}>
            <span className="t-title-small">Ảnh chân dung (tuỳ chọn)</span>
            <Button variant="outlined" testId="pick_avatar_btn" onClick={() => avatarInputRef.current?.click()}>
              Chọn ảnh
            </Button>
            <span className={`t-body-small ${s.pwaHint}`}>Tự nén nhẹ (≤200KB) để gửi nhanh trên điện thoại.</span>
          </div>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            id="avatar_file_input"
            data-testid="avatar_file_input"
            className={s.hiddenInput}
            onChange={onAvatarFile}
          />
        </div>

        <SwitchRow
          checked={draft.isDeceased}
          onChange={(next) => setDraft((d) => ({ ...d, isDeceased: next }))}
          title="Người đã khuất (có ngày giỗ Âm lịch)"
          testId="switch_deceased"
        />
        {draft.isDeceased && (
          <div className={s.stack}>
            <div className={s.memorialRow}>
              <div className={s.memorialDay}>
                <TextField
                  value={draft.memorial.lunarDay === null ? '' : String(draft.memorial.lunarDay)}
                  onChange={(v) => setDraft((d) => ({ ...d, memorial: { ...d.memorial, lunarDay: parseNumberOrNull(v) } }))}
                  label="Ngày ÂL"
                  inputMode="numeric"
                  testId="field_lunar_day"
                />
              </div>
              <div className={s.memorialDay}>
                <TextField
                  value={draft.memorial.lunarMonth === null ? '' : String(draft.memorial.lunarMonth)}
                  onChange={(v) => setDraft((d) => ({ ...d, memorial: { ...d.memorial, lunarMonth: parseNumberOrNull(v) } }))}
                  label="Tháng ÂL"
                  inputMode="numeric"
                  testId="field_lunar_month"
                />
              </div>
              <SwitchRow
                checked={draft.memorial.isLeapMonth}
                onChange={(next) => setDraft((d) => ({ ...d, memorial: { ...d.memorial, isLeapMonth: next } }))}
                title="Tháng nhuận"
                testId="switch_leap_month"
              />
            </div>
            {issues.errors.memorial !== undefined && <p className={`t-body-small ${s.errorLine}`}>{issues.errors.memorial}</p>}
            <div className={s.geoRow}>
              <Button
                variant="outlined"
                icon={<MapPin size={18} strokeWidth={2} aria-hidden="true" />}
                testId="locate_grave_btn"
                onClick={locateGrave}
              >
                Định vị mộ phần
              </Button>
              {geoText !== null && (
                <span className={`t-body-small ${s.geoText}`} data-testid="geo_status_text">
                  {geoText}
                </span>
              )}
              {graveLat !== null && graveLng !== null && (
                <button
                  type="button"
                  className={`t-label-medium ${s.geoLink}`}
                  onClick={() => openGoogleMaps(graveLat, graveLng, draft.fullName)}
                >
                  Xem trên Maps
                </button>
              )}
            </div>
          </div>
        )}

        <SwitchRow
          checked={draft.isMentorAvailable}
          onChange={(next) => setDraft((d) => ({ ...d, isMentorAvailable: next }))}
          title="Sẵn sàng làm Mentor"
          subtitle="Đồng ý để chi họ kết nối với cháu trẻ cần người cố vấn"
          testId="switch_mentor"
        />
        {draft.isMentorAvailable && (
          <TextField
            value={draft.mentorTags.join(', ')}
            onChange={(v) => setDraft((d) => ({ ...d, mentorTags: v.split(',').map((t) => t.trim()).filter(Boolean) }))}
            label="Lĩnh vực cố vấn (ngăn cách dấu phẩy)"
            testId="field_mentor_tags"
          />
        )}

        {/* Gắn nhánh quan hệ với gia phả có sẵn */}
        <div className={s.relBlock}>
          <TextField
            value={relationQuery}
            onChange={onRelationQuery}
            label="Người thân trong gia phả (VD: Chú Ba)"
            testId="relation_search"
          />
          <div className={s.chipRow}>
            {relationResults.map((m) => (
              <FilterChip key={m.id} selected={draft.relatedMemberId === m.id} testId={`relation_result_${m.id}`} onClick={() => chooseRelationTarget(m)}>
                {`${m.fullName} (Đời ${m.generation})`}
              </FilterChip>
            ))}
          </div>
          <div className={s.chipRow}>
            <FilterChip selected={draft.relationType === 'FATHER'} testId="relation_type_FATHER" onClick={() => setDraft((d) => ({ ...d, relationType: 'FATHER' }))}>
              Con của
            </FilterChip>
            <FilterChip selected={draft.relationType === 'MOTHER'} testId="relation_type_MOTHER" onClick={() => setDraft((d) => ({ ...d, relationType: 'MOTHER' }))}>
              Mẹ là
            </FilterChip>
            <FilterChip selected={draft.relationType === 'SPOUSE'} testId="relation_type_SPOUSE" onClick={() => setDraft((d) => ({ ...d, relationType: 'SPOUSE' }))}>
              Vợ-Chồng của
            </FilterChip>
          </div>
          {draft.relationType === null && draft.relatedMemberId !== null && (
            <p className={`t-body-small ${s.relHint}`}>Đã chọn người thân rồi — chọn thêm quan hệ (Con của / Mẹ là / Vợ-Chồng của) nhé.</p>
          )}
          {issues.errors.relation !== undefined && <p className={`t-body-small ${s.errorLine}`}>{issues.errors.relation}</p>}
        </div>

        {/* Người đóng góp */}
        <div className={s.stack}>
          <TextField
            value={submitterName}
            onChange={setSubmitterName}
            label="Họ tên của bác/anh/chị *"
            testId="field_submitter_name"
          />
          <TextField
            value={submitterContact}
            onChange={setSubmitterContact}
            label="Liên hệ (SĐT / Zalo / email)"
            testId="field_submitter_contact"
          />
        </div>

        <TextField
          value={note}
          onChange={setNote}
          label="Ghi chú cho Ban trị sự (tuỳ chọn)"
          multiline
          rows={2}
          maxRows={4}
          testId="field_note"
        />

        {/* Hộp kiểm chuẩn trực tiếp */}
        {issues.warnings.length > 0 && (
          <div className={s.warnBox} data-testid="draft_warnings_box">
            {issues.warnings.map((w) => (
              <p key={w} className="t-body-small">
                {w}
              </p>
            ))}
            {similarMembers.length > 0 && (
              <div className={s.chipRow}>
                {similarMembers.map((m) => (
                  <FilterChip key={m.id} testId={`duplicate_member_${m.id}`} onClick={() => switchToCorrection(m)}>
                    {`Đây là ${m.fullName} (Đời ${m.generation}) — sửa người này`}
                  </FilterChip>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tóm tắt + gửi */}
        <div className={s.summaryBox} data-testid="draft_summary_box">
          {draftSummaryLines(normalizeDraft(draft), kind, members).map((line) => (
            <p key={line} className="t-body-small">
              {line}
            </p>
          ))}
        </div>
        <Button
          variant="filled"
          tone="tertiary"
          block
          testId="submit_contribution_btn"
          disabled={blocking || submitterName.trim() === ''}
          onClick={onSubmit}
        >
          Gửi vào hàng chờ duyệt
        </Button>

        {/* Hàng chờ duyệt */}
        <SectionHeader
          title={`Đóng góp đang chờ duyệt (${pending.length})`}
          subtitle="Mọi người cùng xem được; chỉ Ban trị sự có nút Duyệt / Từ chối."
        />
        {pending.length === 0 ? (
          <p className={`t-body-small ${s.pendingMeta}`} data-testid="pending_empty_text">
            Chưa có đóng góp nào đang chờ — rất mong nhận thêm thông tin từ bác/cô/chú.
          </p>
        ) : (
          <div className={s.stack}>
            {pending.map((c) => (
              <div key={c.id} className={s.pendingCard} data-testid={`pending_${c.id}`}>
                <div className={s.pendingHead}>
                  {c.draft.avatarUrl !== '' && <img src={c.draft.avatarUrl} alt="" className={s.pendingThumb} />}
                  <Badge tone={c.kind === 'NEW_MEMBER' ? 'primary' : 'tertiary'}>{KIND_LABEL[c.kind]}</Badge>
                  <span className="t-title-small">
                    {`${c.draft.fullName}${c.draft.generation !== null ? ` (Đời ${c.draft.generation})` : ''}`}
                  </span>
                </div>
                <p className={`t-body-small ${s.pendingMeta}`}>{`Gửi bởi ${c.submitterName} • ${formatMillis(c.createdAtMillis)}`}</p>
                {draftSummaryLines(c.draft, c.kind, members).map((line) => (
                  <p key={line} className="t-body-small">
                    {line}
                  </p>
                ))}
                {c.note !== '' && <p className={`t-body-small ${s.pendingMeta}`}>{`Ghi chú: ${c.note}`}</p>}
                {state.isAdminOrElder && (
                  <div className={s.pendingActions}>
                    <Button variant="filled" tone="tertiary" testId={`approve_${c.id}`} onClick={() => approveContribution(c)}>
                      Duyệt — ghi vào gia phả
                    </Button>
                    <Button variant="outlined" testId={`reject_${c.id}`} onClick={() => rejectContribution(c)}>
                      Từ chối
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
