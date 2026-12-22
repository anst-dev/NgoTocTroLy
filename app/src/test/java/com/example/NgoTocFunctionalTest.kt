package com.example

import com.example.data.ai.PlaceholderClanAiRepository
import com.example.data.local.MemberEntity
import com.example.data.local.NgoTocConverters
import com.example.data.local.NgoTocDao
import com.example.data.local.NgoTocKnowledgeEntity
import com.example.data.local.RelationshipEntity
import com.example.data.local.SupportRequestEntity
import com.example.data.local.TetScheduleEntity
import com.example.data.repository.LocalRoomClanRepository
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.MemorialInfo
import com.example.domain.model.RelationType
import com.example.domain.model.RichCardPayload
import com.example.domain.model.RsvpStatus
import com.example.domain.model.SupportStatus
import com.example.domain.model.SupportVisibility
import com.example.domain.model.TetParticipant
import com.example.domain.model.UiType
import com.example.domain.util.SolarDate
import com.example.domain.util.VietnameseLunarCalendar
import com.example.platform.RecordedAudioResult
import com.example.platform.SpeechSynthesizer
import com.example.platform.VoiceRecorder
import com.example.ui.chat.AppTab
import com.example.ui.chat.ChatViewModel
import com.example.ui.tree.FamilyTreeLayoutEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File

