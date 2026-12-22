package com.example.data.ai

import com.example.data.repository.ClanRepository
import com.example.domain.model.ChatMessage
import com.example.domain.model.Member
import com.example.domain.model.MessageSender
import com.example.domain.model.RichCardPayload
import kotlinx.coroutines.flow.first
import java.io.File

/**
 * Bộ điều phối AI động:
 * - Khi người dùng chọn "Mặc định của ứng dụng": chuyển tiếp cho FirebaseGeminiAiRepository hoặc PlaceholderClanAiRepository.
 * - Khi người dùng cấu hình API Key / Model ngoài (OpenAI, Gemini API Key, Claude, OpenRouter, Groq, DeepSeek,
 *   hoặc endpoint chuẩn OpenAI-Compatible): gọi model trực tiếp kèm dữ liệu gia phả nội bộ đã xác thực (chống bịa đặt)
 *   và giữ nguyên các thẻ tương tác (Rich Cards) + luồng xác nhận trước khi ghi dữ liệu.
 */
class DynamicProviderAiRepository(
    private val delegate: AiRepository,
    private val clanRepository: ClanRepository,
    private val configStore: AiProviderConfigStore,
    private val client: OpenAiCompatibleClient = OpenAiCompatibleClient()
) : AiRepository {

    private val groundingHelper = PlaceholderClanAiRepository(clanRepository)

    override val isCloudGeminiConnected: Boolean
        get() = delegate.isCloudGeminiConnected || configStore.getConfig().isExternalActive

    override suspend fun processTextQuery(
        userText: String,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        val config = configStore.getConfig()
        if (!config.isExternalActive) {
            return delegate.processTextQuery(userText, activeMember, isAdminOrElder)
        }

        // Luôn trích xuất ngữ cảnh gia phả thật & Rich Card tương ứng (nếu câu hỏi khớp tác vụ cụ thể)
        val groundedPreview = groundingHelper.processTextQuery(userText, activeMember, isAdminOrElder)

        // Luồng ghi dữ liệu cần xác nhận thủ công: giữ nguyên thẻ ConfirmWrite an toàn
        if (groundedPreview.payload is RichCardPayload.ConfirmWrite) {
            return groundedPreview.copy(
                toolUsed = "${config.preset.shortName}:${config.effectiveModelId} • confirm_write",
                isSampleAiOutput = false
            )
        }

        val groundedContext = buildGroundedClanContext(
            userText = userText,
            activeMember = activeMember,
            isAdminOrElder = isAdminOrElder,
            preview = groundedPreview
        )

        val systemPrompt = """
${NgoTocAgentContract.SYSTEM_PROMPT}

Bổ sung định dạng trả lời:
- Trả lời trực tiếp bằng tiếng Việt tự nhiên, kính trọng, rõ ràng (không cần bọc JSON).
- Dựa TUYỆT ĐỐI vào dữ liệu gia phả và kho tri thức được cung cấp dưới đây; nếu thông tin không có trong dữ liệu chi họ, hãy nói rõ là chưa có trong sổ gia phả thay vì tự bịa.
- Trình bày ngắn gọn, dễ đọc cho người lớn tuổi (3–6 câu hoặc gạch đầu dòng rõ ràng).
""".trimIndent()

        val userPrompt = buildString {
            appendLine(groundedContext)
            appendLine()
            appendLine("Câu hỏi của người dùng:")
            appendLine(userText.trim())
        }

        val llmResult = client.completeChat(
            config = config,
            systemPrompt = systemPrompt,
            userPrompt = userPrompt,
            expectJsonObject = false,
            temperature = 0.3,
            maxTokens = 1024
        )

        return llmResult.fold(
            onSuccess = { replyText ->
                val attachedPayload = if (groundedPreview.payload is RichCardPayload.TextOnly) {
                    RichCardPayload.TextOnly
                } else {
                    groundedPreview.payload
                }
                ChatMessage(
                    sender = MessageSender.ASSISTANT,
                    text = replyText,
                    speechText = replyText.replace("*", "").replace("#", ""),
                    payload = attachedPayload,
                    toolUsed = "${config.preset.shortName} • ${config.effectiveModelId}",
                    isSampleAiOutput = false
                )
            },
            onFailure = { err ->
                val reason = err.localizedMessage ?: "Không thể gọi model AI bên ngoài."
                groundedPreview.copy(
                    text = "Không gọi được ${config.preset.shortName} (${config.effectiveModelId}): $reason\n\n" +
                        "Tạm hiển thị kết quả tra cứu trực tiếp từ sổ gia phả cục bộ:\n${groundedPreview.text}",
                    toolUsed = "fallback_local • ${config.preset.shortName}_error",
                    isSampleAiOutput = false
                )
            }
        )
    }

    override suspend fun processVoiceAudio(
        audioFile: File,
        durationMillis: Long,
        activeMember: Member?,
        isAdminOrElder: Boolean
    ): ChatMessage {
        val config = configStore.getConfig()
        if (!config.isExternalActive) {
            return delegate.processVoiceAudio(audioFile, durationMillis, activeMember, isAdminOrElder)
        }
        val secText = String.format("%.1f", durationMillis / 1000.0)
        return ChatMessage(
            sender = MessageSender.ASSISTANT,
            text = "Bạn đang dùng model ngoài ${config.preset.displayName} (${config.effectiveModelId}) qua API văn bản. " +
                "Đoạn ghi âm ${secText}s chưa được gửi trực tiếp qua chuẩn chat văn bản — mời bác gõ câu hỏi hoặc chuyển về Mặc định (Firebase Gemini) để hỏi bằng giọng nói.",
            speechText = "Bạn đang dùng model AI bên ngoài chỉ hỗ trợ câu hỏi văn bản. Mời bác gõ câu hỏi vào ô nhập bên dưới.",
            payload = RichCardPayload.TextOnly,
            toolUsed = "${config.preset.shortName} • voice_text_only",
            isSampleAiOutput = false
        )
    }

    private suspend fun buildGroundedClanContext(
        userText: String,
        activeMember: Member?,
        isAdminOrElder: Boolean,
        preview: ChatMessage
    ): String {
        clanRepository.ensureSeeded()
        val members = clanRepository.membersFlow.first()
        val memorials = clanRepository.getUpcomingMemorials(daysAhead = 365, requesterId = activeMember?.id).take(5)
        val knowledge = clanRepository.searchNgoTocHistory(query = userText)

        return buildString {
            appendLine("=== NGỮ CẢNH SỔ GIA PHẢ HỌ NGÔ (DỮ LIỆU THẬT) ===")
            appendLine("Người đang hỏi: ${activeMember?.fullName ?: "Chưa chọn"} (Đời ${activeMember?.generation ?: "?"})")
            appendLine("Vai trò: ${if (isAdminOrElder) "Ban trị sự / Bô lão" else "Thành viên chi họ"}")
            appendLine("Tổng số thành viên trong sổ: ${members.size}")
            if (memorials.isNotEmpty()) {
                appendLine()
                appendLine("Ngày giỗ sắp tới:")
                memorials.forEach { m ->
                    appendLine("- ${m.member.fullName} (${m.relationLabel}): ${m.lunarDateText} (Dương lịch ${m.solarDateText}, còn ${m.daysRemaining} ngày)")
                }
            }
            if (members.isNotEmpty()) {
                appendLine()
                appendLine("Danh sách tóm tắt thành viên:")
                members.take(35).forEach { m ->
                    val alias = if (m.aliases.isNotEmpty()) " (${m.aliases.joinToString(", ")})" else ""
                    val status = if (m.isDeceased) "Đã khuất" else "SĐT: ${m.phone.ifBlank { "chưa có" }}"
                    appendLine("- ${m.fullName}$alias | Đời ${m.generation} | ${m.lineageSide.displayLabel} | $status | ${m.location}")
                }
            }
            if (knowledge.isNotEmpty()) {
                appendLine()
                appendLine("Tri thức công khai từ Hội đồng Họ Ngô Việt Nam (ngotoc.vn):")
                knowledge.take(3).forEach { k ->
                    appendLine("- ${k.title}: ${k.contentChunk.take(240)} (Nguồn: ${k.sourceUrl})")
                }
            }
            if (preview.payload !is RichCardPayload.TextOnly) {
                appendLine()
                appendLine("Kết quả tra cứu thẻ tương tác đính kèm (${preview.toolUsed ?: "local_db"}):")
                appendLine(preview.text)
            }
        }
    }
}
