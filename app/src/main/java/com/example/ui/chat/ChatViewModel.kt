package com.example.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.data.ai.AiRepository
import com.example.data.repository.ClanRepository
import com.example.domain.model.ChatMessage
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.Member
import com.example.domain.model.MessageSender
import com.example.domain.model.PendingWriteAction
import com.example.domain.model.RichCardPayload
import com.example.domain.model.RsvpStatus
import com.example.platform.SpeechSynthesizer
import com.example.platform.VoiceRecorder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

data class ChatUiState(
    val messages: List<ChatMessage> = emptyList(),
    val inputText: String = "",
    val isProcessing: Boolean = false,
    val isTtsAutoReadEnabled: Boolean = false,
    val largeTextMode: Boolean = false,
    val isAdminOrElder: Boolean = true,
    val activeMember: Member? = null,
    val allMembers: List<Member> = emptyList(),
    val knowledgeCount: Int = 0,
    val showProfileSheet: Boolean = false,
    val showAiNoticeBanner: Boolean = true,
    val isCloudGeminiConnected: Boolean = false,
    val isRecording: Boolean = false,
    val recordingAmplitude: Float = 0f,
    val recordingElapsedMillis: Long = 0L,
    val speakingMessageId: String? = null,
    val bannerErrorMessage: String? = null
)