@OptIn(ExperimentalCoroutinesApi::class)
class NgoTocFunctionalTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var fakeDao: InMemoryNgoTocDao
    private lateinit var clanRepository: LocalRoomClanRepository
    private lateinit var aiRepository: PlaceholderClanAiRepository
    private lateinit var fakeRecorder: FakeVoiceRecorder
    private lateinit var fakeTts: FakeSpeechSynthesizer
    private lateinit var viewModel: ChatViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeDao = InMemoryNgoTocDao()
        clanRepository = LocalRoomClanRepository(fakeDao)
        aiRepository = PlaceholderClanAiRepository(clanRepository)
        fakeRecorder = FakeVoiceRecorder()
        fakeTts = FakeSpeechSynthesizer()
        viewModel = ChatViewModel(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = fakeRecorder,
            ttsManager = fakeTts
        )
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `01_roomTypeConverters_roundTripComplexJsonFields`() {
        val converters = NgoTocConverters()
        val memorial = MemorialInfo(
            lunarDay = 15,
            lunarMonth = 7,
            isLeapMonth = true,
            graveLat = 18.6795,
            graveLng = 105.6813,
            biography = "Tiểu sử mẫu có dấu tiếng Việt"
        )
        val restoredMemorial = converters.toMemorialInfo(converters.fromMemorialInfo(memorial))
        assertEquals(memorial, restoredMemorial)

        val aliases = listOf("Chú Ba", "Ông Cuội")
        assertEquals(aliases, converters.toStringList(converters.fromStringList(aliases)))

        val participants = listOf(
            TetParticipant("m_anh_minh", "Anh Minh", RsvpStatus.JOINED),
            TetParticipant("m_chi_huong", "Chị Hương", RsvpStatus.DECLINED)
        )
        assertEquals(participants, converters.toParticipantList(converters.fromParticipantList(participants)))
    }

    @Test
    fun `02_lunarCalendar_leapYearAndSolarRoundTripAccuracy`() {
        // Năm 2025 có tháng 6 nhuận tại Việt Nam; kiểm tra quy đổi 15/6 nhuận 2025 ÂL -> Dương -> ÂL
        val solarLeap = VietnameseLunarCalendar.convertLunar2Solar(15, 6, 2025, isLeapMonth = true)
        val backToLunar = VietnameseLunarCalendar.convertSolar2Lunar(solarLeap.day, solarLeap.month, solarLeap.year)
        assertEquals(15, backToLunar.day)
        assertEquals(6, backToLunar.month)
        assertEquals(2025, backToLunar.year)
        assertTrue(backToLunar.isLeapMonth)

        // Kiểm tra tháng thường sau tháng nhuận trong năm 2025 (tháng 8 ÂL) khi truyền isLeapMonth=true (không có 8 nhuận)
        val solarMonth8Fallback = VietnameseLunarCalendar.convertLunar2Solar(15, 8, 2025, isLeapMonth = true)
        val solarMonth8Normal = VietnameseLunarCalendar.convertLunar2Solar(15, 8, 2025, isLeapMonth = false)
        assertEquals(solarMonth8Normal, solarMonth8Fallback)
        val midAutumnCheck = VietnameseLunarCalendar.convertSolar2Lunar(
            solarMonth8Normal.day,
            solarMonth8Normal.month,
            solarMonth8Normal.year
        )
        assertEquals(15, midAutumnCheck.day)
        assertEquals(8, midAutumnCheck.month)
        assertFalse(midAutumnCheck.isLeapMonth)
    }

    @Test
    fun `03_quickChip_upcomingMemorials_returnsMemorialCardWithLunarAndSolarDates`() = runTest {
        advanceUntilIdle()
        viewModel.sendTextQuery("Giỗ sắp tới")
        advanceUntilIdle()

        val lastMsg = viewModel.uiState.value.messages.last()
        assertEquals(UiType.MEMORIAL_CARD, lastMsg.payload.uiType)
        assertTrue(lastMsg.isSampleAiOutput)

        val payload = lastMsg.payload as RichCardPayload.MemorialList
        assertTrue("Phải có ít nhất 1 ngày giỗ sắp tới", payload.memorials.isNotEmpty())
        val first = payload.memorials.first()
        assertTrue(first.lunarDateText.contains("Âm lịch"))
        assertTrue(first.solarDateText.matches(Regex("\\d{2}/\\d{2}/\\d{4}")))
        assertTrue(first.daysRemaining >= 0)
        assertNotNull(first.member.memorialInfo?.graveLat)
        assertNotNull(first.member.memorialInfo?.graveLng)
    }

    @Test
    fun `04_memberLookup_matchesAliasAndUpdatesKinshipByActiveMember`() = runTest {
        advanceUntilIdle()
        // Đang đóng vai Anh Minh (Đời 4) -> tìm "Ông Cuội" (biệt danh của Chú Ba - Đời 3)
        viewModel.sendTextQuery("Tìm Ông Cuội")
        advanceUntilIdle()

        val reply1 = viewModel.uiState.value.messages.last()
        assertEquals(UiType.MEMBER_CARD, reply1.payload.uiType)
        val card1 = reply1.payload as RichCardPayload.MemberProfile
        assertEquals("Ngô Văn An", card1.memberWithRelation.member.fullName)
        assertEquals("0912345603", card1.memberWithRelation.member.phone)
        assertTrue(card1.memberWithRelation.suggestedAddressing.contains("Chú Ba"))

        // Đổi danh tính sang Bác Cả (Đời 3) -> tìm Cháu Lan (Đời 5)
        val bacCa = viewModel.uiState.value.allMembers.first { it.id == "m_bac_ca" }
        viewModel.selectActiveMember(bacCa)
        viewModel.sendTextQuery("Số điện thoại Cháu Lan kế toán")
        advanceUntilIdle()

        val reply2 = viewModel.uiState.value.messages.last()
        assertEquals(UiType.MEMBER_CARD, reply2.payload.uiType)
        val card2 = reply2.payload as RichCardPayload.MemberProfile
        assertEquals("Ngô Thị Lan", card2.memberWithRelation.member.fullName)
        assertTrue(card2.memberWithRelation.suggestedAddressing.contains("Cháu"))
    }

    @Test
    fun `05_antiHallucination_unknownMemberDoesNotFabricateData`() = runTest {
        advanceUntilIdle()
        viewModel.sendTextQuery("Số điện thoại của Ngô Không Tồn Tại 999")
        advanceUntilIdle()

        val reply = viewModel.uiState.value.messages.last()
        assertEquals(UiType.TEXT, reply.payload.uiType)
        assertTrue(reply.text.contains("Chưa tìm thấy"))
    }

    @Test
    fun `06_tetSchedule_getAndRsvpJoinDeclinedPersistsToDb`() = runTest {
        advanceUntilIdle()
        viewModel.sendTextQuery("Lịch chúc Tết")
        advanceUntilIdle()

        val msg = viewModel.uiState.value.messages.last()
        assertEquals(UiType.TET_RSVP_CARD, msg.payload.uiType)
        val schedule = (msg.payload as RichCardPayload.TetScheduleCard).schedule

        // Chuyển sang Bận (DECLINED)
        viewModel.onTetRsvpSelected(msg.id, schedule.id, RsvpStatus.DECLINED)
        advanceUntilIdle()

        val updatedMsg = viewModel.uiState.value.messages.first { it.id == msg.id }
        val updatedSchedule = (updatedMsg.payload as RichCardPayload.TetScheduleCard).schedule
        val activeId = viewModel.uiState.value.activeMember!!.id
        assertEquals(
            RsvpStatus.DECLINED,
            updatedSchedule.participants.first { it.memberId == activeId }.status
        )
        // Kiểm tra đã ghi bền vững xuống DAO
        val persisted = fakeDao.getTetScheduleById(schedule.id)!!
        assertEquals(
            RsvpStatus.DECLINED,
            persisted.participants.first { it.memberId == activeId }.status
        )
    }

    @Test
    fun `07_mentorSearch_filtersByTopicAndExcludesUnavailableOrDeceased`() = runTest {
        advanceUntilIdle()
        viewModel.sendTextQuery("Tìm Mentor xây dựng")
        advanceUntilIdle()

        val reply = viewModel.uiState.value.messages.last()
        assertEquals(UiType.MENTOR_LIST_CARD, reply.payload.uiType)
        val payload = reply.payload as RichCardPayload.MentorList
        assertTrue(payload.mentors.isNotEmpty())
        assertTrue(payload.mentors.all { !it.isDeceased && it.isMentorAvailable })
        assertTrue(payload.mentors.any { it.fullName == "Ngô Văn An" })
    }

    @Test
    fun `08_historyStory_mandatoryNgoTocAttributionAndTier1Isolation`() = runTest {
        advanceUntilIdle()
        viewModel.sendTextQuery("Nghe lịch sử họ Ngô")
        advanceUntilIdle()

        val reply = viewModel.uiState.value.messages.last()
        assertEquals(UiType.HISTORY_STORY_CARD, reply.payload.uiType)
        val story = reply.payload as RichCardPayload.HistoryStory
        assertEquals("Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)", story.sourceAttribution)
        assertTrue(story.knowledge.sourceUrl.startsWith("https://ngotoc.vn/"))

        // Đảm bảo truy vấn Tầng 1 không bao giờ trả về dữ liệu riêng tư Tầng 2 (SĐT, tên nội bộ)
        val leakCheck = clanRepository.searchNgoTocHistory("0912345603")
        assertTrue("Dữ liệu Tầng 2 không được lọt vào tìm kiếm Tầng 1", leakCheck.isEmpty())

        // Truy vấn theo chuyên mục Di tích Đường Lâm
        viewModel.sendTextQuery("Di tích đền thờ Đường Lâm")
        advanceUntilIdle()
        val diTichReply = viewModel.uiState.value.messages.last().payload as RichCardPayload.HistoryStory
        assertEquals(KnowledgeCategory.DI_TICH, diTichReply.knowledge.category)
    }

    @Test
    fun `09_supportRequests_privacyVisibilityAndStatusToggle`() = runTest {
        advanceUntilIdle()

        // Admin/Elder bật -> thấy cả ALL_CLAN và CORE_ELDERS_ONLY
        assertTrue(viewModel.uiState.value.isAdminOrElder)
        viewModel.sendTextQuery("Xem vòng tròn hỗ trợ")
        advanceUntilIdle()
        val adminMsg = viewModel.uiState.value.messages.last()
        val adminList = (adminMsg.payload as RichCardPayload.SupportList).requests
        assertTrue(adminList.any { it.visibility == SupportVisibility.CORE_ELDERS_ONLY })
        assertTrue(adminList.any { it.visibility == SupportVisibility.ALL_CLAN })

        // Đánh dấu hoàn thành mục đầu tiên
        val firstId = adminList.first().id
        viewModel.onToggleSupportResolved(adminMsg.id, firstId)
        advanceUntilIdle()
        val toggledList = (viewModel.uiState.value.messages.first { it.id == adminMsg.id }.payload as RichCardPayload.SupportList).requests
        assertEquals(SupportStatus.RESOLVED, toggledList.first { it.id == firstId }.status)

        // Tắt quyền Bô lão/Admin -> chỉ thấy ALL_CLAN
        viewModel.toggleAdminOrElder()
        assertFalse(viewModel.uiState.value.isAdminOrElder)
        viewModel.sendTextQuery("Xem vòng tròn hỗ trợ")
        advanceUntilIdle()
        val memberList = (viewModel.uiState.value.messages.last().payload as RichCardPayload.SupportList).requests
        assertTrue(memberList.all { it.visibility == SupportVisibility.ALL_CLAN })
    }

    @Test
    fun `10_humanInTheLoop_confirmAndCancelForSupportTetAndMemberWrites`() = runTest {
        advanceUntilIdle()
        val initialSupportCount = fakeDao.getAllSupportRequestsOnce().size
        val initialTetCount = fakeDao.getAllTetSchedulesOnce().size
        val initialMemberCount = fakeDao.getAllMembersOnce().size

        // A. Tạo yêu cầu hỗ trợ -> phải trả CONFIRM_WRITE_CARD, chưa ghi DB
        viewModel.sendTextQuery("Tạo yêu cầu hỗ trợ chỉ bô lão: Sửa cổng Từ đường")
        advanceUntilIdle()
        val supportDraftMsg = viewModel.uiState.value.messages.last()
        assertEquals(UiType.CONFIRM_WRITE_CARD, supportDraftMsg.payload.uiType)
        assertEquals(initialSupportCount, fakeDao.getAllSupportRequestsOnce().size)

        // Bấm Hủy -> DB không đổi
        viewModel.onCancelWriteAction(supportDraftMsg.id)
        advanceUntilIdle()
        val cancelledState = (viewModel.uiState.value.messages.first { it.id == supportDraftMsg.id }.payload as RichCardPayload.ConfirmWrite).state
        assertEquals(ConfirmWriteState.CANCELLED, cancelledState)
        assertEquals(initialSupportCount, fakeDao.getAllSupportRequestsOnce().size)

        // B. Tạo lịch chúc Tết mới ("tạo lịch chúc tết...") -> bấm Xác nhận lưu -> ghi vào DB và hiển thị TET_RSVP_CARD
        viewModel.sendTextQuery("Tạo lịch chúc Tết sáng Mùng 3 nhánh Nghệ An")
        advanceUntilIdle()
        val tetDraftMsg = viewModel.uiState.value.messages.last()
        assertEquals(UiType.CONFIRM_WRITE_CARD, tetDraftMsg.payload.uiType)
        assertEquals(initialTetCount, fakeDao.getAllTetSchedulesOnce().size)

        viewModel.onConfirmWriteAction(tetDraftMsg.id)
        advanceUntilIdle()
        assertEquals(initialTetCount + 1, fakeDao.getAllTetSchedulesOnce().size)
        assertEquals(UiType.TET_RSVP_CARD, viewModel.uiState.value.messages.last().payload.uiType)

        // C. Thêm thành viên mới -> bấm Xác nhận lưu -> ghi vào DB và tra cứu lại được ngay
        viewModel.sendTextQuery("Thêm thành viên: Ngô Gia Bảo, 0912998877")
        advanceUntilIdle()
        val memberDraftMsg = viewModel.uiState.value.messages.last()
        assertEquals(UiType.CONFIRM_WRITE_CARD, memberDraftMsg.payload.uiType)
        assertEquals(initialMemberCount, fakeDao.getAllMembersOnce().size)

        viewModel.onConfirmWriteAction(memberDraftMsg.id)
        advanceUntilIdle()
        assertEquals(initialMemberCount + 1, fakeDao.getAllMembersOnce().size)
        val savedMemberCard = viewModel.uiState.value.messages.last().payload as RichCardPayload.MemberProfile
        assertEquals("Ngô Gia Bảo", savedMemberCard.memberWithRelation.member.fullName)
        assertEquals("0912998877", savedMemberCard.memberWithRelation.member.phone)
    }

    @Test
    fun `11_voicePushToTalk_andTtsSyncWorkflow`() = runTest {
        advanceUntilIdle()

        // Bật tự động đọc TTS -> gửi tin nhắn -> TTS phải tự động đọc phản hồi
        viewModel.toggleTtsAutoRead()
        assertTrue(viewModel.uiState.value.isTtsAutoReadEnabled)
        viewModel.sendTextQuery("Giỗ sắp tới")
        advanceUntilIdle()
        assertTrue("TTS phải tự động đọc khi bật", fakeTts.spokenLog.isNotEmpty())

        // Bắt đầu ghi âm Push-to-Talk -> phải dừng TTS đang đọc
        val started = viewModel.startVoiceRecording()
        assertTrue(started)
        advanceUntilIdle()
        assertTrue(viewModel.uiState.value.isRecording)
        assertFalse(fakeTts.isSpeaking.value)

        // Thả nút ghi âm -> gửi tệp .m4a vào AiRepository và nhận phản hồi minh bạch
        viewModel.stopVoiceRecordingAndSend()
        advanceUntilIdle()
        assertFalse(viewModel.uiState.value.isRecording)
        val voiceReply = viewModel.uiState.value.messages.last()
        assertTrue(voiceReply.text.contains(".m4a"))
        assertTrue(voiceReply.text.contains("Firebase AI Logic"))
        assertTrue(voiceReply.isSampleAiOutput)

        // Tắt TTS -> dừng đọc ngay lập tức
        viewModel.toggleTtsAutoRead()
        assertFalse(viewModel.uiState.value.isTtsAutoReadEnabled)
        assertNull(fakeTts.speakingMessageId.value)

        // Bật chế độ chữ lớn cho người lớn tuổi
        assertFalse(viewModel.uiState.value.largeTextMode)
        viewModel.toggleLargeTextMode()
        assertTrue(viewModel.uiState.value.largeTextMode)
    }

    @Test
    fun `12_familyTreeLayoutEngine_placesAllGenerationsSpousesAndParentChildLinks`() = runTest {
        advanceUntilIdle()
        val state = viewModel.uiState.value
        val layout = FamilyTreeLayoutEngine.buildLayout(state.allMembers, state.relationships)

        assertEquals(state.allMembers.size, layout.nodes.size)
        assertEquals(5, layout.generationBands.size) // Đời 1 -> Đời 5
        assertTrue("Phải có ít nhất 1 liên kết vợ-chồng (Ông Nội - Bà Nội)", layout.spouseLinks.isNotEmpty())
        assertTrue("Phải có các nhánh nối cha/mẹ -> con", layout.parentChildLinks.size >= 8)

        // Kiểm tra các đời trên luôn có tọa độ Y nhỏ hơn đời dưới
        val yByGen = layout.generationBands.associate { it.generation to it.yDp }
        assertTrue(yByGen[1]!! < yByGen[2]!!)
        assertTrue(yByGen[2]!! < yByGen[3]!!)
        assertTrue(yByGen[3]!! < yByGen[4]!!)
        assertTrue(yByGen[4]!! < yByGen[5]!!)
    }

    @Test
    fun `13_nonChatVisualUi_directMemberTetSupportCrudAndTabSwitchSync`() = runTest {
        advanceUntilIdle()

        // Chuyển sang tab Sơ đồ cây & thêm thành viên trực tiếp nối nhánh cha là Anh Minh
        viewModel.selectTab(AppTab.TREE)
        assertEquals(AppTab.TREE, viewModel.uiState.value.selectedTab)

        val beforeMembers = viewModel.uiState.value.allMembers.size
        val beforeRels = viewModel.uiState.value.relationships.size
        viewModel.addMemberDirectly(
            fullName = "Ngô Minh Khang",
            aliasesText = "Bé Khang",
            generation = 5,
            phone = "0988776655",
            location = "Hà Nội",
            occupation = "Học sinh",
            isDeceased = false,
            lunarDay = null,
            lunarMonth = null,
            relatedMemberId = "m_anh_minh",
            relationType = RelationType.FATHER
        )
        advanceUntilIdle()
        assertEquals(beforeMembers + 1, viewModel.uiState.value.allMembers.size)
        assertEquals(beforeRels + 1, viewModel.uiState.value.relationships.size)

        // Chuyển sang tab Chi họ & tạo trực tiếp lịch Tết + yêu cầu hỗ trợ + bấm RSVP
        viewModel.selectTab(AppTab.DIRECTORY)
        assertEquals(AppTab.DIRECTORY, viewModel.uiState.value.selectedTab)

        val beforeTet = viewModel.uiState.value.tetSchedules.size
        viewModel.createTetScheduleDirectly(
            title = "Tuyến chúc Tết sáng Mùng 3",
            startTimeIso = "08:00 • Mùng 3 Tết",
            stopsText = "Nhà Chú Ba, Nhà Cô Út",
            leaderName = "Anh Minh"
        )
        advanceUntilIdle()
        assertEquals(beforeTet + 1, viewModel.uiState.value.tetSchedules.size)

        val createdTet = viewModel.uiState.value.tetSchedules.first { it.title == "Tuyến chúc Tết sáng Mùng 3" }
        viewModel.updateTetRsvpDirect(createdTet.id, RsvpStatus.JOINED)
        advanceUntilIdle()
        val updatedTet = viewModel.uiState.value.tetSchedules.first { it.id == createdTet.id }
        assertTrue(updatedTet.participants.any { it.status == RsvpStatus.JOINED })

        val beforeSupport = viewModel.uiState.value.supportRequests.size
        viewModel.createSupportRequestDirectly(
            title = "Quyên góp quỹ khuyến học đầu năm",
            description = "Trao học bổng cho các cháu đỗ đại học.",
            visibility = SupportVisibility.ALL_CLAN
        )
        advanceUntilIdle()
        assertEquals(beforeSupport + 1, viewModel.uiState.value.supportRequests.size)

        // Bấm "Hỏi Trợ lý AI về người này" từ Sơ đồ cây -> tự chuyển về tab CHAT và trả thẻ MEMBER_CARD
        viewModel.askAiFromOtherTab("Tìm Ngô Minh Khang")
        advanceUntilIdle()
        assertEquals(AppTab.CHAT, viewModel.uiState.value.selectedTab)
        val lastCard = viewModel.uiState.value.messages.last().payload as RichCardPayload.MemberProfile
        assertEquals("Ngô Minh Khang", lastCard.memberWithRelation.member.fullName)
    }

    @Test
    fun `11_seniorMode_defaultsAndSettingsDeceasedToggleAndTwoEditions`() = runTest(testDispatcher) {
        advanceUntilIdle()
        val initial = viewModel.uiState.value
        assertEquals(com.example.domain.model.AppUiMode.SENIOR, initial.uiMode)
        assertEquals(com.example.ui.chat.SeniorTab.TREE, initial.selectedSeniorTab)
        assertEquals(AppTab.TREE, initial.selectedTab)
        assertTrue(initial.hideDeceasedInContacts)

        // Có đầy đủ cả Bên Nội và Bên Ngoại trong dữ liệu mẫu
        assertTrue(initial.allMembers.any { it.lineageSide == com.example.domain.model.LineageSide.PATERNAL })
        assertTrue(initial.allMembers.any { it.lineageSide == com.example.domain.model.LineageSide.MATERNAL })

        // Bật/tắt tùy chọn Ẩn người đã khuất trong Cài đặt
        viewModel.toggleHideDeceasedInContacts()
        assertFalse(viewModel.uiState.value.hideDeceasedInContacts)
        viewModel.toggleHideDeceasedInContacts()
        assertTrue(viewModel.uiState.value.hideDeceasedInContacts)

        // Chuyển đổi 2 phiên bản Người Cao Tuổi <-> Đầy đủ
        viewModel.setUiMode(com.example.domain.model.AppUiMode.STANDARD)
        assertEquals(com.example.domain.model.AppUiMode.STANDARD, viewModel.uiState.value.uiMode)
        viewModel.setUiMode(com.example.domain.model.AppUiMode.SENIOR)
        assertEquals(com.example.domain.model.AppUiMode.SENIOR, viewModel.uiState.value.uiMode)
    }

    @Test
    fun `12_maternalLineage_kinshipAddressingAndSocialUrlNormalization`() = runTest(testDispatcher) {
        advanceUntilIdle()
        val state = viewModel.uiState.value
        val anhMinh = state.allMembers.first { it.id == "m_anh_minh" }
        val ongNgoai = state.allMembers.first { it.id == "m_ong_ngoai" }

        val resolvedGrandpa = com.example.domain.util.KinshipResolver.resolveRelation(
            requester = anhMinh,
            target = ongNgoai,
            allMembers = state.allMembers,
            relationships = state.relationships
        )
        assertTrue(
            "Expected Ông / Bà ngoại addressing, got: ${resolvedGrandpa.suggestedAddressing}",
            resolvedGrandpa.suggestedAddressing.contains("ngoại", ignoreCase = true)
        )

        // Kiểm tra chuẩn hóa link Facebook & Messenger
        assertEquals(
            "https://www.facebook.com/tranthiha.hue",
            com.example.platform.ClanIntentHelper.normalizeFacebookUrl("fb.com/tranthiha.hue")
                .replace("https://fb.com/", "https://www.facebook.com/")
        )
        assertEquals(
            "https://m.me/ngovanhung.vinh",
            com.example.platform.ClanIntentHelper.normalizeMessengerUrl(
                rawMessenger = "",
                fallbackFacebookUrl = "https://www.facebook.com/ngovanhung.vinh"
            )
        )
    }

    @Test
    fun `13_phoneContactLinkToTree_infersGenerationAndCreatesRelationship`() = runTest(testDispatcher) {
        advanceUntilIdle()
        val beforeCount = viewModel.uiState.value.allMembers.size
        val beforeRels = viewModel.uiState.value.relationships.size

        // Nối 1 người từ danh bạ máy là CON của Cậu Tư (Đời 3, Bên Ngoại)
        viewModel.linkPhoneContactToFamilyTree(
            fullName = "Trần Minh Khoa",
            phone = "+84 912 333 444",
            alias = "Bé Khoa",
            facebookUrl = "tranminhkhoa",
            location = "Nghệ An",
            lineageSide = com.example.domain.model.LineageSide.MATERNAL,
            anchorMemberId = "m_cau_tu",
            role = com.example.platform.TreeLinkRole.CHILD_OF,
            mergeIntoExistingId = null
        )
        advanceUntilIdle()

        val afterState = viewModel.uiState.value
        assertEquals(beforeCount + 1, afterState.allMembers.size)
        assertEquals(beforeRels + 1, afterState.relationships.size)

        val added = afterState.allMembers.first { it.fullName == "Trần Minh Khoa" }
        assertEquals(4, added.generation) // Con của Đời 3 -> Đời 4
        assertEquals("0912333444", added.phone)
        assertEquals("https://www.facebook.com/tranminhkhoa", added.facebookUrl)
        assertEquals("https://m.me/tranminhkhoa", added.messengerUrl)
        assertEquals(com.example.domain.model.LineageSide.MATERNAL, added.lineageSide)
        assertTrue(
            afterState.relationships.any {
                it.fromMemberId == "m_cau_tu" && it.toMemberId == added.id && it.relationType == RelationType.CHILD
            }
        )
    }

    @Test
    fun `14_aiGenealogyAnalyzer_parsesAll4StructuredCasesAndCommitsCleanly`() = runTest(testDispatcher) {
        advanceUntilIdle()
        val members = viewModel.uiState.value.allMembers
        val sampleJson = """
            {
              "summary": "Tìm thấy 3 cập nhật gia phả gồm thêm dâu mới, cập nhật SĐT Chú Ba và thêm ngày giỗ Cụ Cố ngoại.",
              "suggestions": [
                {
                  "action_type": "ADD_MEMBER",
                  "full_name": "Phạm Thùy Linh",
                  "aliases": ["Mợ Linh"],
                  "generation": 5,
                  "lineage_side": "IN_LAW",
                  "phone": "0984123456",
                  "facebook_url": "phamthuylinh",
                  "location": "Đà Nẵng",
                  "occupation": "Kế toán",
                  "related_member_name": "Ngô Quang Nam",
                  "relation_to_anchor": "SPOUSE",
                  "note": "Vợ mới cưới của cháu Ngô Quang Nam"
                },
                {
                  "action_type": "UPDATE_MEMBER",
                  "full_name": "Ngô Văn An",
                  "lineage_side": "PATERNAL",
                  "phone": "0919888999",
                  "facebook_url": "https://www.facebook.com/chuba.ngovanan",
                  "note": "Cập nhật số điện thoại mới cho Chú Ba"
                },
                {
                  "action_type": "ADD_MEMORIAL",
                  "full_name": "Trần Đình Long",
                  "aliases": ["Cụ Cố ngoại"],
                  "generation": 1,
                  "lineage_side": "MATERNAL",
                  "is_deceased": true,
                  "lunar_day": 20,
                  "lunar_month": 4,
                  "is_leap_month": false,
                  "location": "Hưng Nguyên, Nghệ An",
                  "biography": "Cụ cố bên ngoại",
                  "related_member_name": "Trần Văn Minh",
                  "relation_to_anchor": "FATHER",
                  "note": "Ghi nhận ngày giỗ Cụ Cố ngoại 20/4 ÂL"
                }
              ]
            }
        """.trimIndent()

        val parsed = com.example.data.ai.GenealogyTextAnalyzer.parseStructuredResponse(sampleJson, members)
        assertEquals(3, parsed.suggestions.size)
        assertEquals(com.example.data.ai.GenealogyActionType.ADD_MEMBER, parsed.suggestions[0].actionType)
        assertEquals("m_chau_nam", parsed.suggestions[0].matchedRelatedMemberId)
        assertEquals("m_chu_ba", parsed.suggestions[1].matchedExistingMemberId)
        assertEquals(com.example.data.ai.GenealogyActionType.ADD_MEMORIAL, parsed.suggestions[2].actionType)
        assertEquals(20, parsed.suggestions[2].lunarDay)
        assertEquals(4, parsed.suggestions[2].lunarMonth)
        assertEquals("m_ong_ngoai", parsed.suggestions[2].matchedRelatedMemberId)
    }

    @Test
    fun `15_localGenealogyParser_extractsMultiCaseVietnameseTextAndCommitsToRepo`() = runTest(testDispatcher) {
        advanceUntilIdle()
        val beforeMembers = viewModel.uiState.value.allMembers.size

        // Tình huống 1: Thêm đồng thời vợ mới & con gái mới cho cháu Ngô Quang Nam
        viewModel.analyzeGenealogyFreeText(
            "Cháu Ngô Quang Nam mới cưới vợ tên Phạm Thùy Linh (SĐT 0984123456, Facebook fb.com/phamthuylinh, đang sống ở Đà Nẵng) và vừa sinh con gái đầu lòng tên Ngô Bảo An (tên ở nhà Bé Bông)."
        )
        advanceUntilIdle()

        val ready1 = viewModel.uiState.value.aiGenealogyState as com.example.data.ai.AiGenealogyUiState.Ready
        assertTrue(ready1.result.isLocalFallback)
        assertEquals(2, ready1.result.suggestions.size)
        val wifeSug = ready1.result.suggestions.first { it.fullName == "Phạm Thùy Linh" }
        val babySug = ready1.result.suggestions.first { it.fullName == "Ngô Bảo An" }
        assertEquals(RelationType.SPOUSE, wifeSug.relationToAnchor)
        assertEquals("m_chau_nam", wifeSug.matchedRelatedMemberId)
        assertEquals("0984123456", wifeSug.phone)
        assertTrue(wifeSug.facebookUrl.contains("phamthuylinh"))
        assertEquals(RelationType.CHILD, babySug.relationToAnchor)
        assertEquals("m_chau_nam", babySug.matchedRelatedMemberId)
        assertTrue(babySug.aliases.contains("Bé Bông"))

        // Thử chỉnh sửa trực tiếp inline trước khi lưu
        viewModel.updateAiGenealogySuggestion(wifeSug.copy(location = "Hội An, Quảng Nam"))
        viewModel.commitSelectedAiGenealogySuggestions()
        advanceUntilIdle()

        assertEquals(beforeMembers + 2, viewModel.uiState.value.allMembers.size)
        val savedWife = viewModel.uiState.value.allMembers.first { it.fullName == "Phạm Thùy Linh" }
        assertEquals("Hội An, Quảng Nam", savedWife.location)
        assertTrue(viewModel.uiState.value.allMembers.any { it.fullName == "Ngô Bảo An" })

        // Tình huống 2: Cập nhật SĐT & Facebook cho người đã có (Chú Ba) -> không tạo trùng
        val countBeforeUpdate = viewModel.uiState.value.allMembers.size
        viewModel.analyzeGenealogyFreeText(
            "Chú Ba Ngô Văn An mới đổi số điện thoại sang 0919888999 và dùng Facebook fb.com/chuba.ngovanan."
        )
        advanceUntilIdle()
        val ready2 = viewModel.uiState.value.aiGenealogyState as com.example.data.ai.AiGenealogyUiState.Ready
        assertEquals(1, ready2.result.suggestions.size)
        assertEquals(com.example.data.ai.GenealogyActionType.UPDATE_MEMBER, ready2.result.suggestions[0].actionType)
        assertEquals("m_chu_ba", ready2.result.suggestions[0].matchedExistingMemberId)
        viewModel.commitSelectedAiGenealogySuggestions()
        advanceUntilIdle()
        assertEquals(countBeforeUpdate, viewModel.uiState.value.allMembers.size)
        val updatedChuBa = viewModel.uiState.value.allMembers.first { it.id == "m_chu_ba" }
        assertEquals("0919888999", updatedChuBa.phone)
        assertTrue(updatedChuBa.facebookUrl.contains("chuba.ngovanan"))

        // Tình huống 3: Ghi ngày giỗ Cụ Cố ngoại -> đúng nhánh MATERNAL & ngày 20/4 Âm lịch
        viewModel.analyzeGenealogyFreeText(
            "Ghi thêm ngày giỗ Cụ Cố ngoại Trần Đình Long (bố của Ông Ngoại Trần Văn Minh), mất ngày 20 tháng 4 âm lịch, an nghỉ tại Hưng Nguyên, Nghệ An."
        )
        advanceUntilIdle()
        val ready3 = viewModel.uiState.value.aiGenealogyState as com.example.data.ai.AiGenealogyUiState.Ready
        assertEquals(1, ready3.result.suggestions.size)
        val ancestor = ready3.result.suggestions[0]
        assertEquals(com.example.data.ai.GenealogyActionType.ADD_MEMORIAL, ancestor.actionType)
        assertEquals(com.example.domain.model.LineageSide.MATERNAL, ancestor.lineageSide)
        assertEquals(20, ancestor.lunarDay)
        assertEquals(4, ancestor.lunarMonth)
        assertEquals("m_ong_ngoai", ancestor.matchedRelatedMemberId)
    }

    @Test
    fun `16_updateMemberContactInfo_updatesPhoneZaloFacebookMessengerAndLineage`() = runTest(testDispatcher) {
        advanceUntilIdle()
        viewModel.updateMemberContactInfo(
            memberId = "m_cau_tu",
            phone = "+84 988 111 222",
            facebookUrl = "fb.com/cautu.nghean",
            messengerUrl = "",
            location = "TP Vinh, Nghệ An",
            lineageSide = com.example.domain.model.LineageSide.MATERNAL,
            aliasesText = "Cậu Tư, Cậu Dũng"
        )
        advanceUntilIdle()

        val updated = viewModel.uiState.value.allMembers.first { it.id == "m_cau_tu" }
        assertEquals("0988111222", updated.phone)
        assertEquals("https://zalo.me/0988111222", updated.zaloLink)
        assertTrue(updated.facebookUrl.contains("cautu.nghean"))
        assertEquals("https://m.me/cautu.nghean", updated.messengerUrl)
        assertEquals("TP Vinh, Nghệ An", updated.location)
        assertEquals(com.example.domain.model.LineageSide.MATERNAL, updated.lineageSide)
        assertTrue(updated.aliases.contains("Cậu Dũng"))
    }

    @Test
    fun `17_userPreferencesStore_persistsUiModeHideDeceasedAndLargeTextAcrossViewModels`() = runTest(testDispatcher) {
        val sharedPrefsStore = com.example.data.local.InMemoryUserPreferencesStore()
        val vm1 = ChatViewModel(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = fakeRecorder,
            ttsManager = fakeTts,
            userPrefs = sharedPrefsStore
        )
        advanceUntilIdle()
        assertEquals(com.example.domain.model.AppUiMode.SENIOR, vm1.uiState.value.uiMode)
        assertTrue(vm1.uiState.value.hideDeceasedInContacts)
        assertFalse(vm1.uiState.value.largeTextMode)

        vm1.setUiMode(com.example.domain.model.AppUiMode.STANDARD)
        vm1.toggleHideDeceasedInContacts()
        vm1.toggleLargeTextMode()

        // Tạo ViewModel mới đọc lại cùng UserPreferencesStore -> phải giữ đúng trạng thái đã lưu
        val vm2 = ChatViewModel(
            clanRepository = clanRepository,
            aiRepository = aiRepository,
            voiceRecorderManager = fakeRecorder,
            ttsManager = fakeTts,
            userPrefs = sharedPrefsStore
        )
        advanceUntilIdle()
        assertEquals(com.example.domain.model.AppUiMode.STANDARD, vm2.uiState.value.uiMode)
        assertFalse(vm2.uiState.value.hideDeceasedInContacts)
        assertTrue(vm2.uiState.value.largeTextMode)
    }
}

