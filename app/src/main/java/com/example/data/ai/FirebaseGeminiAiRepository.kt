package com.example.data.ai

import com.example.data.repository.ClanRepository
import com.example.domain.model.ChatMessage
import com.example.domain.model.ConfirmWriteState
import com.example.domain.model.KnowledgeCategory
import com.example.domain.model.Member
import com.example.domain.model.MemorialInfo
import com.example.domain.model.MessageSender
import com.example.domain.model.PendingWriteAction
import com.example.domain.model.RichCardPayload
import com.example.domain.model.SupportVisibility
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.FunctionCallPart
import com.google.firebase.ai.type.FunctionDeclaration
import com.google.firebase.ai.type.FunctionResponsePart
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.Tool
import com.google.firebase.ai.type.content
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

/**
 * Triển khai Gemini AI trực tuyến qua Firebase AI Logic (Gemini Developer API).
 * - Hỗ trợ cả văn bản lẫn tệp ghi âm .m4a (Push-to-Talk) đa phương thức.
 * - Dùng Function Calling (Tools) truy vấn trực tiếp ClanRepository thật (chống bịa đặt).
 * - Khi mất mạng / lỗi API: tự động fallback an toàn sang PlaceholderClanAiRepository.
 */
class FirebaseGeminiAiRepository(
    private val clanRepository: ClanRepository,
    private val fallback: PlaceholderClanAiRepository = PlaceholderClanAiRepository(clanRepository),
    private val usageGuard: AiUsageLimiter = InMemoryAiUsageGuard(),
    private val primaryModelName: String = DEFAULT_PRIMARY_MODEL,
    private val fallbackModelName: String = DEFAULT_FALLBACK_MODEL
) : AiRepository {

    override val isCloudGeminiConnected: Boolean = true

    override suspend fun processTextQuery(
        userText: String,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        when (val check = usageGuard.checkAndConsumeText(userText.length)) {
            is UsageCheckResult.Blocked -> {
                val localMsg = fallback.processTextQuery(userText, activeMember, isAdminOrElder)
                return localMsg.copy(
                    text = "${localMsg.text}\n\n(${check.reasonVi})",
                    toolUsed = "quota_guard_local"
                )
            }
            UsageCheckResult.Allowed -> Unit
        }
        val contextNote = buildContextPrompt(activeMember, isAdminOrElder)
        val userContent = content(role = "user") {
            text("$contextNote\n\nCâu hỏi của người dùng: $userText")
        }
        return runGeminiWithFallback(
            userContent = userContent,
            activeMember = activeMember,
            isAdminOrElder = isAdminOrElder,
            offlineFallback = {
                fallback.processTextQuery(userText, activeMember, isAdminOrElder)
            }
        )
    }

    override suspend fun processVoiceAudio(
        audioFile: File,
        durationMillis: Long,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        val fileBytesLen = audioFile.length()
        when (val check = usageGuard.checkAndConsumeAudio(durationMillis, fileBytesLen)) {
            is UsageCheckResult.Blocked -> {
                val localMsg = fallback.processVoiceAudio(audioFile, durationMillis, activeMember, isAdminOrElder)
                return localMsg.copy(
                    text = "${check.reasonVi}\n\n${localMsg.text}",
                    toolUsed = "quota_guard_local"
                )
            }
            UsageCheckResult.Allowed -> Unit
        }
        val audioBytes = audioFile.readBytes()
        if (audioBytes.isEmpty()) {
            return fallback.processVoiceAudio(audioFile, durationMillis, activeMember, isAdminOrElder)
        }
        val contextNote = buildContextPrompt(activeMember, isAdminOrElder)
        val userContent = content(role = "user") {
            inlineData(audioBytes, "audio/mp4")
            text(
                "$contextNote\n\n" +
                    "Người dùng vừa nói bằng giọng tiếng Việt trong đoạn ghi âm đính kèm. " +
                    "Hãy nghe kỹ (kể cả giọng địa phương, tên riêng, biệt danh) và gọi đúng Tool để trả lời."
            )
        }
        return runGeminiWithFallback(
            userContent = userContent,
            activeMember = activeMember,
            isAdminOrElder = isAdminOrElder,
            offlineFallback = {
                fallback.processVoiceAudio(audioFile, durationMillis, activeMember, isAdminOrElder)
            }
        )
    }

    private suspend fun runGeminiWithFallback(
        userContent: Content,
        activeMember: Member?,
        isAdminOrElder: Boolean,
        offlineFallback: suspend () -> ChatMessage
    ): ChatMessage {
        val modelsToTry = listOf(primaryModelName, fallbackModelName).distinct()
        var lastError: Throwable? = null

        for (modelName in modelsToTry) {
            val attempt = runCatching {
                executeModelTurn(
                    model = buildModel(modelName),
                    userContent = userContent,
                    activeMember = activeMember,
                    isAdminOrElder = isAdminOrElder
                )
            }
            if (attempt.isSuccess) {
                return attempt.getOrThrow()
            }
            lastError = attempt.exceptionOrNull()
        }

        // Fallback về AI mẫu cục bộ nếu mất mạng hoặc API chưa bật, đính kèm ghi chú minh bạch
        val localMsg = offlineFallback()
        val reason = lastError?.localizedMessage?.take(100) ?: "Không kết nối được Gemini Cloud"
        return localMsg.copy(
            toolUsed = "${localMsg.toolUsed ?: "local"} (fallback: $reason)"
        )
    }

    private suspend fun executeModelTurn(
        model: GenerativeModel,
        userContent: Content,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        val chat = model.startChat()
        val firstResponse = chat.sendMessage(userContent)
        val functionCalls = firstResponse.functionCalls

        if (functionCalls.isEmpty()) {
            val replyText = firstResponse.text?.trim().takeIf { !it.isNullOrBlank() }
                ?: "Tôi chưa nhận được câu trả lời rõ ràng. Mời bác/anh chị hỏi lại cụ thể hơn."
            return ChatMessage(
                sender = MessageSender.ASSISTANT,
                text = replyText,
                speechText = replyText,
                payload = RichCardPayload.TextOnly,
                toolUsed = "gemini_direct",
                isSampleAiOutput = false
            )
        }

        val call = functionCalls.first()
        val execution = executeToolCall(call, activeMember, isAdminOrElder)
        val finalResponse = runCatching {
            chat.sendMessage(
                content(role = "function") {
                    part(
                        FunctionResponsePart(
                            name = call.name,
                            response = execution.resultJson,
                            id = call.id
                        )
                    )
                }
            )
        }.getOrNull()

        val finalText = finalResponse?.text?.trim().takeIf { !it.isNullOrBlank() }
            ?: execution.defaultLeadText

        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = finalText,
            speechText = execution.defaultSpeechText.ifBlank { finalText },
            payload = execution.payload,
            toolUsed = execution.toolLabel,
            isSampleAiOutput = false
        )
    }

    private suspend fun executeToolCall(
        call: FunctionCallPart,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ToolExecutionOutcome {
        return when (call.name) {
            TOOL_UPCOMING_MEMORIALS -> {
                val days = call.argInt("days_ahead")?.coerceIn(1, 366) ?: 45
                val items = clanRepository.getUpcomingMemorials(days, activeMember?.id)
                if (items.isEmpty()) {
                    val fallbackYear = clanRepository.getUpcomingMemorials(366, activeMember?.id)
                    if (fallbackYear.isEmpty()) {
                        ToolExecutionOutcome(
                            payload = RichCardPayload.TextOnly,
                            defaultLeadText = "Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả.",
                            defaultSpeechText = "Hiện chưa có dữ liệu ngày giỗ nào trong sổ gia phả.",
                            toolLabel = "$TOOL_UPCOMING_MEMORIALS(days_ahead=$days)",
                            resultJson = JsonObject(mapOf("count" to JsonPrimitive(0)))
                        )
                    } else {
                        val nearest = fallbackYear.first()
                        ToolExecutionOutcome(
                            payload = RichCardPayload.MemorialList(fallbackYear.take(3)),
                            defaultLeadText = "Trong $days ngày tới chưa có ngày giỗ. Gần nhất trong năm là giỗ ${nearest.member.fullName} (${nearest.lunarDateText}, tức ${nearest.solarDateText}):",
                            defaultSpeechText = "Trong $days ngày tới chưa có ngày giỗ. Gần nhất là ngày giỗ ${nearest.member.fullName}, nhằm ${nearest.lunarDateText}, tức ${nearest.solarDateText} dương lịch.",
                            toolLabel = "$TOOL_UPCOMING_MEMORIALS(days_ahead=366)",
                            resultJson = JsonObject(
                                mapOf(
                                    "count" to JsonPrimitive(fallbackYear.size),
                                    "nearest_name" to JsonPrimitive(nearest.member.fullName),
                                    "lunar_date" to JsonPrimitive(nearest.lunarDateText),
                                    "solar_date" to JsonPrimitive(nearest.solarDateText),
                                    "days_remaining" to JsonPrimitive(nearest.daysRemaining)
                                )
                            )
                        )
                    }
                } else {
                    val first = items.first()
                    ToolExecutionOutcome(
                        payload = RichCardPayload.MemorialList(items),
                        defaultLeadText = "Tìm thấy ${items.size} ngày giỗ sắp tới (đã tự động quy đổi Âm – Dương lịch):",
                        defaultSpeechText = "Có ${items.size} ngày giỗ sắp tới. Gần nhất là giỗ ${first.member.fullName}, ${first.relationLabel}, nhằm ${first.lunarDateText}, tức ${first.solarDateText} dương lịch, còn ${first.daysRemaining} ngày nữa.",
                        toolLabel = "$TOOL_UPCOMING_MEMORIALS(days_ahead=$days)",
                        resultJson = JsonObject(
                            mapOf(
                                "count" to JsonPrimitive(items.size),
                                "nearest_name" to JsonPrimitive(first.member.fullName),
                                "lunar_date" to JsonPrimitive(first.lunarDateText),
                                "solar_date" to JsonPrimitive(first.solarDateText),
                                "days_remaining" to JsonPrimitive(first.daysRemaining)
                            )
                        )
                    )
                }
            }

            TOOL_FIND_MEMBER -> {
                val queryName = call.argString("query_name").orEmpty()
                val matches = clanRepository.findMemberAndRelation(queryName, activeMember?.id)
                if (matches.isEmpty()) {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.TextOnly,
                        defaultLeadText = "Chưa tìm thấy thành viên nào khớp với \"$queryName\" trong dữ liệu gia phả nội bộ.",
                        defaultSpeechText = "Chưa tìm thấy thành viên nào khớp với $queryName trong sổ gia phả.",
                        toolLabel = "$TOOL_FIND_MEMBER(query_name=\"$queryName\")",
                        resultJson = JsonObject(mapOf("found" to JsonPrimitive(false), "query" to JsonPrimitive(queryName)))
                    )
                } else {
                    val best = matches.first()
                    val m = best.member
                    val phoneSpeech = if (m.phone.isNotBlank()) "Số điện thoại ${m.phone}." else "Chưa lưu số điện thoại."
                    ToolExecutionOutcome(
                        payload = RichCardPayload.MemberProfile(best),
                        defaultLeadText = "Đã tìm thấy thông tin của ${m.fullName} (đời thứ ${m.generation}):",
                        defaultSpeechText = "${m.fullName}, đời thứ ${m.generation}. Cách xưng hô: ${best.suggestedAddressing}. $phoneSpeech",
                        toolLabel = "$TOOL_FIND_MEMBER(query_name=\"$queryName\")",
                        resultJson = JsonObject(
                            mapOf(
                                "found" to JsonPrimitive(true),
                                "full_name" to JsonPrimitive(m.fullName),
                                "generation" to JsonPrimitive(m.generation),
                                "addressing" to JsonPrimitive(best.suggestedAddressing),
                                "phone" to JsonPrimitive(m.phone),
                                "location" to JsonPrimitive(m.location),
                                "occupation" to JsonPrimitive(m.occupation)
                            )
                        )
                    )
                }
            }

            TOOL_TET_PLAN -> {
                val action = call.argString("action")?.uppercase() ?: "GET"
                if (action == "CREATE") {
                    val title = call.argString("title")?.takeIf { it.isNotBlank() }
                        ?: "Tuyến chúc Tết đầu xuân"
                    val startTime = call.argString("start_time")?.takeIf { it.isNotBlank() }
                        ?: "08:00 • Sáng Mùng 1 Tết"
                    val stops = call.argStringList("stops").ifEmpty {
                        listOf("Từ đường Chi họ Ngô", "Nhà các bậc cao niên")
                    }
                    val draft = PendingWriteAction.CreateTetSchedule(
                        title = title,
                        startTimeIso = startTime,
                        stops = stops,
                        leaderName = activeMember?.fullName ?: "Ngô Đức Minh"
                    )
                    ToolExecutionOutcome(
                        payload = RichCardPayload.ConfirmWrite(action = draft, state = ConfirmWriteState.PENDING),
                        defaultLeadText = "Đã soạn bản nháp tuyến lịch chúc Tết mới. Vui lòng kiểm tra và bấm \"Xác nhận lưu\":",
                        defaultSpeechText = "Đã lập bản nháp tuyến lịch chúc Tết $title. Vui lòng bấm Xác nhận lưu.",
                        toolLabel = "$TOOL_TET_PLAN(action=CREATE)",
                        resultJson = JsonObject(mapOf("status" to JsonPrimitive("PENDING_CONFIRMATION"), "title" to JsonPrimitive(title)))
                    )
                } else {
                    val schedules = clanRepository.getTetSchedules()
                    if (schedules.isEmpty()) {
                        ToolExecutionOutcome(
                            payload = RichCardPayload.TextOnly,
                            defaultLeadText = "Hiện chưa có tuyến lịch chúc Tết nào trong chi họ.",
                            defaultSpeechText = "Hiện chưa có tuyến lịch chúc Tết nào.",
                            toolLabel = "$TOOL_TET_PLAN(action=GET)",
                            resultJson = JsonObject(mapOf("count" to JsonPrimitive(0)))
                        )
                    } else {
                        val first = schedules.first()
                        ToolExecutionOutcome(
                            payload = RichCardPayload.TetScheduleCard(first),
                            defaultLeadText = "Dưới đây là lịch chúc Tết của chi họ. Bác và anh chị có thể bấm Tham gia hoặc Bận:",
                            defaultSpeechText = "Lịch chúc Tết gần nhất là ${first.title}, khởi hành lúc ${first.startTimeIso}, trưởng đoàn là ${first.leaderName}.",
                            toolLabel = "$TOOL_TET_PLAN(action=GET)",
                            resultJson = JsonObject(
                                mapOf(
                                    "count" to JsonPrimitive(schedules.size),
                                    "title" to JsonPrimitive(first.title),
                                    "start_time" to JsonPrimitive(first.startTimeIso),
                                    "stops_count" to JsonPrimitive(first.stops.size)
                                )
                            )
                        )
                    }
                }
            }

            TOOL_SEARCH_MENTORS -> {
                val topic = call.argString("topic_or_skill").orEmpty()
                val mentors = clanRepository.searchMentors(topic)
                if (mentors.isEmpty()) {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.TextOnly,
                        defaultLeadText = "Hiện chưa có Mentor nào khớp với chủ đề \"$topic\".",
                        defaultSpeechText = "Hiện chưa tìm thấy người cố vấn khớp với chủ đề $topic.",
                        toolLabel = "$TOOL_SEARCH_MENTORS(topic=\"$topic\")",
                        resultJson = JsonObject(mapOf("count" to JsonPrimitive(0)))
                    )
                } else {
                    val label = topic.ifBlank { "Tất cả lĩnh vực" }
                    ToolExecutionOutcome(
                        payload = RichCardPayload.MentorList(queryTopic = label, mentors = mentors),
                        defaultLeadText = "Tìm thấy ${mentors.size} Mentor trong chi họ ($label):",
                        defaultSpeechText = "Tìm thấy ${mentors.size} người cố vấn trong chi họ, gồm ${mentors.take(3).joinToString(", ") { it.fullName }}.",
                        toolLabel = "$TOOL_SEARCH_MENTORS(topic=\"$label\")",
                        resultJson = JsonObject(
                            mapOf(
                                "count" to JsonPrimitive(mentors.size),
                                "names" to JsonPrimitive(mentors.joinToString(", ") { it.fullName })
                            )
                        )
                    )
                }
            }

            TOOL_CREATE_SUPPORT -> {
                val title = call.argString("title")?.takeIf { it.isNotBlank() }
                    ?: "Yêu cầu hỗ trợ trong chi họ"
                val desc = call.argString("description")?.takeIf { it.isNotBlank() } ?: title
                val visStr = call.argString("visibility")?.uppercase()
                val visibility = if (visStr == SupportVisibility.CORE_ELDERS_ONLY.name) {
                    SupportVisibility.CORE_ELDERS_ONLY
                } else {
                    SupportVisibility.ALL_CLAN
                }
                val draft = PendingWriteAction.CreateSupportRequest(
                    title = title,
                    description = desc,
                    visibility = visibility,
                    createdBy = activeMember?.id ?: "m_anh_minh",
                    createdByName = activeMember?.fullName ?: "Thành viên chi họ"
                )
                ToolExecutionOutcome(
                    payload = RichCardPayload.ConfirmWrite(action = draft, state = ConfirmWriteState.PENDING),
                    defaultLeadText = "Tôi đã chuẩn bị bản nháp Vòng tròn hỗ trợ. Vui lòng kiểm tra và bấm \"Xác nhận lưu\":",
                    defaultSpeechText = "Đã soạn bản nháp yêu cầu hỗ trợ $title. Vui lòng bấm Xác nhận lưu.",
                    toolLabel = "$TOOL_CREATE_SUPPORT(visibility=${visibility.name})",
                    resultJson = JsonObject(mapOf("status" to JsonPrimitive("PENDING_CONFIRMATION"), "title" to JsonPrimitive(title)))
                )
            }

            TOOL_VIEW_SUPPORT -> {
                val list = clanRepository.getSupportRequests(isAdminOrElder)
                if (list.isEmpty()) {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.TextOnly,
                        defaultLeadText = "Hiện chưa có yêu cầu hỗ trợ nào thuộc phạm vi xem của tài khoản này.",
                        defaultSpeechText = "Hiện chưa có yêu cầu hỗ trợ nào.",
                        toolLabel = "$TOOL_VIEW_SUPPORT(elder=$isAdminOrElder)",
                        resultJson = JsonObject(mapOf("count" to JsonPrimitive(0)))
                    )
                } else {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.SupportList(list),
                        defaultLeadText = "Vòng tròn hỗ trợ chi họ hiện có ${list.size} mục:",
                        defaultSpeechText = "Vòng tròn hỗ trợ hiện có ${list.size} yêu cầu. Gần nhất là ${list.first().title}.",
                        toolLabel = "$TOOL_VIEW_SUPPORT(elder=$isAdminOrElder)",
                        resultJson = JsonObject(mapOf("count" to JsonPrimitive(list.size)))
                    )
                }
            }

            TOOL_SEARCH_HISTORY -> {
                val query = call.argString("query").orEmpty()
                val catStr = call.argString("category")?.uppercase()
                val category = catStr?.let { runCatching { KnowledgeCategory.valueOf(it) }.getOrNull() }
                val matches = clanRepository.searchNgoTocHistory(query, category)
                val picked = matches.firstOrNull()
                if (picked == null) {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.TextOnly,
                        defaultLeadText = "Không tìm thấy bài viết công khai nào trên kho tri thức ngotoc.vn khớp với \"$query\".",
                        defaultSpeechText = "Không tìm thấy bài viết lịch sử nào khớp với $query.",
                        toolLabel = "$TOOL_SEARCH_HISTORY(query=\"$query\")",
                        resultJson = JsonObject(mapOf("found" to JsonPrimitive(false)))
                    )
                } else {
                    ToolExecutionOutcome(
                        payload = RichCardPayload.HistoryStory(
                            knowledge = picked,
                            sourceAttribution = RichCardPayload.MANDATORY_NGOTOC_ATTRIBUTION
                        ),
                        defaultLeadText = "Trích xuất từ kho tri thức công khai Tầng 1 (ngotoc.vn):",
                        defaultSpeechText = "${picked.title}. ${picked.contentChunk}. Nguồn: Hội đồng Họ Ngô Việt Nam, ngotoc.vn.",
                        toolLabel = "$TOOL_SEARCH_HISTORY(category=${picked.category.name})",
                        resultJson = JsonObject(
                            mapOf(
                                "found" to JsonPrimitive(true),
                                "title" to JsonPrimitive(picked.title),
                                "summary" to JsonPrimitive(picked.contentChunk),
                                "source_url" to JsonPrimitive(picked.sourceUrl),
                                "attribution" to JsonPrimitive(RichCardPayload.MANDATORY_NGOTOC_ATTRIBUTION)
                            )
                        )
                    )
                }
            }

            TOOL_DRAFT_UPSERT_MEMBER -> {
                val fullName = call.argString("full_name")?.takeIf { it.isNotBlank() } ?: "Thành viên mới"
                val generation = call.argInt("generation")?.coerceIn(1, 12)
                    ?: ((activeMember?.generation ?: 4) + 1).coerceIn(1, 12)
                val phone = call.argString("phone").orEmpty()
                val location = call.argString("location") ?: (activeMember?.location ?: "Hà Nội")
                val occupation = call.argString("occupation") ?: "Thành viên chi họ Ngô"
                val aliases = call.argStringList("aliases")
                val isDeceased = call.argBool("is_deceased") ?: false
                val lunarDay = call.argInt("lunar_day")
                val lunarMonth = call.argInt("lunar_month")
                val memorial = if (isDeceased && lunarDay != null && lunarMonth != null) {
                    MemorialInfo(
                        lunarDay = lunarDay.coerceIn(1, 30),
                        lunarMonth = lunarMonth.coerceIn(1, 12),
                        isLeapMonth = false
                    )
                } else {
                    null
                }
                val draft = PendingWriteAction.UpsertMember(
                    fullName = fullName,
                    aliases = aliases,
                    generation = generation,
                    phone = phone,
                    location = location,
                    occupation = occupation,
                    isDeceased = isDeceased,
                    memorialInfo = memorial
                )
                ToolExecutionOutcome(
                    payload = RichCardPayload.ConfirmWrite(action = draft, state = ConfirmWriteState.PENDING),
                    defaultLeadText = "Đã trích xuất hồ sơ thành viên cần lưu vào gia phả. Vui lòng kiểm tra kỹ và bấm \"Xác nhận lưu\":",
                    defaultSpeechText = "Đã soạn hồ sơ thành viên $fullName, đời thứ $generation. Vui lòng bấm Xác nhận lưu.",
                    toolLabel = "$TOOL_DRAFT_UPSERT_MEMBER(Human-in-the-Loop)",
                    resultJson = JsonObject(mapOf("status" to JsonPrimitive("PENDING_CONFIRMATION"), "full_name" to JsonPrimitive(fullName)))
                )
            }

            else -> ToolExecutionOutcome(
                payload = RichCardPayload.TextOnly,
                defaultLeadText = "Công cụ $call.name chưa được hỗ trợ.",
                defaultSpeechText = "Yêu cầu chưa được hỗ trợ.",
                toolLabel = call.name,
                resultJson = JsonObject(mapOf("error" to JsonPrimitive("unsupported_tool")))
            )
        }
    }

    private fun buildModel(modelName: String): GenerativeModel {
        val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
        val thinkingLevel = if (modelName == DEFAULT_FALLBACK_MODEL) {
            com.google.firebase.ai.type.ThinkingLevel.MINIMAL
        } else {
            com.google.firebase.ai.type.ThinkingLevel.LOW
        }
        return ai.generativeModel(
            modelName = modelName,
            generationConfig = com.google.firebase.ai.type.generationConfig {
                thinkingConfig = com.google.firebase.ai.type.thinkingConfig {
                    this.thinkingLevel = thinkingLevel
                }
            },
            tools = listOf(Tool.functionDeclarations(buildToolDeclarations())),
            systemInstruction = content(role = "system") {
                text(NgoTocAgentContract.SYSTEM_PROMPT)
            }
        )
    }

    private fun buildContextPrompt(activeMember: Member?, isAdminOrElder: Boolean): String {
        val memberLabel = activeMember?.let { "${it.fullName} (id=${it.id}, đời ${it.generation}, ${it.lineageSide.displayLabel})" }
            ?: "Chưa chọn hồ sơ"
        return "Ngữ cảnh người đang hỏi: $memberLabel; Quyền Bô lão/Ban trị sự: $isAdminOrElder."
    }

    private data class ToolExecutionOutcome(
        val payload: RichCardPayload,
        val defaultLeadText: String,
        val defaultSpeechText: String,
        val toolLabel: String,
        val resultJson: JsonObject
    )

    companion object {
        const val DEFAULT_PRIMARY_MODEL = "gemini-4-hydrogen"
        const val DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite"

        const val TOOL_UPCOMING_MEMORIALS = "get_upcoming_memorials"
        const val TOOL_FIND_MEMBER = "find_member_and_relation"
        const val TOOL_TET_PLAN = "create_or_get_tet_plan"
        const val TOOL_SEARCH_MENTORS = "search_mentors"
        const val TOOL_CREATE_SUPPORT = "create_support_request"
        const val TOOL_VIEW_SUPPORT = "get_support_requests"
        const val TOOL_SEARCH_HISTORY = "search_ngotoc_history"
        const val TOOL_DRAFT_UPSERT_MEMBER = "draft_upsert_member"

        fun buildToolDeclarations(): List<FunctionDeclaration> = listOf(
            FunctionDeclaration(
                name = TOOL_UPCOMING_MEMORIALS,
                description = "Tra cứu các ngày giỗ sắp tới (quy đổi Âm lịch sang Dương lịch năm nay).",
                parameters = mapOf(
                    "days_ahead" to Schema.integer("Số ngày cần tra cứu phía trước (mặc định 45, cả năm dùng 366).")
                )
            ),
            FunctionDeclaration(
                name = TOOL_FIND_MEMBER,
                description = "Tìm thành viên trong chi họ theo họ tên hoặc biệt danh (như Chú Ba, Ông Cuội, Cháu Lan) và tính cách xưng hô, SĐT.",
                parameters = mapOf(
                    "query_name" to Schema.string("Họ tên hoặc biệt danh thành viên cần tìm.")
                )
            ),
            FunctionDeclaration(
                name = TOOL_TET_PLAN,
                description = "Xem danh sách lịch chúc Tết chi họ (GET) hoặc lập bản nháp tuyến chúc Tết mới (CREATE).",
                parameters = mapOf(
                    "action" to Schema.string("GET hoặc CREATE."),
                    "title" to Schema.string("Tiêu đề tuyến chúc Tết nếu CREATE."),
                    "start_time" to Schema.string("Thời gian dự kiến nếu CREATE."),
                    "stops" to Schema.array(Schema.string("Điểm dừng"), "Danh sách điểm đến nếu CREATE.")
                )
            ),
            FunctionDeclaration(
                name = TOOL_SEARCH_MENTORS,
                description = "Tìm cô chú, anh chị Mentor trong chi họ theo ngành nghề hoặc kỹ năng (Xây dựng, Kế toán, Y tế, Công nghệ...).",
                parameters = mapOf(
                    "topic_or_skill" to Schema.string("Chủ đề hoặc ngành nghề cần tìm, để trống nếu xem tất cả.")
                )
            ),
            FunctionDeclaration(
                name = TOOL_CREATE_SUPPORT,
                description = "Soạn bản nháp yêu cầu Vòng tròn hỗ trợ (trả về thẻ xác nhận trước khi lưu).",
                parameters = mapOf(
                    "title" to Schema.string("Tiêu đề ngắn gọn của yêu cầu hỗ trợ."),
                    "description" to Schema.string("Nội dung chi tiết cần hỗ trợ."),
                    "visibility" to Schema.string("ALL_CLAN (toàn chi họ) hoặc CORE_ELDERS_ONLY (chỉ bô lão/ban trị sự).")
                )
            ),
            FunctionDeclaration(
                name = TOOL_VIEW_SUPPORT,
                description = "Xem danh sách các yêu cầu đang có trong Vòng tròn hỗ trợ của chi họ.",
                parameters = emptyMap()
            ),
            FunctionDeclaration(
                name = TOOL_SEARCH_HISTORY,
                description = "Tra cứu kho tri thức công khai Tầng 1 từ ngotoc.vn (Lịch sử Họ Ngô, Đại phả, Danh nhân, Di tích, Thông báo).",
                parameters = mapOf(
                    "query" to Schema.string("Từ khóa lịch sử cần tìm (ví dụ: Ngô Quyền, Đường Lâm, Ngô Sĩ Liên)."),
                    "category" to Schema.string("Tùy chọn: LICH_SU, DAI_PHA, DANH_NHAN, DI_TICH, THONG_BAO.")
                )
            ),
            FunctionDeclaration(
                name = TOOL_DRAFT_UPSERT_MEMBER,
                description = "Soạn bản nháp thêm mới hoặc cập nhật thành viên gia phả (bắt buộc qua xác nhận Human-in-the-Loop).",
                parameters = mapOf(
                    "full_name" to Schema.string("Họ và tên đầy đủ."),
                    "aliases" to Schema.array(Schema.string("Biệt danh"), "Tên thường gọi hoặc biệt danh."),
                    "generation" to Schema.integer("Đời thứ (1..12)."),
                    "phone" to Schema.string("Số điện thoại nếu có."),
                    "location" to Schema.string("Nơi sinh sống."),
                    "occupation" to Schema.string("Nghề nghiệp."),
                    "is_deceased" to Schema.boolean("Có phải người đã khuất không."),
                    "lunar_day" to Schema.integer("Ngày giỗ Âm lịch (1..30) nếu đã khuất."),
                    "lunar_month" to Schema.integer("Tháng giỗ Âm lịch (1..12) nếu đã khuất.")
                )
            )
        )
    }
}

private fun FunctionCallPart.argString(key: String): String? =
    args[key]?.let { el -> (el as? JsonPrimitive)?.contentOrNull ?: el.jsonPrimitive.contentOrNull }

private fun FunctionCallPart.argInt(key: String): Int? =
    args[key]?.let { el -> (el as? JsonPrimitive)?.intOrNull ?: el.jsonPrimitive.contentOrNull?.toIntOrNull() }

private fun FunctionCallPart.argBool(key: String): Boolean? =
    args[key]?.let { el -> (el as? JsonPrimitive)?.booleanOrNull }

private fun FunctionCallPart.argStringList(key: String): List<String> =
    (args[key] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull } ?: emptyList()