class ChatViewModel(
    private val clanRepository: ClanRepository,
    private val aiRepository: AiRepository,
    private val voiceRecorderManager: VoiceRecorder,
    private val ttsManager: SpeechSynthesizer
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        ChatUiState(
            isCloudGeminiConnected = aiRepository.isCloudGeminiConnected,
            messages = listOf(buildWelcomeMessage())
        )
    )
    val uiState: StateFlow<ChatUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            clanRepository.ensureSeeded()
        }

        viewModelScope.launch {
            clanRepository.membersFlow.collect { members ->
                _uiState.update { state ->
                    val livingMembers = members.filter { !it.isDeceased }
                    val selected = state.activeMember?.let { current ->
                        members.firstOrNull { it.id == current.id }
                    } ?: livingMembers.firstOrNull { it.id == "m_anh_minh" }
                        ?: livingMembers.firstOrNull()
                    state.copy(
                        allMembers = members,
                        activeMember = selected
                    )
                }
            }
        }

        viewModelScope.launch {
            clanRepository.knowledgeFlow.collect { items ->
                _uiState.update { it.copy(knowledgeCount = items.size) }
            }
        }

        viewModelScope.launch {
            voiceRecorderManager.isRecording.collect { recording ->
                _uiState.update { it.copy(isRecording = recording) }
            }
        }

        viewModelScope.launch {
            voiceRecorderManager.amplitude.collect { amp ->
                _uiState.update { it.copy(recordingAmplitude = amp) }
            }
        }

        viewModelScope.launch {
            voiceRecorderManager.elapsedMillis.collect { elapsed ->
                _uiState.update { it.copy(recordingElapsedMillis = elapsed) }
            }
        }

        viewModelScope.launch {
            ttsManager.speakingMessageId.collect { speakingId ->
                _uiState.update { it.copy(speakingMessageId = speakingId) }
            }
        }
    }

    fun onInputTextChanged(text: String) {
        _uiState.update { it.copy(inputText = text, bannerErrorMessage = null) }
    }

    fun sendCurrentInput() {
        val text = _uiState.value.inputText.trim()
        if (text.isBlank()) return
        _uiState.update { it.copy(inputText = "") }
        sendTextQuery(text)
    }

    fun sendTextQuery(query: String) {
        val clean = query.trim()
        if (clean.isBlank() || _uiState.value.isProcessing) return

        val userMessage = ChatMessage(
            sender = MessageSender.USER,
            text = clean
        )
        _uiState.update {
            it.copy(
                messages = it.messages + userMessage,
                isProcessing = true,
                bannerErrorMessage = null
            )
        }

        viewModelScope.launch {
            try {
                val state = _uiState.value
                val reply = aiRepository.processTextQuery(
                    userText = clean,
                    activeMember = state.activeMember,
                    isAdminOrElder = state.isAdminOrElder
                )
                appendAssistantMessage(reply)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        bannerErrorMessage = e.localizedMessage ?: "Không thể xử lý yêu cầu lúc này."
                    )
                }
            }
        }
    }

    fun startVoiceRecording(): Boolean {
        ttsManager.stop()
        val started = voiceRecorderManager.startRecording(viewModelScope)
        if (!started) {
            _uiState.update {
                it.copy(bannerErrorMessage = "Không thể khởi động Micro ghi âm trên thiết bị này.")
            }
        }
        return started
    }

    fun stopVoiceRecordingAndSend() {
        if (!voiceRecorderManager.isRecording.value) return
        val recorded = voiceRecorderManager.stopRecording()
        if (recorded == null) {
            _uiState.update {
                it.copy(bannerErrorMessage = "Hãy giữ nút Mic lâu hơn một chút để ghi âm câu hỏi.")
            }
            return
        }

        val secText = String.format("%.1f", recorded.durationMillis / 1000.0)
        val userVoiceBubble = ChatMessage(
            sender = MessageSender.USER,
            text = "Tin nhắn thoại (${secText}s • .m4a)"
        )
        _uiState.update {
            it.copy(
                messages = it.messages + userVoiceBubble,
                isProcessing = true,
                bannerErrorMessage = null
            )
        }

        viewModelScope.launch {
            try {
                val state = _uiState.value
                val reply = aiRepository.processVoiceAudio(
                    audioFile = recorded.file,
                    durationMillis = recorded.durationMillis,
                    activeMember = state.activeMember,
                    isAdminOrElder = state.isAdminOrElder
                )
                appendAssistantMessage(reply)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isProcessing = false,
                        bannerErrorMessage = e.localizedMessage ?: "Lỗi xử lý tệp âm thanh."
                    )
                }
            } finally {
                recorded.file.delete()
            }
        }
    }

    fun cancelVoiceRecording() {
        voiceRecorderManager.cancelRecording()
    }

    fun toggleTtsAutoRead() {
        val next = !_uiState.value.isTtsAutoReadEnabled
        _uiState.update { it.copy(isTtsAutoReadEnabled = next) }
        if (!next) {
            ttsManager.stop()
        }
    }

    fun toggleSpeakMessage(messageId: String, textToRead: String) {
        ttsManager.toggleSpeak(textToRead, messageId)
    }

    fun onTetRsvpSelected(messageId: String, scheduleId: String, status: RsvpStatus) {
        val member = _uiState.value.activeMember ?: return
        viewModelScope.launch {
            val updated = clanRepository.updateTetRsvp(
                scheduleId = scheduleId,
                memberId = member.id,
                memberName = member.fullName,
                status = status
            ) ?: return@launch

            _uiState.update { state ->
                state.copy(
                    messages = state.messages.map { msg ->
                        if (msg.id == messageId && msg.payload is RichCardPayload.TetScheduleCard) {
                            msg.copy(payload = RichCardPayload.TetScheduleCard(updated))
                        } else {
                            msg
                        }
                    }
                )
            }
        }
    }

    fun onToggleSupportResolved(messageId: String, requestId: String) {
        viewModelScope.launch {
            clanRepository.toggleSupportRequestResolved(requestId) ?: return@launch
            val refreshed = clanRepository.getSupportRequests(_uiState.value.isAdminOrElder)
            _uiState.update { state ->
                state.copy(
                    messages = state.messages.map { msg ->
                        if (msg.id == messageId && msg.payload is RichCardPayload.SupportList) {
                            msg.copy(payload = RichCardPayload.SupportList(refreshed))
                        } else {
                            msg
                        }
                    }
                )
            }
        }
    }

    fun onConfirmWriteAction(messageId: String) {
        val targetMsg = _uiState.value.messages.firstOrNull { it.id == messageId } ?: return
        val confirmPayload = targetMsg.payload as? RichCardPayload.ConfirmWrite ?: return
        if (confirmPayload.state != ConfirmWriteState.PENDING) return

        viewModelScope.launch {
            val followUpMessage: ChatMessage = when (val action = confirmPayload.action) {
                is PendingWriteAction.CreateSupportRequest -> {
                    val created = clanRepository.createSupportRequest(
                        title = action.title,
                        description = action.description,
                        visibility = action.visibility,
                        createdBy = action.createdBy,
                        createdByName = action.createdByName
                    )
                    ChatMessage(
                        sender = MessageSender.ASSISTANT,
                        text = "Đã lưu yêu cầu vào Vòng tròn hỗ trợ (${created.visibility.displayLabel}):",
                        speechText = "Đã lưu thành công yêu cầu hỗ trợ ${created.title}.",
                        payload = RichCardPayload.SupportList(listOf(created)),
                        toolUsed = "commit:support_requests",
                        isSampleAiOutput = !aiRepository.isCloudGeminiConnected
                    )
                }

                is PendingWriteAction.CreateTetSchedule -> {
                    val created = clanRepository.createTetSchedule(
                        title = action.title,
                        startTimeIso = action.startTimeIso,
                        stops = action.stops,
                        leaderName = action.leaderName
                    )
                    ChatMessage(
                        sender = MessageSender.ASSISTANT,
                        text = "Đã lưu tuyến lịch chúc Tết mới vào sổ lịch chi họ:",
                        speechText = "Đã lưu thành công tuyến lịch chúc Tết ${created.title}.",
                        payload = RichCardPayload.TetScheduleCard(created),
                        toolUsed = "commit:tet_schedules",
                        isSampleAiOutput = !aiRepository.isCloudGeminiConnected
                    )
                }

                is PendingWriteAction.UpsertMember -> {
                    val member = Member(
                        id = action.existingMemberId ?: "m_${UUID.randomUUID().toString().take(8)}",
                        fullName = action.fullName,
                        aliases = action.aliases,
                        generation = action.generation,
                        isDeceased = action.isDeceased,
                        phone = action.phone,
                        zaloLink = if (action.phone.isNotBlank()) "https://zalo.me/${action.phone}" else "",
                        location = action.location,
                        occupation = action.occupation,
                        memorialInfo = action.memorialInfo
                    )
                    clanRepository.upsertMember(member)
                    val resolved = clanRepository.findMemberAndRelation(
                        queryName = member.fullName,
                        requesterId = _uiState.value.activeMember?.id
                    ).firstOrNull()

                    if (resolved != null) {
                        ChatMessage(
                            sender = MessageSender.ASSISTANT,
                            text = "Đã cập nhật thành viên ${member.fullName} vào cơ sở dữ liệu gia phả nội bộ:",
                            speechText = "Đã lưu thành công hồ sơ của ${member.fullName} vào sổ gia phả.",
                            payload = RichCardPayload.MemberProfile(resolved),
                            toolUsed = "commit:members",
                            isSampleAiOutput = !aiRepository.isCloudGeminiConnected
                        )
                    } else {
                        ChatMessage(
                            sender = MessageSender.ASSISTANT,
                            text = "Đã lưu thành viên ${member.fullName} vào sổ gia phả.",
                            payload = RichCardPayload.TextOnly,
                            toolUsed = "commit:members",
                            isSampleAiOutput = !aiRepository.isCloudGeminiConnected
                        )
                    }
                }
            }

            _uiState.update { state ->
                val updatedList = state.messages.map { msg ->
                    if (msg.id == messageId && msg.payload is RichCardPayload.ConfirmWrite) {
                        msg.copy(
                            payload = msg.payload.copy(
                                state = ConfirmWriteState.CONFIRMED,
                                resultNote = "Đã xác nhận và ghi vào cơ sở dữ liệu."
                            )
                        )
                    } else {
                        msg
                    }
                } + followUpMessage
                state.copy(messages = updatedList)
            }

            if (_uiState.value.isTtsAutoReadEnabled) {
                ttsManager.speak(followUpMessage.speechText, followUpMessage.id)
            }
        }
    }

    fun onCancelWriteAction(messageId: String) {
        _uiState.update { state ->
            state.copy(
                messages = state.messages.map { msg ->
                    if (msg.id == messageId && msg.payload is RichCardPayload.ConfirmWrite) {
                        msg.copy(
                            payload = msg.payload.copy(
                                state = ConfirmWriteState.CANCELLED,
                                resultNote = "Đã hủy thao tác. Không có dữ liệu nào bị thay đổi."
                            )
                        )
                    } else {
                        msg
                    }
                }
            )
        }
    }

    fun selectActiveMember(member: Member) {
        _uiState.update { it.copy(activeMember = member) }
    }

    fun toggleLargeTextMode() {
        _uiState.update { it.copy(largeTextMode = !it.largeTextMode) }
    }

    fun toggleAdminOrElder() {
        _uiState.update { it.copy(isAdminOrElder = !it.isAdminOrElder) }
    }

    fun setProfileSheetVisible(visible: Boolean) {
        _uiState.update { it.copy(showProfileSheet = visible) }
    }

    fun dismissAiNoticeBanner() {
        _uiState.update { it.copy(showAiNoticeBanner = false) }
    }

    fun clearBannerError() {
        _uiState.update { it.copy(bannerErrorMessage = null) }
    }

    private fun appendAssistantMessage(reply: ChatMessage) {
        _uiState.update { state ->
            state.copy(
                messages = state.messages + reply,
                isProcessing = false
            )
        }
        if (_uiState.value.isTtsAutoReadEnabled && reply.speechText.isNotBlank()) {
            ttsManager.speak(reply.speechText, reply.id)
        }
    }

    private fun buildWelcomeMessage(): ChatMessage = ChatMessage(
        sender = MessageSender.ASSISTANT,
        text = "Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm 1 trong 4 gợi ý nhanh bên dưới (Giỗ sắp tới, Lịch chúc Tết, Tìm Mentor, Nghe lịch sử họ Ngô), hoặc giữ nút Micro để hỏi trực tiếp về vai vế, biệt danh (như \"Chú Ba\", \"Ông Cuội\") hay ngày giỗ tổ tiên.",
        speechText = "Kính chào bác và anh chị đến với Ngô Tộc AI. Mời bấm các nút gợi ý nhanh hoặc giữ nút Micro để hỏi về ngày giỗ, vai vế hay lịch sử họ Ngô.",
        payload = RichCardPayload.TextOnly,
        isSampleAiOutput = false
    )

    override fun onCleared() {
        super.onCleared()
        voiceRecorderManager.cancelRecording()
        ttsManager.shutdown()
    }

    class Factory(
        private val clanRepository: ClanRepository,
        private val aiRepository: AiRepository,
        private val voiceRecorderManager: VoiceRecorder,
        private val ttsManager: SpeechSynthesizer
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ChatViewModel(
                clanRepository = clanRepository,
                aiRepository = aiRepository,
                voiceRecorderManager = voiceRecorderManager,
                ttsManager = ttsManager
            ) as T
        }
    }
}