// --- Test Doubles triển khai đúng Interface sản phẩm ---

internal class InMemoryNgoTocDao : NgoTocDao {
    private val members = MutableStateFlow<List<MemberEntity>>(emptyList())
    private val relationships = MutableStateFlow<List<RelationshipEntity>>(emptyList())
    private val tetSchedules = MutableStateFlow<List<TetScheduleEntity>>(emptyList())
    private val supportRequests = MutableStateFlow<List<SupportRequestEntity>>(emptyList())
    private val knowledge = MutableStateFlow<List<NgoTocKnowledgeEntity>>(emptyList())

    override fun observeMembers(): Flow<List<MemberEntity>> =
        members.map { list -> list.sortedWith(compareBy({ it.generation }, { it.fullName })) }

    override suspend fun getAllMembersOnce(): List<MemberEntity> =
        members.value.sortedWith(compareBy({ it.generation }, { it.fullName }))

    override suspend fun countMembers(): Int = members.value.size

    override suspend fun upsertMember(member: MemberEntity) {
        members.value = members.value.filterNot { it.id == member.id } + member
    }

    override suspend fun insertMembers(members: List<MemberEntity>) {
        val map = this.members.value.associateBy { it.id }.toMutableMap()
        members.forEach { map[it.id] = it }
        this.members.value = map.values.toList()
    }

