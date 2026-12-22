package com.example.ui.chat

import android.app.Activity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.data.ai.AiConnectionTestState
import com.example.data.ai.AiGenealogyUiState
import com.example.data.ai.AiProviderConfigStore
import com.example.data.ai.AiRepository
import com.example.data.ai.ExternalAiConfig
import com.example.data.ai.ExternalAiUrlValidator
import com.example.data.ai.GenealogyActionType
import com.example.data.ai.GenealogySuggestion
import com.example.data.ai.GenealogyTextAnalyzer
import com.example.data.ai.InMemoryAiProviderConfigStore
import com.example.data.ai.OpenAiCompatibleClient
import com.example.data.auth.ClanAuthRepository
import com.example.data.auth.ClanAuthState
import com.example.data.auth.NoOpClanAuthRepository
import com.example.data.local.InMemoryUserPreferencesStore
import com.example.data.local.UserPreferencesStore
import com.example.data.repository.ClanRepository
import com.example.data.repository.FirestoreSyncedClanRepository
import com.example.domain.model.AppUiMode
import com.example.domain.model.ChatMessage
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.MemorialInfo
import com.example.domain.model.MessageSender
import com.example.domain.model.NgoTocKnowledge
import com.example.domain.model.PendingWriteAction
import com.example.domain.model.RelationType
import com.example.domain.model.Relationship
import com.example.domain.model.RichCardPayload
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportRequest
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetSchedule
import com.example.domain.model.UpcomingMemorial
import com.example.domain.util.KinshipResolver
import com.example.domain.util.VietnameseLunarCalendar
import com.example.platform.ClanIntentHelper
import com.example.platform.PhoneContactsHelper
import com.example.platform.SpeechSynthesizer
import com.example.platform.TreeLinkRole
import com.example.platform.VoiceRecorder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

enum class AppTab {
    CHAT,
    TREE,
    DIRECTORY
}

enum class SeniorTab {
    CONTACTS,
    MEMORIALS,
    TREE,
    ASSISTANT
}