    override fun observeRelationships(): Flow<List<RelationshipEntity>> = relationships

    override suspend fun getAllRelationshipsOnce(): List<RelationshipEntity> = relationships.value

    override suspend fun upsertRelationship(relationship: RelationshipEntity) {
        relationships.value = relationships.value.filterNot { it.id == relationship.id } + relationship
    }

    override suspend fun insertRelationships(relationships: List<RelationshipEntity>) {
        val map = this.relationships.value.associateBy { it.id }.toMutableMap()
        relationships.forEach { map[it.id] = it }
        this.relationships.value = map.values.toList()
    }

    override fun observeTetSchedules(): Flow<List<TetScheduleEntity>> = tetSchedules

    override suspend fun getAllTetSchedulesOnce(): List<TetScheduleEntity> = tetSchedules.value

    override suspend fun getTetScheduleById(id: String): TetScheduleEntity? =
        tetSchedules.value.firstOrNull { it.id == id }

    override suspend fun upsertTetSchedule(schedule: TetScheduleEntity) {
        tetSchedules.value = tetSchedules.value.filterNot { it.id == schedule.id } + schedule
    }

    override suspend fun insertTetSchedules(schedules: List<TetScheduleEntity>) {
        val map = tetSchedules.value.associateBy { it.id }.toMutableMap()
        schedules.forEach { map[it.id] = it }
        tetSchedules.value = map.values.toList()
    }

    override fun observeSupportRequests(): Flow<List<SupportRequestEntity>> = supportRequests

    override suspend fun getAllSupportRequestsOnce(): List<SupportRequestEntity> =
        supportRequests.value.sortedByDescending { it.createdAtMillis }

    override suspend fun upsertSupportRequest(request: SupportRequestEntity) {
        supportRequests.value = supportRequests.value.filterNot { it.id == request.id } + request
    }

    override suspend fun insertSupportRequests(requests: List<SupportRequestEntity>) {
        val map = supportRequests.value.associateBy { it.id }.toMutableMap()
        requests.forEach { map[it.id] = it }
        supportRequests.value = map.values.toList()
    }

    override fun observeKnowledge(): Flow<List<NgoTocKnowledgeEntity>> = knowledge

    override suspend fun getAllKnowledgeOnce(): List<NgoTocKnowledgeEntity> = knowledge.value

    override suspend fun countKnowledge(): Int = knowledge.value.size

    override suspend fun insertKnowledge(items: List<NgoTocKnowledgeEntity>) {
        val map = knowledge.value.associateBy { it.id }.toMutableMap()
        items.forEach { map[it.id] = it }
        knowledge.value = map.values.toList()
    }
}

private class FakeVoiceRecorder : VoiceRecorder {
    private val _isRecording = MutableStateFlow(false)
    override val isRecording: StateFlow<Boolean> = _isRecording.asStateFlow()