data class ChatUiState(
    val uiMode: AppUiMode = AppUiMode.SENIOR,
    val selectedSeniorTab: SeniorTab = SeniorTab.TREE,
    val selectedTab: AppTab = AppTab.TREE,
    val hideDeceasedInContacts: Boolean = true,
    val selectedLineageFilter: LineageSide? = null,
    val showAiGenealogySheet: Boolean = false,
    val aiGenealogyState: AiGenealogyUiState = AiGenealogyUiState.Idle,
    val showPhoneContactLinkSheet: Boolean = false,
    val messages: List<ChatMessage> = emptyList(),
    val inputText: String = "",
    val isProcessing: Boolean = false,
    val isTtsAutoReadEnabled: Boolean = false,
    val largeTextMode: Boolean = false,
    val isAdminOrElder: Boolean = true,
    val activeMember: Member? = null,
    val allMembers: List<Member> = emptyList(),
    val relationships: List<Relationship> = emptyList(),
    val tetSchedules: List<TetSchedule> = emptyList(),
    val supportRequests: List<SupportRequest> = emptyList(),
    val knowledgeItems: List<NgoTocKnowledge> = emptyList(),
    val upcomingMemorials: List<UpcomingMemorial> = emptyList(),
    val knowledgeCount: Int = 0,
    val showProfileSheet: Boolean = false,
    val showAiProviderSheet: Boolean = false,
    val externalAiConfig: ExternalAiConfig = ExternalAiConfig.DEFAULT,
    val aiConnectionTestState: AiConnectionTestState = AiConnectionTestState.Idle,
    val showAiNoticeBanner: Boolean = true,
    val isCloudGeminiConnected: Boolean = false,
    val authState: ClanAuthState = ClanAuthState(),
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
    private val ttsManager: SpeechSynthesizer,
    private val authRepository: ClanAuthRepository = NoOpClanAuthRepository(),
    private val aiConfigStore: AiProviderConfigStore = InMemoryAiProviderConfigStore(),
    private val externalAiClient: OpenAiCompatibleClient = OpenAiCompatibleClient(),
    private val genealogyTextAnalyzer: GenealogyTextAnalyzer = GenealogyTextAnalyzer(
        isFirebaseReady = aiRepository.isCloudGeminiConnected,
        configStore = aiConfigStore,
        externalClient = externalAiClient
    ),
    private val userPrefs: UserPreferencesStore = InMemoryUserPreferencesStore()
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        ChatUiState(
            uiMode = userPrefs.getUiMode(),
            hideDeceasedInContacts = userPrefs.getHideDeceasedInContacts(),
            largeTextMode = userPrefs.getLargeTextMode(),
            externalAiConfig = aiConfigStore.getConfig(),
            isCloudGeminiConnected = aiRepository.isCloudGeminiConnected || aiConfigStore.getConfig().isExternalActive,
            messages = listOf(buildWelcomeMessage())
        )
    )
    val uiState: StateFlow<ChatUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            clanRepository.ensureSeeded()
        }

        viewModelScope.launch {
            combine(
                clanRepository.membersFlow,
                clanRepository.relationshipsFlow
            ) { members, relationships -> members to relationships }
                .collect { (members, relationships) ->
                    _uiState.update { state ->
                        val livingMembers = members.filter { !it.isDeceased }
                        val selected = state.activeMember?.let { current ->
                            members.firstOrNull { it.id == current.id }
                        } ?: livingMembers.firstOrNull { it.id == "m_anh_minh" }
                            ?: livingMembers.firstOrNull()
                        state.copy(
                            allMembers = members,
                            relationships = relationships,
                            activeMember = selected,
                            upcomingMemorials = computeUpcomingMemorials(members, relationships, selected)
                        )
                    }
                }
        }

        viewModelScope.launch {
            clanRepository.tetSchedulesFlow.collect { schedules ->
                _uiState.update { it.copy(tetSchedules = schedules) }
            }
        }

        viewModelScope.launch {
            clanRepository.supportRequestsFlow.collect { requests ->
                _uiState.update { it.copy(supportRequests = requests) }
            }
        }

        viewModelScope.launch {
            clanRepository.knowledgeFlow.collect { items ->
                _uiState.update { it.copy(knowledgeItems = items, knowledgeCount = items.size) }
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

        viewModelScope.launch {
            authRepository.authState.collect { auth ->
                _uiState.update { state ->
                    state.copy(
                        authState = auth,
                        isAdminOrElder = if (auth.isSignedIn) auth.isAdminElder else state.isAdminOrElder
                    )
                }
                val syncedRepo = clanRepository as? FirestoreSyncedClanRepository
                if (syncedRepo != null) {
                    if (auth.isSignedIn) {
                        syncedRepo.startCloudSync(auth.isAdminElder)
                    } else {
                        syncedRepo.stopCloudSync()
                    }
                }
            }
        }

        viewModelScope.launch {
            aiConfigStore.configFlow.collect { config ->
                _uiState.update { state ->
                    state.copy(
                        externalAiConfig = config,
                        isCloudGeminiConnected = aiRepository.isCloudGeminiConnected || config.isExternalActive
                    )
                }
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

    fun selectTab(tab: AppTab) {
        _uiState.update { it.copy(selectedTab = tab) }
    }

    fun askAiFromOtherTab(query: String) {
        _uiState.update { it.copy(selectedTab = AppTab.CHAT) }
        sendTextQuery(query)
    }

    fun selectActiveMember(member: Member) {
        _uiState.update { state ->
            state.copy(
                activeMember = member,
                upcomingMemorials = computeUpcomingMemorials(state.allMembers, state.relationships, member)
            )
        }
    }

    fun updateTetRsvpDirect(scheduleId: String, status: RsvpStatus) {
        val member = _uiState.value.activeMember ?: return
        viewModelScope.launch {
            val updated = clanRepository.updateTetRsvp(
                scheduleId = scheduleId,
                memberId = member.id,
                memberName = member.fullName,
                status = status
            ) ?: return@launch

            // Đồng bộ luôn thẻ TET_RSVP_CARD đang mở trong luồng Chat (nếu có)
            _uiState.update { state ->
                state.copy(
                    messages = state.messages.map { msg ->
                        if (msg.payload is RichCardPayload.TetScheduleCard && msg.payload.schedule.id == scheduleId) {
                            msg.copy(payload = RichCardPayload.TetScheduleCard(updated))
                        } else {
                            msg
                        }
                    }
                )
            }
        }
    }

    fun toggleSupportResolvedDirect(requestId: String) {
        viewModelScope.launch {
            clanRepository.toggleSupportRequestResolved(requestId) ?: return@launch
            val refreshed = clanRepository.getSupportRequests(_uiState.value.isAdminOrElder)
            _uiState.update { state ->
                state.copy(
                    messages = state.messages.map { msg ->
                        if (msg.payload is RichCardPayload.SupportList) {
                            msg.copy(payload = RichCardPayload.SupportList(refreshed))
                        } else {
                            msg
                        }
                    }
                )
            }
        }
    }

    fun addMemberDirectly(
        fullName: String,
        aliasesText: String,
        generation: Int,
        phone: String,
        location: String,
        occupation: String,
        isDeceased: Boolean,
        lunarDay: Int?,
        lunarMonth: Int?,
        relatedMemberId: String?,
        relationType: RelationType?,
        lineageSide: LineageSide = LineageSide.PATERNAL,
        facebookUrl: String = ""
    ) {
        val cleanName = fullName.trim()
        if (cleanName.isBlank()) return
        viewModelScope.launch {
            val newId = "m_${UUID.randomUUID().toString().take(8)}"
            val aliases = aliasesText.split(",").map { it.trim() }.filter { it.isNotBlank() }
            val memorial = if (isDeceased && lunarDay != null && lunarMonth != null) {
                MemorialInfo(
                    lunarDay = lunarDay.coerceIn(1, 30),
                    lunarMonth = lunarMonth.coerceIn(1, 12),
                    isLeapMonth = false
                )
            } else {
                null
            }
            val cleanPhone = PhoneContactsHelper.normalizeVietnamesePhone(phone)
            val cleanFb = ClanIntentHelper.normalizeFacebookUrl(facebookUrl)
            val cleanMsg = ClanIntentHelper.normalizeMessengerUrl("", cleanFb)
            val member = Member(
                id = newId,
                fullName = cleanName,
                aliases = aliases,
                generation = generation.coerceIn(1, 12),
                isDeceased = isDeceased,
                phone = cleanPhone,
                zaloLink = if (cleanPhone.isNotBlank()) "https://zalo.me/$cleanPhone" else "",
                facebookUrl = cleanFb,
                messengerUrl = cleanMsg,
                lineageSide = lineageSide,
                location = location.trim(),
                occupation = occupation.trim(),
                memorialInfo = memorial
            )
            clanRepository.upsertMember(member)

            if (!relatedMemberId.isNullOrBlank() && relationType != null) {
                val rel = Relationship(
                    id = "r_${UUID.randomUUID().toString().take(8)}",
                    fromMemberId = newId,
                    toMemberId = relatedMemberId,
                    relationType = relationType
                )
                clanRepository.upsertRelationship(rel)
            }
            _uiState.update { it.copy(bannerErrorMessage = "Đã thêm $cleanName (${lineageSide.shortLabel}) vào sơ đồ gia phả.") }
        }
    }

    fun updateMemberContactInfo(
        memberId: String,
        phone: String,
        facebookUrl: String,
        messengerUrl: String,
        location: String,
        lineageSide: LineageSide,
        aliasesText: String
    ) {
        val current = _uiState.value.allMembers.firstOrNull { it.id == memberId } ?: return
        viewModelScope.launch {
            val cleanPhone = PhoneContactsHelper.normalizeVietnamesePhone(phone)
            val cleanFb = ClanIntentHelper.normalizeFacebookUrl(facebookUrl)
            val cleanMsg = ClanIntentHelper.normalizeMessengerUrl(messengerUrl, cleanFb)
            val aliases = aliasesText.split(",")
                .map { it.trim() }
                .filter { it.isNotBlank() }
                .distinct()
            val updated = current.copy(
                phone = cleanPhone,
                zaloLink = if (cleanPhone.isNotBlank()) "https://zalo.me/$cleanPhone" else "",
                facebookUrl = cleanFb,
                messengerUrl = cleanMsg,
                location = location.trim(),
                lineageSide = lineageSide,
                aliases = aliases
            )
            clanRepository.upsertMember(updated)
            _uiState.update {
                it.copy(bannerErrorMessage = "Đã cập nhật liên hệ (SĐT / Zalo / Facebook / Messenger) cho ${updated.fullName}.")
            }
        }
    }

    fun createTetScheduleDirectly(
        title: String,
        startTimeIso: String,
        stopsText: String,
        leaderName: String
    ) {
        val cleanTitle = title.trim()
        if (cleanTitle.isBlank()) return
        val stops = stopsText.split(",", "\n", "→")
            .map { it.trim() }
            .filter { it.isNotBlank() }
            .ifEmpty { listOf("Từ đường Chi họ Ngô") }

        viewModelScope.launch {
            clanRepository.createTetSchedule(
                title = cleanTitle,
                startTimeIso = startTimeIso.trim().ifBlank { "08:00 • Sáng Mùng 1 Tết" },
                stops = stops,
                leaderName = leaderName.trim().ifBlank { _uiState.value.activeMember?.fullName ?: "Trưởng đoàn" }
            )
            _uiState.update { it.copy(bannerErrorMessage = "Đã lưu tuyến lịch chúc Tết \"$cleanTitle\".") }
        }
    }

    fun createSupportRequestDirectly(
        title: String,
        description: String,
        visibility: SupportVisibility
    ) {
        val cleanTitle = title.trim()
        if (cleanTitle.isBlank()) return
        val active = _uiState.value.activeMember
        viewModelScope.launch {
            clanRepository.createSupportRequest(
                title = cleanTitle,
                description = description.trim().ifBlank { cleanTitle },
                visibility = visibility,
                createdBy = active?.id ?: "m_anh_minh",
                createdByName = active?.fullName ?: "Ngô Đức Minh"
            )
            _uiState.update { it.copy(bannerErrorMessage = "Đã đăng yêu cầu Vòng tròn hỗ trợ.") }
        }
    }

    private fun computeUpcomingMemorials(
        members: List<Member>,
        relationships: List<Relationship>,
        requester: Member?
    ): List<UpcomingMemorial> {
        val today = VietnameseLunarCalendar.todaySolarVietnam()
        return members
            .filter { it.isDeceased && it.memorialInfo != null }
            .map { member ->
                val info = requireNotNull(member.memorialInfo)
                val occurrence = VietnameseLunarCalendar.nextMemorialOccurrence(
                    lunarDay = info.lunarDay,
                    lunarMonth = info.lunarMonth,
                    isLeapMonth = info.isLeapMonth,
                    fromDate = today
                )
                val leapSuffix = if (info.isLeapMonth) " (nhuận)" else ""
                val relation = KinshipResolver.resolveRelation(
                    requester = requester,
                    target = member,
                    allMembers = members,
                    relationships = relationships
                )
                UpcomingMemorial(
                    member = member,
                    relationLabel = relation.suggestedAddressing,
                    lunarDateText = "${info.lunarDay}/${info.lunarMonth}$leapSuffix Âm lịch",
                    solarDateText = occurrence.solarDate.formatVietnamese(),
                    daysRemaining = occurrence.daysRemaining
                )
            }
            .sortedBy { it.daysRemaining }
    }

    fun toggleLargeTextMode() {
        val next = !_uiState.value.largeTextMode
        userPrefs.setLargeTextMode(next)
        _uiState.update { it.copy(largeTextMode = next) }
    }

    fun toggleAdminOrElder() {
        _uiState.update { it.copy(isAdminOrElder = !it.isAdminOrElder) }
    }

    fun setProfileSheetVisible(visible: Boolean) {
        _uiState.update { it.copy(showProfileSheet = visible) }
    }

    fun setAiProviderSheetVisible(visible: Boolean) {
        _uiState.update { state ->
            state.copy(
                showAiProviderSheet = visible,
                aiConnectionTestState = if (!visible) AiConnectionTestState.Idle else state.aiConnectionTestState
            )
        }
    }

    fun clearAiConnectionTestState() {
        _uiState.update { it.copy(aiConnectionTestState = AiConnectionTestState.Idle) }
    }

    fun saveExternalAiConfig(config: ExternalAiConfig): Result<ExternalAiConfig> {
        val validated = ExternalAiUrlValidator.validateConfig(config)
        return validated.onSuccess { clean ->
            if (clean.isExternalActive) {
                aiConfigStore.saveConfig(clean)
            } else {
                aiConfigStore.clearConfig()
            }
            _uiState.update { state ->
                state.copy(
                    externalAiConfig = aiConfigStore.getConfig(),
                    isCloudGeminiConnected = aiRepository.isCloudGeminiConnected || clean.isExternalActive,
                    showAiProviderSheet = false,
                    aiConnectionTestState = AiConnectionTestState.Idle,
                    bannerErrorMessage = if (clean.isExternalActive) {
                        "Đã lưu model AI: ${clean.preset.displayName} (${clean.effectiveModelId})."
                    } else {
                        "Đã chuyển về chế độ AI mặc định của ứng dụng."
                    }
                )
            }
        }.onFailure { err ->
            _uiState.update {
                it.copy(
                    aiConnectionTestState = AiConnectionTestState.Error(
                        err.localizedMessage ?: "Cấu hình AI chưa hợp lệ."
                    )
                )
            }
        }
    }

    fun resetExternalAiConfig() {
        aiConfigStore.clearConfig()
        _uiState.update { state ->
            state.copy(
                externalAiConfig = ExternalAiConfig.DEFAULT,
                isCloudGeminiConnected = aiRepository.isCloudGeminiConnected,
                aiConnectionTestState = AiConnectionTestState.Idle,
                bannerErrorMessage = "Đã xóa API Key ngoài và chuyển về chế độ mặc định."
            )
        }
    }

    fun testExternalAiConnection(config: ExternalAiConfig) {
        val validated = ExternalAiUrlValidator.validateConfig(config)
        val clean = validated.getOrElse { err ->
            _uiState.update {
                it.copy(
                    aiConnectionTestState = AiConnectionTestState.Error(
                        err.localizedMessage ?: "Cấu hình chưa hợp lệ."
                    )
                )
            }
            return
        }
        if (!clean.isExternalActive) {
            _uiState.update {
                it.copy(
                    aiConnectionTestState = AiConnectionTestState.Success(
                        message = "Đang chọn chế độ mặc định của ứng dụng (không cần API Key ngoài).",
                        latencyMs = 1L
                    )
                )
            }
            return
        }
        _uiState.update { it.copy(aiConnectionTestState = AiConnectionTestState.Testing) }
        viewModelScope.launch {
            externalAiClient.testConnection(clean)
                .onSuccess { result ->
                    _uiState.update {
                        it.copy(
                            aiConnectionTestState = AiConnectionTestState.Success(
                                message = "Kết nối thành công ${clean.preset.shortName} (${clean.effectiveModelId}) • Phản hồi: \"${result.replyPreview}\"",
                                latencyMs = result.latencyMs
                            )
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            aiConnectionTestState = AiConnectionTestState.Error(
                                err.localizedMessage ?: "Không thể kết nối máy chủ AI."
                            )
                        )
                    }
                }
        }
    }

    fun dismissAiNoticeBanner() {
        _uiState.update { it.copy(showAiNoticeBanner = false) }
    }

    fun clearBannerError() {
        _uiState.update { it.copy(bannerErrorMessage = null) }
    }

    fun signInWithGoogle(activity: Activity) {
        viewModelScope.launch {
            val result = authRepository.signInWithGoogle(activity)
            result.onSuccess { auth ->
                _uiState.update {
                    it.copy(bannerErrorMessage = "Đã đăng nhập tài khoản ${auth.displayName ?: auth.email.orEmpty()}.")
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(bannerErrorMessage = err.localizedMessage ?: "Đăng nhập Google không thành công.")
                }
            }
        }
    }

    fun signInWithEmail(email: String, password: String) {
        if (email.isBlank() || password.length < 6) {
            _uiState.update { it.copy(bannerErrorMessage = "Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.") }
            return
        }
        viewModelScope.launch {
            authRepository.signInWithEmailPassword(email, password)
                .onSuccess { auth ->
                    _uiState.update { it.copy(bannerErrorMessage = "Đã đăng nhập ${auth.email.orEmpty()}.") }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerErrorMessage = err.localizedMessage ?: "Đăng nhập thất bại.") }
                }
        }
    }

    fun registerWithEmail(email: String, password: String, displayName: String) {
        if (email.isBlank() || password.length < 6) {
            _uiState.update { it.copy(bannerErrorMessage = "Vui lòng nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.") }
            return
        }
        viewModelScope.launch {
            authRepository.registerWithEmailPassword(email, password, displayName)
                .onSuccess { auth ->
                    _uiState.update { it.copy(bannerErrorMessage = "Đã tạo tài khoản ${auth.email.orEmpty()}.") }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(bannerErrorMessage = err.localizedMessage ?: "Đăng ký thất bại.") }
                }
        }
    }

    fun signOutAccount() {
        viewModelScope.launch {
            authRepository.signOut()
            _uiState.update { it.copy(bannerErrorMessage = "Đã đăng xuất tài khoản Cloud.") }
        }
    }

    fun syncSeedDataToCloud() {
        val syncedRepo = clanRepository as? FirestoreSyncedClanRepository
        if (syncedRepo == null) {
            _uiState.update { it.copy(bannerErrorMessage = "Chế độ cục bộ chưa kết nối Cloud Firestore.") }
            return
        }
        viewModelScope.launch {
            val isElder = _uiState.value.authState.isAdminElder
            syncedRepo.seedCloudIfEmpty(isElder)
                .onSuccess { count ->
                    val msg = if (count > 0) {
                        "Đã đồng bộ $count bản ghi gia phả lên Cloud Firestore."
                    } else {
                        "Cloud Firestore đã có dữ liệu và đang đồng bộ tự động."
                    }
                    _uiState.update { it.copy(bannerErrorMessage = msg) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(bannerErrorMessage = err.localizedMessage ?: "Không thể đồng bộ lên Cloud Firestore.")
                    }
                }
        }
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

    fun setUiMode(mode: AppUiMode) {
        userPrefs.setUiMode(mode)
        _uiState.update { it.copy(uiMode = mode) }
    }

    fun selectSeniorTab(tab: SeniorTab) {
        _uiState.update { it.copy(selectedSeniorTab = tab) }
    }

    fun toggleHideDeceasedInContacts() {
        val next = !_uiState.value.hideDeceasedInContacts
        userPrefs.setHideDeceasedInContacts(next)
        _uiState.update { it.copy(hideDeceasedInContacts = next) }
    }

    fun setLineageFilter(side: LineageSide?) {
        _uiState.update { it.copy(selectedLineageFilter = side) }
    }

    fun setAiGenealogySheetVisible(visible: Boolean) {
        _uiState.update { state ->
            state.copy(
                showAiGenealogySheet = visible,
                aiGenealogyState = if (!visible) AiGenealogyUiState.Idle else state.aiGenealogyState
            )
        }
    }

    fun resetAiGenealogyState() {
        _uiState.update { it.copy(aiGenealogyState = AiGenealogyUiState.Idle) }
    }

    fun analyzeGenealogyFreeText(rawText: String) {
        if (rawText.trim().length < 4) {
            _uiState.update {
                it.copy(aiGenealogyState = AiGenealogyUiState.Error("Vui lòng nhập ít nhất 1 câu mô tả thông tin gia phả cần cập nhật."))
            }
            return
        }
        _uiState.update { it.copy(aiGenealogyState = AiGenealogyUiState.Analyzing) }
        viewModelScope.launch {
            val state = _uiState.value
            val result = genealogyTextAnalyzer.analyzeText(
                rawInput = rawText,
                existingMembers = state.allMembers,
                activeMember = state.activeMember
            )
            result.onSuccess { extracted ->
                _uiState.update { it.copy(aiGenealogyState = AiGenealogyUiState.Ready(extracted)) }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        aiGenealogyState = AiGenealogyUiState.Error(
                            err.localizedMessage ?: "Không thể phân tích văn bản lúc này."
                        )
                    )
                }
            }
        }
    }

    fun toggleAiGenealogySuggestion(suggestionId: String) {
        _uiState.update { state ->
            val current = state.aiGenealogyState as? AiGenealogyUiState.Ready ?: return@update state
            val updated = current.result.suggestions.map { item ->
                if (item.id == suggestionId) item.copy(isSelected = !item.isSelected) else item
            }
            state.copy(aiGenealogyState = AiGenealogyUiState.Ready(current.result.copy(suggestions = updated)))
        }
    }

    fun updateAiGenealogySuggestionSide(suggestionId: String, side: LineageSide) {
        _uiState.update { state ->
            val current = state.aiGenealogyState as? AiGenealogyUiState.Ready ?: return@update state
            val updated = current.result.suggestions.map { item ->
                if (item.id == suggestionId) item.copy(lineageSide = side) else item
            }
            state.copy(aiGenealogyState = AiGenealogyUiState.Ready(current.result.copy(suggestions = updated)))
        }
    }

    fun updateAiGenealogySuggestion(updatedSuggestion: GenealogySuggestion) {
        _uiState.update { state ->
            val current = state.aiGenealogyState as? AiGenealogyUiState.Ready ?: return@update state
            val updated = current.result.suggestions.map { item ->
                if (item.id == updatedSuggestion.id) updatedSuggestion else item
            }
            state.copy(aiGenealogyState = AiGenealogyUiState.Ready(current.result.copy(suggestions = updated)))
        }
    }

    fun commitSelectedAiGenealogySuggestions() {
        val ready = _uiState.value.aiGenealogyState as? AiGenealogyUiState.Ready ?: return
        val selected = ready.result.suggestions.filter { it.isSelected }
        if (selected.isEmpty()) return

        viewModelScope.launch {
            val currentMembers = _uiState.value.allMembers.toMutableList()
            val nameToId = mutableMapOf<String, String>()
            currentMembers.forEach { m ->
                nameToId[KinshipResolver.normalizeVietnamese(m.fullName)] = m.id
            }

            var savedCount = 0
            // Pass 1: Tạo mới hoặc cập nhật hồ sơ thành viên
            val resolvedIds = mutableMapOf<String, String>()
            for (sug in selected) {
                val existing = sug.matchedExistingMemberId?.let { id ->
                    currentMembers.firstOrNull { it.id == id }
                } ?: currentMembers.firstOrNull {
                    KinshipResolver.normalizeVietnamese(it.fullName) == KinshipResolver.normalizeVietnamese(sug.fullName)
                }

                val targetId = existing?.id ?: "m_${UUID.randomUUID().toString().take(8)}"
                resolvedIds[sug.id] = targetId
                nameToId[KinshipResolver.normalizeVietnamese(sug.fullName)] = targetId

                if (sug.actionType != GenealogyActionType.ADD_RELATIONSHIP || existing == null) {
                    val mergedAliases = ((existing?.aliases.orEmpty()) + sug.aliases).distinct()
                    val cleanPhone = sug.phone.ifBlank { existing?.phone.orEmpty() }
                    val cleanZalo = if (cleanPhone.isNotBlank()) {
                        existing?.zaloLink?.ifBlank { "https://zalo.me/$cleanPhone" } ?: "https://zalo.me/$cleanPhone"
                    } else {
                        existing?.zaloLink.orEmpty()
                    }
                    val cleanFb = sug.facebookUrl.ifBlank { existing?.facebookUrl.orEmpty() }
                    val cleanMsg = sug.messengerUrl.ifBlank {
                        existing?.messengerUrl?.ifBlank {
                            ClanIntentHelper.normalizeMessengerUrl("", cleanFb)
                        } ?: ClanIntentHelper.normalizeMessengerUrl("", cleanFb)
                    }
                    val memorial = if (sug.lunarDay != null && sug.lunarMonth != null) {
                        MemorialInfo(
                            lunarDay = sug.lunarDay.coerceIn(1, 30),
                            lunarMonth = sug.lunarMonth.coerceIn(1, 12),
                            isLeapMonth = sug.isLeapMonth,
                            graveLat = existing?.memorialInfo?.graveLat,
                            graveLng = existing?.memorialInfo?.graveLng,
                            biography = sug.biography.ifBlank { existing?.memorialInfo?.biography.orEmpty() }
                        )
                    } else {
                        existing?.memorialInfo
                    }

                    val member = Member(
                        id = targetId,
                        fullName = existing?.fullName ?: sug.fullName,
                        aliases = mergedAliases,
                        generation = (sug.generation ?: existing?.generation ?: 4).coerceIn(1, 12),
                        isDeceased = sug.isDeceased || (existing?.isDeceased == true),
                        avatarUrl = existing?.avatarUrl.orEmpty(),
                        phone = cleanPhone,
                        zaloLink = cleanZalo,
                        facebookUrl = cleanFb,
                        messengerUrl = cleanMsg,
                        lineageSide = sug.lineageSide,
                        location = sug.location.ifBlank { existing?.location.orEmpty() },
                        occupation = sug.occupation.ifBlank { existing?.occupation.orEmpty() },
                        mentorTags = existing?.mentorTags.orEmpty(),
                        isMentorAvailable = existing?.isMentorAvailable ?: false,
                        memorialInfo = memorial
                    )
                    clanRepository.upsertMember(member)
                    currentMembers.removeAll { it.id == member.id }
                    currentMembers.add(member)
                    savedCount++
                }
            }

            // Pass 2: Nối các mối quan hệ gia phả (kể cả giữa những người vừa mới tạo ở Pass 1)
            for (sug in selected) {
                val memberId = resolvedIds[sug.id] ?: continue
                val relType = sug.relationToAnchor ?: continue
                val anchorId = sug.matchedRelatedMemberId
                    ?: nameToId[KinshipResolver.normalizeVietnamese(sug.relatedMemberName)]
                    ?: KinshipResolver.findMatchingMembers(sug.relatedMemberName, currentMembers).firstOrNull()?.id
                    ?: continue
                if (anchorId == memberId) continue

                val relationship = when (relType) {
                    // sug.fullName là CON của anchor => anchor có CHILD là memberId (hoặc memberId có FATHER/MOTHER là anchor)
                    RelationType.CHILD -> Relationship(
                        id = "r_${UUID.randomUUID().toString().take(8)}",
                        fromMemberId = anchorId,
                        toMemberId = memberId,
                        relationType = RelationType.CHILD
                    )
                    // sug.fullName là BỐ của anchor => anchor có FATHER là memberId
                    RelationType.FATHER -> Relationship(
                        id = "r_${UUID.randomUUID().toString().take(8)}",
                        fromMemberId = anchorId,
                        toMemberId = memberId,
                        relationType = RelationType.FATHER
                    )
                    // sug.fullName là MẸ của anchor => anchor có MOTHER là memberId
                    RelationType.MOTHER -> Relationship(
                        id = "r_${UUID.randomUUID().toString().take(8)}",
                        fromMemberId = anchorId,
                        toMemberId = memberId,
                        relationType = RelationType.MOTHER
                    )
                    RelationType.SPOUSE -> Relationship(
                        id = "r_${UUID.randomUUID().toString().take(8)}",
                        fromMemberId = anchorId,
                        toMemberId = memberId,
                        relationType = RelationType.SPOUSE
                    )
                }
                clanRepository.upsertRelationship(relationship)
            }

            _uiState.update {
                it.copy(
                    showAiGenealogySheet = false,
                    aiGenealogyState = AiGenealogyUiState.Idle,
                    bannerErrorMessage = "Đã lưu $savedCount cập nhật từ AI vào sổ gia phả."
                )
            }
        }
    }

    fun setPhoneContactLinkSheetVisible(visible: Boolean) {
        _uiState.update { it.copy(showPhoneContactLinkSheet = visible) }
    }

    fun linkPhoneContactToFamilyTree(
        fullName: String,
        phone: String,
        alias: String,
        facebookUrl: String,
        location: String,
        lineageSide: LineageSide,
        anchorMemberId: String?,
        role: TreeLinkRole,
        mergeIntoExistingId: String?
    ) {
        val cleanName = fullName.trim()
        if (cleanName.isBlank()) return
        viewModelScope.launch {
            val state = _uiState.value
            val cleanPhone = PhoneContactsHelper.normalizeVietnamesePhone(phone)
            val cleanFb = ClanIntentHelper.normalizeFacebookUrl(facebookUrl)
            val cleanMsg = ClanIntentHelper.normalizeMessengerUrl("", cleanFb)
            val anchor = anchorMemberId?.let { id -> state.allMembers.firstOrNull { it.id == id } }
            val (inferredGen, linkSpec) = PhoneContactsHelper.computeLinkSpec(anchor, role)

            val existing = mergeIntoExistingId?.let { id -> state.allMembers.firstOrNull { it.id == id } }
            val memberId = existing?.id ?: "m_${UUID.randomUUID().toString().take(8)}"

            val aliases = buildList {
                existing?.aliases?.let { addAll(it) }
                if (alias.isNotBlank()) add(alias.trim())
            }.distinct()

            val member = Member(
                id = memberId,
                fullName = existing?.fullName ?: cleanName,
                aliases = aliases,
                generation = existing?.generation ?: inferredGen,
                isDeceased = existing?.isDeceased ?: false,
                avatarUrl = existing?.avatarUrl.orEmpty(),
                phone = cleanPhone.ifBlank { existing?.phone.orEmpty() },
                zaloLink = if (cleanPhone.isNotBlank()) "https://zalo.me/$cleanPhone" else existing?.zaloLink.orEmpty(),
                facebookUrl = cleanFb.ifBlank { existing?.facebookUrl.orEmpty() },
                messengerUrl = cleanMsg.ifBlank { existing?.messengerUrl.orEmpty() },
                lineageSide = lineageSide,
                location = location.trim().ifBlank { existing?.location.orEmpty() },
                occupation = existing?.occupation.orEmpty(),
                mentorTags = existing?.mentorTags.orEmpty(),
                isMentorAvailable = existing?.isMentorAvailable ?: false,
                memorialInfo = existing?.memorialInfo
            )
            clanRepository.upsertMember(member)

            if (anchor != null && anchor.id != memberId) {
                if (role == TreeLinkRole.SIBLING_OF) {
                    // Nối cùng cha/mẹ với anchor nếu có
                    val parentRels = state.relationships.filter {
                        it.fromMemberId == anchor.id &&
                            (it.relationType == RelationType.FATHER || it.relationType == RelationType.MOTHER)
                    }
                    parentRels.forEach { pRel ->
                        clanRepository.upsertRelationship(
                            Relationship(
                                id = "r_${UUID.randomUUID().toString().take(8)}",
                                fromMemberId = memberId,
                                toMemberId = pRel.toMemberId,
                                relationType = pRel.relationType
                            )
                        )
                    }
                } else if (linkSpec != null) {
                    val (_, relType) = linkSpec
                    clanRepository.upsertRelationship(
                        Relationship(
                            id = "r_${UUID.randomUUID().toString().take(8)}",
                            fromMemberId = anchor.id,
                            toMemberId = memberId,
                            relationType = relType
                        )
                    )
                }
            }

            _uiState.update {
                it.copy(
                    showPhoneContactLinkSheet = false,
                    bannerErrorMessage = if (existing != null) {
                        "Đã cập nhật liên hệ cho ${member.fullName} trên cây gia phả."
                    } else {
                        "Đã thêm ${member.fullName} (${lineageSide.shortLabel}) và nối vào cây gia phả."
                    }
                )
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        (clanRepository as? FirestoreSyncedClanRepository)?.stopCloudSync()
        voiceRecorderManager.cancelRecording()
        ttsManager.shutdown()
    }

    class Factory(
        private val clanRepository: ClanRepository,
        private val aiRepository: AiRepository,
        private val voiceRecorderManager: VoiceRecorder,
        private val ttsManager: SpeechSynthesizer,
        private val authRepository: ClanAuthRepository = NoOpClanAuthRepository(),
        private val aiConfigStore: AiProviderConfigStore = InMemoryAiProviderConfigStore(),
        private val externalAiClient: OpenAiCompatibleClient = OpenAiCompatibleClient(),
        private val genealogyTextAnalyzer: GenealogyTextAnalyzer = GenealogyTextAnalyzer(
            isFirebaseReady = aiRepository.isCloudGeminiConnected,
            configStore = aiConfigStore,
            externalClient = externalAiClient
        ),
        private val userPrefs: UserPreferencesStore = InMemoryUserPreferencesStore()
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ChatViewModel(
                clanRepository = clanRepository,
                aiRepository = aiRepository,
                voiceRecorderManager = voiceRecorderManager,
                ttsManager = ttsManager,
                authRepository = authRepository,
                aiConfigStore = aiConfigStore,
                externalAiClient = externalAiClient,
                genealogyTextAnalyzer = genealogyTextAnalyzer,
                userPrefs = userPrefs
            ) as T
        }
    }
}