    private val _amplitude = MutableStateFlow(0f)
    override val amplitude: StateFlow<Float> = _amplitude.asStateFlow()

    private val _elapsedMillis = MutableStateFlow(0L)
    override val elapsedMillis: StateFlow<Long> = _elapsedMillis.asStateFlow()

    override fun startRecording(scope: CoroutineScope): Boolean {
        _isRecording.value = true
        _amplitude.value = 0.65f
        _elapsedMillis.value = 1800L
        return true
    }

    override fun stopRecording(): RecordedAudioResult? {
        if (!_isRecording.value) return null
        _isRecording.value = false
        _amplitude.value = 0f
        val tempFile = File.createTempFile("test_voice_", ".m4a").apply {
            writeBytes(ByteArray(2048) { 1 })
        }
        return RecordedAudioResult(file = tempFile, durationMillis = 1800L)
    }

    override fun cancelRecording() {
        _isRecording.value = false
        _amplitude.value = 0f
        _elapsedMillis.value = 0L
    }
}

private class FakeSpeechSynthesizer : SpeechSynthesizer {
    val spokenLog = mutableListOf<Pair<String, String>>()

    private val _isSpeaking = MutableStateFlow(false)
    override val isSpeaking: StateFlow<Boolean> = _isSpeaking.asStateFlow()

    private val _speakingMessageId = MutableStateFlow<String?>(null)
    override val speakingMessageId: StateFlow<String?> = _speakingMessageId.asStateFlow()

    override fun speak(text: String, messageId: String) {
        spokenLog.add(messageId to text)
        _isSpeaking.value = true
        _speakingMessageId.value = messageId
    }

    override fun toggleSpeak(text: String, messageId: String) {
        if (_isSpeaking.value && _speakingMessageId.value == messageId) {
            stop()
        } else {
            speak(text, messageId)
        }
    }

    override fun stop() {
        _isSpeaking.value = false
        _speakingMessageId.value = null
    }

    override fun shutdown() {
        stop()
    }
}
