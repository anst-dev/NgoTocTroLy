package com.example.data.ai

import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.domain.util.KinshipResolver
import com.example.platform.ClanIntentHelper
import com.example.platform.PhoneContactsHelper
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import java.util.UUID

enum class GenealogyActionType(val displayLabel: String) {
    ADD_MEMBER("Thêm người mới"),
    UPDATE_MEMBER("Cập nhật liên hệ / thông tin"),
    ADD_RELATIONSHIP("Nối quan hệ gia phả"),
    ADD_MEMORIAL("Thêm / cập nhật ngày giỗ")
}

data class GenealogySuggestion(
    val id: String = "sug_${UUID.randomUUID().toString().take(8)}",
    val actionType: GenealogyActionType,
    val fullName: String,
    val aliases: List<String> = emptyList(),
    val generation: Int? = null,
    val lineageSide: LineageSide = LineageSide.PATERNAL,
    val phone: String = "",
    val facebookUrl: String = "",
    val messengerUrl: String = "",
    val location: String = "",
    val occupation: String = "",
    val isDeceased: Boolean = false,
    val lunarDay: Int? = null,
    val lunarMonth: Int? = null,
    val isLeapMonth: Boolean = false,
    val biography: String = "",
    val relatedMemberName: String = "",
    val matchedRelatedMemberId: String? = null,
    val relationToAnchor: RelationType? = null,
    val matchedExistingMemberId: String? = null,
    val note: String = "",
    val isSelected: Boolean = true
)

data class GenealogyExtractionResult(
    val summary: String,
    val suggestions: List<GenealogySuggestion>,
    val modelUsed: String = "",
    val isLocalFallback: Boolean = false
)

sealed interface AiGenealogyUiState {
    data object Idle : AiGenealogyUiState
    data object Analyzing : AiGenealogyUiState
    data class Ready(val result: GenealogyExtractionResult) : AiGenealogyUiState
    data class Error(val message: String) : AiGenealogyUiState
}

/**
 * Bộ phân tích văn bản tự do tiếng Việt thành danh sách đề xuất cập nhật gia phả có cấu trúc
 * sử dụng Firebase AI Logic (Structured JSON Output với Schema.obj + streaming + failover tự động).
 * Khi thiết bị chưa kích hoạt Firebase (`isFirebaseReady == false`), chuyển sang bộ tách câu tiếng Việt cục bộ
 * có hiển thị ghi chú minh bạch để người dùng vẫn thao tác trọn vẹn.
 */
class GenealogyTextAnalyzer(
    private val isFirebaseReady: Boolean = true,
    private val primaryModelName: String = PRIMARY_MODEL,
    private val fallbackModelName: String = FALLBACK_MODEL,
    private val configStore: AiProviderConfigStore? = null,
    private val externalClient: OpenAiCompatibleClient = OpenAiCompatibleClient()
) {

    suspend fun analyzeText(
        rawInput: String,
        existingMembers: List<Member>,
        activeMember: Member?
    ): Result<GenealogyExtractionResult> {
        val cleanInput = rawInput.trim()
        if (cleanInput.length < 4) {
            return Result.failure(IllegalArgumentException("Vui lòng nhập nội dung mô tả chi tiết hơn để AI phân tích."))
        }

        val prompt = buildPrompt(cleanInput, existingMembers, activeMember)

        // Ưu tiên 1: Model & API Key ngoài do người dùng cấu hình (OpenAI, Gemini Key, Claude, OpenRouter, Groq, DeepSeek, OpenAI-Compatible)
        val externalConfig = configStore?.getConfig()?.takeIf { it.isExternalActive }
        if (externalConfig != null) {
            val externalRes = externalClient.completeChat(
                config = externalConfig,
                systemPrompt = EXTERNAL_JSON_SYSTEM_INSTRUCTION,
                userPrompt = prompt,
                expectJsonObject = true,
                temperature = 0.2,
                maxTokens = 3072
            )
            return externalRes.fold(
                onSuccess = { rawJson ->
                    runCatching {
                        parseStructuredResponse(extractJsonPayload(rawJson), existingMembers).copy(
                            modelUsed = "${externalConfig.preset.shortName} • ${externalConfig.effectiveModelId}",
                            isLocalFallback = false
                        )
                    }.recoverCatching { parseErr ->
                        throw IllegalStateException(
                            "Model ${externalConfig.effectiveModelId} trả về dữ liệu chưa đúng cấu trúc JSON (${parseErr.localizedMessage ?: "lỗi định dạng"}). Hãy thử lại hoặc đổi model khác."
                        )
                    }
                },
                onFailure = { err ->
                    Result.failure(
                        IllegalStateException(
                            "Không thể phân tích bằng ${externalConfig.preset.shortName} (${externalConfig.effectiveModelId}): ${err.localizedMessage ?: "Lỗi kết nối"}"
                        )
                    )
                }
            )
        }

        if (!isFirebaseReady) {
            val localResult = parseLocalVietnameseText(cleanInput, existingMembers, activeMember)
            return Result.success(localResult)
        }

        val attempts = listOf(
            ModelAttempt(primaryModelName, ThinkingLevel.LOW, PRIMARY_TIMEOUT_MS),
            ModelAttempt(fallbackModelName, ThinkingLevel.MINIMAL, FALLBACK_TIMEOUT_MS)
        )

        var lastError: Throwable? = null
        for (attempt in attempts) {
            try {
                val model = buildStructuredModel(attempt.modelName, attempt.thinkingLevel)
                val rawJson = withTimeout(attempt.timeoutMs) {
                    val buffer = StringBuilder()
                    model.generateContentStream(content { text(prompt) }).collect { chunk ->
                        chunk.text?.let { buffer.append(it) }
                    }
                    buffer.toString()
                }
                val parsed = parseStructuredResponse(rawJson, existingMembers)
                    .copy(modelUsed = attempt.modelName, isLocalFallback = false)
                return Result.success(parsed)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Exception) {
                lastError = e
            }
        }

        val detail = lastError?.localizedMessage?.take(140) ?: "Không thể kết nối máy chủ AI"
        return Result.failure(
            IllegalStateException("Không thể phân tích văn bản lúc này ($detail). Vui lòng thử lại khi có mạng ổn định.")
        )
    }

    private fun buildStructuredModel(modelName: String, thinkingLevel: ThinkingLevel): GenerativeModel {
        val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
        return ai.generativeModel(
            modelName = modelName,
            generationConfig = generationConfig {
                temperature = 0.2f
                maxOutputTokens = 4096
                responseMimeType = "application/json"
                responseSchema = buildExtractionSchema()
                this.thinkingConfig = thinkingConfig {
                    this.thinkingLevel = thinkingLevel
                }
            },
            systemInstruction = content(role = "system") {
                text(SYSTEM_INSTRUCTION)
            }
        )
    }

    private data class ModelAttempt(
        val modelName: String,
        val thinkingLevel: ThinkingLevel,
        val timeoutMs: Long
    )

    companion object {
        const val PRIMARY_MODEL = "gemini-4-hydrogen"
        const val FALLBACK_MODEL = "gemini-3.5-flash-lite"
        private const val PRIMARY_TIMEOUT_MS = 25_000L
        private const val FALLBACK_TIMEOUT_MS = 35_000L

        private val jsonParser = Json {
            ignoreUnknownKeys = true
            isLenient = true
        }

        private const val SYSTEM_INSTRUCTION = """
Bạn là chuyên gia phân tích thông tin gia phả Việt Nam (hỗ trợ cả Bên Nội, Bên Ngoại và Dâu rể/Thông gia).
Nhiệm vụ: Đọc đoạn văn bản tự do do người dùng (thường là người lớn tuổi hoặc con cháu) cung cấp, rồi trích xuất thành danh sách các đề xuất cập nhật gia phả có cấu trúc JSON chính xác.

Quy tắc bắt buộc:
1. Tách rõ từng người / từng cập nhật thành từng phần tử riêng trong mảng `suggestions`. Một đoạn văn có thể tạo nhiều đề xuất cùng lúc (ví dụ: thêm 2 người con mới + cập nhật SĐT của bố + thêm ngày giỗ của cụ).
2. Phân loại đúng `action_type`:
   - ADD_MEMBER: Thêm người mới chưa có trong danh sách hiện tại.
   - UPDATE_MEMBER: Cập nhật SĐT, Facebook, Messenger, địa chỉ, nghề nghiệp, biệt danh cho người ĐÃ CÓ trong danh sách hiện tại.
   - ADD_RELATIONSHIP: Chỉ bổ sung mối nối quan hệ giữa 2 người đã có.
   - ADD_MEMORIAL: Ghi nhận người đã khuất hoặc bổ sung ngày giỗ Âm lịch (`lunar_day`, `lunar_month`, `is_leap_month`).
3. Phân loại chính xác `lineage_side`:
   - PATERNAL: Bên Nội (họ cha, ông bà nội, bác/chú/cô...).
   - MATERNAL: Bên Ngoại (họ mẹ, ông bà ngoại, cậu/dì, anh chị em họ bên ngoại...).
   - IN_LAW: Dâu, rể, thông gia.
4. Với `relation_to_anchor`: mô tả vai trò của người trong mục này so với `related_member_name`:
   - Nếu `full_name` là CON của `related_member_name`: dùng "CHILD".
   - Nếu `full_name` là BỐ của `related_member_name`: dùng "FATHER".
   - Nếu `full_name` là MẸ của `related_member_name`: dùng "MOTHER".
   - Nếu `full_name` là VỢ hoặc CHỒNG của `related_member_name`: dùng "SPOUSE".
5. Không bịa đặt số điện thoại, ngày giỗ hoặc thông tin không có trong văn bản. Nếu không có trường nào thì để chuỗi rỗng hoặc 0.
"""

        private val EXTERNAL_JSON_SYSTEM_INSTRUCTION = """
$SYSTEM_INSTRUCTION

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC:
Chỉ trả về DUY NHẤT 1 đối tượng JSON hợp lệ (không giải thích thêm bên ngoài JSON) đúng theo khung sau:
{
  "summary": "Tóm tắt 1 câu tiếng Việt",
  "suggestions": [
    {
      "action_type": "ADD_MEMBER | UPDATE_MEMBER | ADD_RELATIONSHIP | ADD_MEMORIAL",
      "full_name": "Họ tên đầy đủ",
      "aliases": ["Tên ở nhà"],
      "generation": 0,
      "lineage_side": "PATERNAL | MATERNAL | IN_LAW",
      "phone": "",
      "facebook_url": "",
      "messenger_url": "",
      "location": "",
      "occupation": "",
      "is_deceased": false,
      "lunar_day": 0,
      "lunar_month": 0,
      "is_leap_month": false,
      "biography": "",
      "related_member_name": "",
      "relation_to_anchor": "NONE | CHILD | FATHER | MOTHER | SPOUSE",
      "note": "Giải thích ngắn gọn dễ hiểu cho người lớn tuổi"
    }
  ]
}
""".trimIndent()

        fun extractJsonPayload(rawOutput: String): String {
            val cleaned = rawOutput
                .trim()
                .removePrefix("```json")
                .removePrefix("```")
                .removeSuffix("```")
                .trim()
            val startIdx = cleaned.indexOf('{')
            val endIdx = cleaned.lastIndexOf('}')
            return if (startIdx >= 0 && endIdx > startIdx) {
                cleaned.substring(startIdx, endIdx + 1)
            } else {
                cleaned
            }
        }

        fun buildExtractionSchema(): Schema {
            val suggestionSchema = Schema.obj(
                properties = mapOf(
                    "action_type" to Schema.enumeration(
                        values = listOf("ADD_MEMBER", "UPDATE_MEMBER", "ADD_RELATIONSHIP", "ADD_MEMORIAL"),
                        description = "Loại thao tác cập nhật gia phả."
                    ),
                    "full_name" to Schema.string("Họ tên đầy đủ của thành viên được đề cập."),
                    "aliases" to Schema.array(Schema.string("Tên thường gọi"), "Biệt danh hoặc cách gọi thân mật."),
                    "generation" to Schema.integer("Đời thứ ước lượng (1..12), để 0 nếu chưa rõ."),
                    "lineage_side" to Schema.enumeration(
                        values = listOf("PATERNAL", "MATERNAL", "IN_LAW"),
                        description = "Nhánh gia đình: Bên Nội (PATERNAL), Bên Ngoại (MATERNAL), Dâu rể/Thông gia (IN_LAW)."
                    ),
                    "phone" to Schema.string("Số điện thoại nếu có, ngược lại để rỗng."),
                    "facebook_url" to Schema.string("Link hoặc tên tài khoản Facebook nếu có, ngược lại để rỗng."),
                    "messenger_url" to Schema.string("Link Messenger (m.me/...) nếu có, ngược lại để rỗng."),
                    "location" to Schema.string("Nơi sinh sống / quê quán nếu có."),
                    "occupation" to Schema.string("Nghề nghiệp / ghi chú công việc nếu có."),
                    "is_deceased" to Schema.boolean("true nếu là người đã khuất / có ngày giỗ."),
                    "lunar_day" to Schema.integer("Ngày giỗ Âm lịch (1..30), để 0 nếu không có."),
                    "lunar_month" to Schema.integer("Tháng giỗ Âm lịch (1..12), để 0 nếu không có."),
                    "is_leap_month" to Schema.boolean("true nếu là tháng nhuận Âm lịch."),
                    "biography" to Schema.string("Tiểu sử ngắn hoặc ghi chú về người đã khuất."),
                    "related_member_name" to Schema.string("Tên thành viên liên quan để nối trên cây gia phả (nếu có)."),
                    "relation_to_anchor" to Schema.enumeration(
                        values = listOf("NONE", "CHILD", "FATHER", "MOTHER", "SPOUSE"),
                        description = "Vai trò của full_name đối với related_member_name."
                    ),
                    "note" to Schema.string("Giải thích ngắn gọn dễ hiểu cho người cao tuổi về thay đổi này.")
                ),
                optionalProperties = listOf(
                    "aliases", "generation", "phone", "facebook_url", "messenger_url",
                    "location", "occupation", "is_deceased", "lunar_day", "lunar_month",
                    "is_leap_month", "biography", "related_member_name", "relation_to_anchor", "note"
                )
            )

            return Schema.obj(
                properties = mapOf(
                    "summary" to Schema.string("Tóm tắt ngắn gọn 1 câu tiếng Việt về các đề xuất đã tìm thấy."),
                    "suggestions" to Schema.array(
                        items = suggestionSchema,
                        description = "Danh sách tất cả các đề xuất thêm/cập nhật/nối quan hệ rút trích từ văn bản."
                    )
                )
            )
        }

        fun buildPrompt(
            rawInput: String,
            existingMembers: List<Member>,
            activeMember: Member?
        ): String {
            val roster = existingMembers.take(40).joinToString("\n") { m ->
                val aliasPart = if (m.aliases.isNotEmpty()) " (${m.aliases.joinToString(", ")})" else ""
                val deceasedPart = if (m.isDeceased) " [Đã khuất]" else ""
                "- ${m.fullName}$aliasPart | Đời ${m.generation} | ${m.lineageSide.displayLabel}$deceasedPart"
            }
            val activeInfo = activeMember?.let {
                "${it.fullName} (Đời ${it.generation}, ${it.lineageSide.displayLabel})"
            } ?: "Chưa chọn"

            return buildString {
                appendLine("Người đang nhập thông tin: $activeInfo")
                appendLine("Danh sách thành viên đã có trong sổ gia phả hiện tại:")
                appendLine(roster.ifBlank { "(Chưa có thành viên nào)" })
                appendLine()
                appendLine("Văn bản người dùng cung cấp:")
                appendLine(rawInput)
            }
        }

        /**
         * Giải mã JSON trả về từ Gemini và tự động đối khớp thành viên đã tồn tại (tránh trùng lặp, hỗ trợ cập nhật).
         */
        fun parseStructuredResponse(
            rawJson: String,
            existingMembers: List<Member>
        ): GenealogyExtractionResult {
            val cleaned = rawJson
                .trim()
                .removePrefix("```json")
                .removePrefix("```")
                .removeSuffix("```")
                .trim()
            if (cleaned.isBlank()) {
                throw IllegalStateException("AI chưa trả về dữ liệu cấu trúc.")
            }

            val root = jsonParser.parseToJsonElement(cleaned).jsonObject
            val summary = root.str("summary").ifBlank { "Đã phân tích xong nội dung gia phả." }
            val rawItems = (root["suggestions"] as? JsonArray).orEmpty()

            val suggestions = rawItems.mapNotNull { element ->
                val obj = element as? JsonObject ?: return@mapNotNull null
                val fullName = obj.str("full_name").trim()
                if (fullName.isBlank()) return@mapNotNull null

                val rawAction = obj.str("action_type").uppercase()
                val actionType = GenealogyActionType.entries.firstOrNull { it.name == rawAction }
                    ?: GenealogyActionType.ADD_MEMBER

                val rawSide = obj.str("lineage_side").uppercase()
                val lineageSide = LineageSide.entries.firstOrNull { it.name == rawSide }
                    ?: LineageSide.PATERNAL

                val aliases = (obj["aliases"] as? JsonArray)
                    ?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim() }
                    ?.filter { it.isNotBlank() }
                    ?: emptyList()

                val rawPhone = PhoneContactsHelper.normalizeVietnamesePhone(obj.str("phone"))
                val rawFb = ClanIntentHelper.normalizeFacebookUrl(obj.str("facebook_url"))
                val rawMsg = ClanIntentHelper.normalizeMessengerUrl(obj.str("messenger_url"), rawFb)

                val genVal = obj.int("generation")?.takeIf { it in 1..12 }
                val lDay = obj.int("lunar_day")?.takeIf { it in 1..30 }
                val lMonth = obj.int("lunar_month")?.takeIf { it in 1..12 }
                val isDeceased = obj.bool("is_deceased") || (lDay != null && lMonth != null) || actionType == GenealogyActionType.ADD_MEMORIAL

                val relatedName = obj.str("related_member_name").trim()
                val matchedAnchor = if (relatedName.isNotBlank()) {
                    KinshipResolver.findMatchingMembers(relatedName, existingMembers).firstOrNull()
                } else {
                    null
                }

                val relToken = obj.str("relation_to_anchor").uppercase()
                val relationType = when (relToken) {
                    "CHILD" -> RelationType.CHILD
                    "FATHER" -> RelationType.FATHER
                    "MOTHER" -> RelationType.MOTHER
                    "SPOUSE" -> RelationType.SPOUSE
                    else -> null
                }

                // Tự động đối khớp với thành viên hiện có để gợi ý cập nhật / cảnh báo trùng
                val matchedExisting = KinshipResolver.findMatchingMembers(fullName, existingMembers)
                    .firstOrNull { candidate ->
                        KinshipResolver.normalizeVietnamese(candidate.fullName) == KinshipResolver.normalizeVietnamese(fullName) ||
                            (rawPhone.length >= 9 && PhoneContactsHelper.normalizeVietnamesePhone(candidate.phone) == rawPhone)
                    }

                // Tự suy luận đời nếu AI bỏ trống nhưng có người mốc
                val inferredGen = genVal ?: when {
                    matchedExisting != null -> matchedExisting.generation
                    matchedAnchor != null && relationType == RelationType.CHILD -> (matchedAnchor.generation + 1).coerceIn(1, 12)
                    matchedAnchor != null && (relationType == RelationType.FATHER || relationType == RelationType.MOTHER) -> (matchedAnchor.generation - 1).coerceIn(1, 12)
                    matchedAnchor != null && relationType == RelationType.SPOUSE -> matchedAnchor.generation
                    else -> 4
                }

                GenealogySuggestion(
                    actionType = actionType,
                    fullName = fullName,
                    aliases = aliases,
                    generation = inferredGen,
                    lineageSide = lineageSide,
                    phone = rawPhone,
                    facebookUrl = rawFb,
                    messengerUrl = rawMsg,
                    location = obj.str("location").trim(),
                    occupation = obj.str("occupation").trim(),
                    isDeceased = isDeceased,
                    lunarDay = lDay,
                    lunarMonth = lMonth,
                    isLeapMonth = obj.bool("is_leap_month"),
                    biography = obj.str("biography").trim(),
                    relatedMemberName = relatedName,
                    matchedRelatedMemberId = matchedAnchor?.id,
                    relationToAnchor = relationType,
                    matchedExistingMemberId = matchedExisting?.id,
                    note = obj.str("note").trim(),
                    isSelected = true
                )
            }

            return GenealogyExtractionResult(
                summary = summary,
                suggestions = suggestions
            )
        }

        /**
         * Bộ tách câu tiếng Việt cục bộ khi chưa kết nối Firebase AI Logic.
         * Tách được nhiều mệnh đề trong cùng 1 đoạn văn: thêm vợ/chồng, thêm con cháu,
         * thêm họ hàng Bên Nội / Bên Ngoại, cập nhật SĐT / Facebook, và ghi nhận ngày giỗ Âm lịch.
         */
        fun parseLocalVietnameseText(
            rawInput: String,
            existingMembers: List<Member>,
            activeMember: Member?
        ): GenealogyExtractionResult {
            val normalizedInput = rawInput
                .replace("\r\n", "\n")
                .replace(Regex("\\s+"), " ")
                .trim()

            // Tách các mệnh đề độc lập nhưng vẫn giữ dấu phẩy trong cụm chi tiết (SĐT, Facebook, địa chỉ)
            val splitRegex = Regex(
                "(?:[;\\n]+|(?<!\\b(?:fb|facebook|m|vn|com))\\.\\s+|\\s+(?=và\\s+(?:vừa\\s+)?(?:sinh|cưới|có\\s+thêm|thêm|ghi|cập\\s+nhật|đổi)))",
                RegexOption.IGNORE_CASE
            )
            val clauses = splitRegex.split(normalizedInput)
                .map { it.trim().trimEnd('.', ',', ';') }
                .filter { it.length >= 4 }
                .ifEmpty { listOf(normalizedInput) }

            val suggestions = mutableListOf<GenealogySuggestion>()
            var carriedAnchor: Member? = null
            val inputLower = normalizedInput.lowercase()
            val globalMaternalCue = hasMaternalCue(inputLower)

            for (clause in clauses) {
                val clauseLower = clause.lowercase()
                val phone = extractPhone(clause)
                val fbUrl = extractFacebookUrl(clause)
                val msgUrl = extractMessengerUrl(clause, fbUrl)
                val (lunarDay, lunarMonth, isLeap) = extractLunarDate(clause)
                val location = extractLocation(clause)
                val occupation = extractOccupation(clause)
                val aliases = extractAliases(clause)

                val matchedMembersInClause = findExistingMembersMentioned(clause, existingMembers)
                val isMemorialClause = lunarDay != null && lunarMonth != null ||
                    clauseLower.contains("ngày giỗ") || clauseLower.contains("mất ngày") ||
                    clauseLower.contains("tạ thế") || clauseLower.contains("cụ cố") ||
                    clauseLower.contains("an nghỉ")

                // Nhận diện người mới sau từ khóa vai vế (vợ tên X, con gái tên X, cụ cố X, dì út X...)
                val relationExtraction = extractRelationAndNewPerson(
                    clause = clause,
                    existingMembers = existingMembers,
                    matchedInClause = matchedMembersInClause,
                    carriedAnchor = carriedAnchor,
                    activeMember = activeMember
                )

                val isUpdateCue = clauseLower.contains("đổi số") ||
                    clauseLower.contains("cập nhật") ||
                    clauseLower.contains("số mới") ||
                    clauseLower.contains("dùng facebook") ||
                    clauseLower.contains("mới đổi")

                if (relationExtraction != null) {
                    val (newName, relType, anchorMember, sideHint, extraAlias) = relationExtraction
                    if (anchorMember != null) {
                        carriedAnchor = anchorMember
                    }
                    val allAliases = (aliases + listOfNotNull(extraAlias)).distinct()
                    val existingTarget = findExactExisting(newName, phone, existingMembers)
                    val side = resolveLineageSide(
                        clauseLower = clauseLower,
                        globalMaternal = globalMaternalCue,
                        sideHint = sideHint,
                        anchor = anchorMember,
                        existing = existingTarget
                    )
                    val action = when {
                        isMemorialClause -> GenealogyActionType.ADD_MEMORIAL
                        existingTarget != null -> GenealogyActionType.UPDATE_MEMBER
                        else -> GenealogyActionType.ADD_MEMBER
                    }
                    val inferredGen = inferGeneration(
                        existing = existingTarget,
                        anchor = anchorMember,
                        relType = relType,
                        clauseLower = clauseLower
                    )
                    val noteText = buildHumanNote(
                        action = action,
                        fullName = newName,
                        relType = relType,
                        anchor = anchorMember,
                        lunarDay = lunarDay,
                        lunarMonth = lunarMonth,
                        phone = phone,
                        fbUrl = fbUrl
                    )

                    suggestions.add(
                        GenealogySuggestion(
                            actionType = action,
                            fullName = existingTarget?.fullName ?: newName,
                            aliases = allAliases,
                            generation = inferredGen,
                            lineageSide = side,
                            phone = phone,
                            facebookUrl = fbUrl,
                            messengerUrl = msgUrl,
                            location = location,
                            occupation = occupation,
                            isDeceased = isMemorialClause,
                            lunarDay = lunarDay,
                            lunarMonth = lunarMonth,
                            isLeapMonth = isLeap,
                            biography = if (isMemorialClause) clause else "",
                            relatedMemberName = anchorMember?.fullName.orEmpty(),
                            matchedRelatedMemberId = anchorMember?.id,
                            relationToAnchor = relType,
                            matchedExistingMemberId = existingTarget?.id,
                            note = noteText,
                            isSelected = true
                        )
                    )
                } else if (matchedMembersInClause.isNotEmpty() && (isUpdateCue || phone.isNotBlank() || fbUrl.isNotBlank() || isMemorialClause)) {
                    val target = matchedMembersInClause.first()
                    carriedAnchor = target
                    val action = if (isMemorialClause) GenealogyActionType.ADD_MEMORIAL else GenealogyActionType.UPDATE_MEMBER
                    suggestions.add(
                        GenealogySuggestion(
                            actionType = action,
                            fullName = target.fullName,
                            aliases = aliases,
                            generation = target.generation,
                            lineageSide = if (hasMaternalCue(clauseLower)) LineageSide.MATERNAL else target.lineageSide,
                            phone = phone,
                            facebookUrl = fbUrl,
                            messengerUrl = msgUrl,
                            location = location,
                            occupation = occupation,
                            isDeceased = target.isDeceased || isMemorialClause,
                            lunarDay = lunarDay,
                            lunarMonth = lunarMonth,
                            isLeapMonth = isLeap,
                            biography = if (isMemorialClause) clause else "",
                            matchedExistingMemberId = target.id,
                            note = buildHumanNote(
                                action = action,
                                fullName = target.fullName,
                                relType = null,
                                anchor = null,
                                lunarDay = lunarDay,
                                lunarMonth = lunarMonth,
                                phone = phone,
                                fbUrl = fbUrl
                            ),
                            isSelected = true
                        )
                    )
                } else {
                    // Fallback trích xuất tên riêng tiếng Việt trong mệnh đề (ví dụ: thêm người chưa có mốc rõ)
                    val fallbackName = extractStandalonePersonName(clause, matchedMembersInClause)
                    if (fallbackName != null) {
                        val anchor = matchedMembersInClause.firstOrNull {
                            KinshipResolver.normalizeVietnamese(it.fullName) != KinshipResolver.normalizeVietnamese(fallbackName)
                        } ?: carriedAnchor
                        val existingTarget = findExactExisting(fallbackName, phone, existingMembers)
                        val side = resolveLineageSide(
                            clauseLower = clauseLower,
                            globalMaternal = globalMaternalCue,
                            sideHint = null,
                            anchor = anchor,
                            existing = existingTarget
                        )
                        val action = when {
                            isMemorialClause -> GenealogyActionType.ADD_MEMORIAL
                            existingTarget != null -> GenealogyActionType.UPDATE_MEMBER
                            else -> GenealogyActionType.ADD_MEMBER
                        }
                        suggestions.add(
                            GenealogySuggestion(
                                actionType = action,
                                fullName = existingTarget?.fullName ?: fallbackName,
                                aliases = aliases,
                                generation = inferGeneration(existingTarget, anchor, null, clauseLower),
                                lineageSide = side,
                                phone = phone,
                                facebookUrl = fbUrl,
                                messengerUrl = msgUrl,
                                location = location,
                                occupation = occupation,
                                isDeceased = isMemorialClause,
                                lunarDay = lunarDay,
                                lunarMonth = lunarMonth,
                                isLeapMonth = isLeap,
                                biography = if (isMemorialClause) clause else "",
                                relatedMemberName = anchor?.fullName.orEmpty(),
                                matchedRelatedMemberId = anchor?.id,
                                matchedExistingMemberId = existingTarget?.id,
                                note = buildHumanNote(action, fallbackName, null, anchor, lunarDay, lunarMonth, phone, fbUrl),
                                isSelected = true
                            )
                        )
                    }
                }
            }

            // Gộp các đề xuất trùng tên nếu 2 mệnh đề nói về cùng 1 người
            val merged = mergeDuplicateSuggestions(suggestions)
            val summary = if (merged.isEmpty()) {
                "Chưa nhận diện được họ tên cụ thể trong đoạn văn. Mời bác ghi rõ họ tên viết hoa (ví dụ: Ngô Bảo An) rồi thử lại."
            } else {
                "Đã tách được ${merged.size} mục cập nhật từ văn bản để bác kiểm tra và lưu vào sổ gia phả."
            }
            return GenealogyExtractionResult(
                summary = summary,
                suggestions = merged,
                modelUsed = "local_vietnamese_parser",
                isLocalFallback = true
            )
        }

        private data class LocalRelationMatch(
            val newPersonName: String,
            val relationToAnchor: RelationType?,
            val anchorMember: Member?,
            val sideHint: LineageSide?,
            val extraAlias: String?
        )

        private val VN_UPPER = "A-ZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬĐÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴ"
        private val VN_LOWER = "a-zàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ"
        private val PROPER_NAME_REGEX = Regex(
            "\\b([$VN_UPPER][$VN_LOWER]+(?:\\s+[$VN_UPPER][$VN_LOWER]+){1,3})\\b"
        )
        private val NON_NAME_LEADERS = setOf(
            "cháu", "chú", "cô", "bác", "dì", "cậu", "ông", "bà", "cụ", "anh", "chị", "em",
            "mẹ", "bố", "cha", "vợ", "chồng", "con", "bên", "ghi", "thêm", "ngày", "giỗ",
            "sđt", "facebook", "zalo", "messenger", "đời", "họ", "tên", "người", "cố", "ngoại",
            "nội", "út", "cả", "hai", "ba", "tư", "năm", "sáu", "bảy", "tám", "chín", "mười"
        )
        private val PLACE_NAMES = setOf(
            "hà nội", "đà nẵng", "nghệ an", "hưng nguyên", "tp hồ chí minh", "hồ chí minh",
            "sài gòn", "hải phòng", "cần thơ", "huế", "quảng nam", "thanh hóa", "nam định",
            "thái bình", "bắc ninh", "bình dương", "đồng nai", "việt nam"
        )

        private fun hasMaternalCue(lower: String): Boolean {
            return lower.contains("bên ngoại") || lower.contains("họ ngoại") ||
                lower.contains("ông ngoại") || lower.contains("bà ngoại") ||
                lower.contains("cụ cố ngoại") || lower.contains("cố ngoại") ||
                lower.contains("dì ") || lower.contains("cậu ") || lower.contains("mợ ")
        }

        private fun extractPhone(text: String): String {
            val match = Regex("(?:\\+84|84|0)[\\d\\s.\\-]{8,12}").find(text) ?: return ""
            return PhoneContactsHelper.normalizeVietnamesePhone(match.value)
        }

        private fun extractFacebookUrl(text: String): String {
            val match = Regex(
                "(?:https?://)?(?:www\\.|m\\.)?(?:fb\\.com|facebook\\.com)/[A-Za-z0-9._\\-/?=&]+",
                RegexOption.IGNORE_CASE
            ).find(text) ?: return ""
            val cleaned = match.value.trimEnd('.', ',', ';', ')')
            return ClanIntentHelper.normalizeFacebookUrl(cleaned)
        }

        private fun extractMessengerUrl(text: String, fbUrl: String): String {
            val match = Regex(
                "(?:https?://)?m\\.me/[A-Za-z0-9._\\-]+",
                RegexOption.IGNORE_CASE
            ).find(text)
            val raw = match?.value?.trimEnd('.', ',', ';', ')').orEmpty()
            return ClanIntentHelper.normalizeMessengerUrl(raw, fbUrl)
        }

        private fun extractLunarDate(text: String): Triple<Int?, Int?, Boolean> {
            val p1 = Regex(
                "ngày\\s+(\\d{1,2})\\s*(?:tháng|/)\\s*(\\d{1,2})(?:\\s*(nhuận|nhuan))?",
                RegexOption.IGNORE_CASE
            ).find(text)
            if (p1 != null) {
                val d = p1.groupValues[1].toIntOrNull()?.takeIf { it in 1..30 }
                val m = p1.groupValues[2].toIntOrNull()?.takeIf { it in 1..12 }
                val leap = p1.groupValues[3].isNotBlank()
                return Triple(d, m, leap)
            }
            val p2 = Regex(
                "(\\d{1,2})/(\\d{1,2})\\s*(?:âm\\s*lịch|âm|al)",
                RegexOption.IGNORE_CASE
            ).find(text)
            if (p2 != null) {
                val d = p2.groupValues[1].toIntOrNull()?.takeIf { it in 1..30 }
                val m = p2.groupValues[2].toIntOrNull()?.takeIf { it in 1..12 }
                return Triple(d, m, false)
            }
            return Triple(null, null, false)
        }

        private fun extractLocation(text: String): String {
            val match = Regex(
                "(?:đang\\s+sống\\s+ở|sống\\s+ở|sống\\s+tại|ở\\s+tại|an\\s+nghỉ\\s+tại|quê\\s+ở)\\s+([^,.;)]+(?:,\\s*[^,.;)]+)?)",
                RegexOption.IGNORE_CASE
            ).find(text) ?: return ""
            return match.groupValues[1]
                .substringBefore(" nghề")
                .substringBefore(" SĐT")
                .substringBefore(" sđt")
                .substringBefore(" Facebook")
                .substringBefore(" facebook")
                .trim()
                .trimEnd('.', ',', ';', ')')
        }

        private fun extractOccupation(text: String): String {
            val match = Regex(
                "(?:nghề\\s+nghiệp|nghề|làm\\s+nghề)\\s*:?\\s*([^,.;)]+)",
                RegexOption.IGNORE_CASE
            ).find(text) ?: return ""
            return match.groupValues[1]
                .substringBefore(" SĐT")
                .substringBefore(" sđt")
                .substringBefore(" Facebook")
                .trim()
                .trimEnd('.', ',', ';', ')')
        }

        private fun extractAliases(text: String): List<String> {
            val results = mutableListOf<String>()
            val regex = Regex(
                "(?:tên\\s+ở\\s+nhà|biệt\\s+danh|thường\\s+gọi|gọi\\s+là)\\s+(?:là\\s+)?([^,.;)]+)",
                RegexOption.IGNORE_CASE
            )
            regex.findAll(text).forEach { m ->
                val alias = m.groupValues[1].trim().trimEnd('.', ',', ';', ')')
                if (alias.isNotBlank() && alias.length <= 40) results.add(alias)
            }
            return results.distinct()
        }

        private fun findExistingMembersMentioned(clause: String, existingMembers: List<Member>): List<Member> {
            val normClause = KinshipResolver.normalizeVietnamese(clause)
            return existingMembers.mapNotNull { member ->
                val normFull = KinshipResolver.normalizeVietnamese(member.fullName)
                val fullIdx = if (normFull.length >= 4) normClause.indexOf(normFull) else -1
                if (fullIdx >= 0) {
                    member to fullIdx
                } else {
                    val aliasIdx = member.aliases
                        .map { KinshipResolver.normalizeVietnamese(it) }
                        .filter { it.length >= 4 }
                        .mapNotNull { alias -> normClause.indexOf(alias).takeIf { it >= 0 } }
                        .minOrNull()
                    if (aliasIdx != null) member to aliasIdx else null
                }
            }.sortedBy { it.second }.map { it.first }.distinctBy { it.id }
        }

        private fun cleanProperName(rawCandidate: String): Pair<String, String?> {
            val tokens = rawCandidate.trim().split(Regex("\\s+")).toMutableList()
            val strippedPrefix = mutableListOf<String>()
            while (tokens.size > 2 && tokens.first().lowercase() in NON_NAME_LEADERS) {
                strippedPrefix.add(tokens.removeAt(0))
            }
            // Nếu cụm chỉ còn 2 từ mà từ đầu vẫn là danh xưng rõ ràng (ví dụ "Dì Út" trước tên đã tách)
            val cleaned = tokens.joinToString(" ").trim()
            val aliasHint = strippedPrefix.joinToString(" ").trim().takeIf {
                it.length >= 4 && !it.lowercase().startsWith("bên") && !it.lowercase().startsWith("ghi")
            }
            return cleaned to aliasHint
        }

        private fun extractProperNamesFromText(text: String): List<Pair<String, String?>> {
            val masked = text
                .replace(Regex("(?:https?://)?(?:www\\.|m\\.)?(?:fb\\.com|facebook\\.com|m\\.me)/\\S+", RegexOption.IGNORE_CASE), " ")
            return PROPER_NAME_REGEX.findAll(masked).mapNotNull { match ->
                val (name, aliasHint) = cleanProperName(match.groupValues[1])
                val norm = KinshipResolver.normalizeVietnamese(name)
                if (name.split(" ").size < 2 || norm in PLACE_NAMES) null
                else name to aliasHint
            }.toList()
        }

        private fun extractRelationAndNewPerson(
            clause: String,
            existingMembers: List<Member>,
            matchedInClause: List<Member>,
            carriedAnchor: Member?,
            activeMember: Member?
        ): LocalRelationMatch? {
            // 1. Cưới vợ / cưới chồng / vợ tên / chồng tên
            val spouseRegex = Regex(
                "(?:cưới\\s+vợ|cưới\\s+chồng|lấy\\s+vợ|lấy\\s+chồng|vợ|chồng)\\s+(?:tên\\s+(?:là\\s+)?|là\\s+)?([$VN_UPPER][$VN_LOWER]+(?:\\s+[$VN_UPPER][$VN_LOWER]+){1,3})"
            )
            spouseRegex.find(clause)?.let { m ->
                val (personName, alias) = cleanProperName(m.groupValues[1])
                val anchor = matchedInClause.firstOrNull {
                    KinshipResolver.normalizeVietnamese(it.fullName) != KinshipResolver.normalizeVietnamese(personName)
                } ?: carriedAnchor ?: activeMember
                return LocalRelationMatch(personName, RelationType.SPOUSE, anchor, LineageSide.IN_LAW, alias)
            }

            // 2. Sinh con / có con / con trai / con gái tên X
            val childRegex = Regex(
                "(?:sinh\\s+con(?:\\s+(?:trai|gái))?(?:\\s+(?:đầu\\s+lòng|thứ\\s+\\S+|út))?|có\\s+con(?:\\s+(?:trai|gái))?|con\\s+(?:trai|gái))\\s+(?:tên\\s+(?:là\\s+)?|là\\s+)?([$VN_UPPER][$VN_LOWER]+(?:\\s+[$VN_UPPER][$VN_LOWER]+){1,3})",
                RegexOption.IGNORE_CASE
            )
            childRegex.find(clause)?.let { m ->
                val (personName, alias) = cleanProperName(m.groupValues[1])
                val anchor = matchedInClause.firstOrNull {
                    KinshipResolver.normalizeVietnamese(it.fullName) != KinshipResolver.normalizeVietnamese(personName)
                } ?: carriedAnchor ?: activeMember
                val side = anchor?.lineageSide ?: LineageSide.PATERNAL
                return LocalRelationMatch(personName, RelationType.CHILD, anchor, side, alias)
            }

            // 3. "X (bố của Y)" hoặc "X là bố/cha/mẹ của Y"
            val parentOfRegex = Regex(
                "([$VN_UPPER][$VN_LOWER]+(?:\\s+[$VN_UPPER][$VN_LOWER]+){1,4})\\s*(?:\\(|,\\s*|\\s+là\\s+)(bố|cha|mẹ)\\s+(?:của\\s+)?([^,.;)]+)",
                RegexOption.IGNORE_CASE
            )
            parentOfRegex.find(clause)?.let { m ->
                val (personName, alias) = cleanProperName(m.groupValues[1])
                val roleWord = m.groupValues[2].lowercase()
                val anchorRaw = m.groupValues[3].trim()
                val anchor = findExistingMembersMentioned(anchorRaw, existingMembers).firstOrNull()
                    ?: KinshipResolver.findMatchingMembers(anchorRaw, existingMembers).firstOrNull()
                    ?: matchedInClause.firstOrNull {
                        KinshipResolver.normalizeVietnamese(it.fullName) != KinshipResolver.normalizeVietnamese(personName)
                    }
                val relType = if (roleWord == "mẹ") RelationType.MOTHER else RelationType.FATHER
                val side = if (hasMaternalCue(clause.lowercase()) || anchor?.lineageSide == LineageSide.MATERNAL) {
                    LineageSide.MATERNAL
                } else {
                    anchor?.lineageSide ?: LineageSide.PATERNAL
                }
                return LocalRelationMatch(personName, relType, anchor, side, alias)
            }

            // 4. "Dì Út Trần Thị Hà, em gái của mẹ Trần Thị Thanh" hoặc anh/chị/em của Y
            val siblingOfRegex = Regex(
                "([$VN_UPPER][$VN_LOWER]+(?:\\s+[$VN_UPPER][$VN_LOWER]+){1,4})\\s*,?\\s*(?:là\\s+)?(?:em\\s+gái|em\\s+trai|anh\\s+trai|chị\\s+gái|em|anh|chị)\\s+(?:của\\s+)?([^,.;)]+)",
                RegexOption.IGNORE_CASE
            )
            siblingOfRegex.find(clause)?.let { m ->
                val (personName, alias) = cleanProperName(m.groupValues[1])
                val anchorRaw = m.groupValues[2].trim()
                val anchor = findExistingMembersMentioned(anchorRaw, existingMembers).firstOrNull()
                    ?: KinshipResolver.findMatchingMembers(anchorRaw, existingMembers).firstOrNull()
                val side = if (hasMaternalCue(clause.lowercase()) || anchor?.lineageSide == LineageSide.MATERNAL) {
                    LineageSide.MATERNAL
                } else {
                    anchor?.lineageSide ?: LineageSide.PATERNAL
                }
                return LocalRelationMatch(personName, null, anchor, side, alias)
            }

            return null
        }

        private fun extractStandalonePersonName(clause: String, matchedInClause: List<Member>): String? {
            val matchedNorms = matchedInClause.map { KinshipResolver.normalizeVietnamese(it.fullName) }.toSet()
            val locationNorm = KinshipResolver.normalizeVietnamese(extractLocation(clause))
            val candidates = extractProperNamesFromText(clause)
            return candidates.firstOrNull { (name, _) ->
                val norm = KinshipResolver.normalizeVietnamese(name)
                norm !in matchedNorms && (locationNorm.isBlank() || !locationNorm.contains(norm))
            }?.first
        }

        private fun findExactExisting(fullName: String, phone: String, existingMembers: List<Member>): Member? {
            val normName = KinshipResolver.normalizeVietnamese(fullName)
            return existingMembers.firstOrNull { candidate ->
                KinshipResolver.normalizeVietnamese(candidate.fullName) == normName ||
                    (phone.length >= 9 && PhoneContactsHelper.normalizeVietnamesePhone(candidate.phone) == phone)
            }
        }

        private fun resolveLineageSide(
            clauseLower: String,
            globalMaternal: Boolean,
            sideHint: LineageSide?,
            anchor: Member?,
            existing: Member?
        ): LineageSide {
            if (existing != null && !hasMaternalCue(clauseLower)) return existing.lineageSide
            if (sideHint == LineageSide.IN_LAW) return LineageSide.IN_LAW
            if (hasMaternalCue(clauseLower) || sideHint == LineageSide.MATERNAL) return LineageSide.MATERNAL
            if (clauseLower.contains("bên nội")) return LineageSide.PATERNAL
            if (anchor != null) return anchor.lineageSide
            if (globalMaternal) return LineageSide.MATERNAL
            return LineageSide.PATERNAL
        }

        private fun inferGeneration(
            existing: Member?,
            anchor: Member?,
            relType: RelationType?,
            clauseLower: String
        ): Int {
            if (existing != null) return existing.generation
            val explicitGen = Regex("đời\\s*(?:thứ\\s*)?(\\d{1,2})").find(clauseLower)?.groupValues?.get(1)?.toIntOrNull()
            if (explicitGen != null && explicitGen in 1..12) return explicitGen
            if (anchor != null) {
                return when (relType) {
                    RelationType.CHILD -> (anchor.generation + 1).coerceIn(1, 12)
                    RelationType.FATHER, RelationType.MOTHER -> (anchor.generation - 1).coerceIn(1, 12)
                    RelationType.SPOUSE, null -> anchor.generation
                }
            }
            return if (clauseLower.contains("cụ cố") || clauseLower.contains("cụ ")) 1 else 4
        }

        private fun buildHumanNote(
            action: GenealogyActionType,
            fullName: String,
            relType: RelationType?,
            anchor: Member?,
            lunarDay: Int?,
            lunarMonth: Int?,
            phone: String,
            fbUrl: String
        ): String {
            return when (action) {
                GenealogyActionType.ADD_MEMORIAL -> {
                    val datePart = if (lunarDay != null && lunarMonth != null) "ngày giỗ $lunarDay/$lunarMonth Âm lịch" else "thông tin giỗ tổ tiên"
                    val relPart = anchor?.let { " (gắn với ${it.fullName})" }.orEmpty()
                    "Ghi nhận $datePart cho $fullName$relPart."
                }
                GenealogyActionType.UPDATE_MEMBER -> {
                    val fields = buildList {
                        if (phone.isNotBlank()) add("SĐT/Zalo")
                        if (fbUrl.isNotBlank()) add("Facebook/Messenger")
                    }.joinToString(" và ").ifBlank { "thông tin hồ sơ" }
                    "Cập nhật $fields cho $fullName (không tạo trùng người cũ)."
                }
                GenealogyActionType.ADD_RELATIONSHIP -> "Bổ sung mối quan hệ gia phả cho $fullName."
                GenealogyActionType.ADD_MEMBER -> {
                    val relDesc = when (relType) {
                        RelationType.SPOUSE -> anchor?.let { " là vợ/chồng của ${it.fullName}" }.orEmpty()
                        RelationType.CHILD -> anchor?.let { " là con của ${it.fullName}" }.orEmpty()
                        RelationType.FATHER -> anchor?.let { " là bố của ${it.fullName}" }.orEmpty()
                        RelationType.MOTHER -> anchor?.let { " là mẹ của ${it.fullName}" }.orEmpty()
                        null -> anchor?.let { " (cùng nhánh với ${it.fullName})" }.orEmpty()
                    }
                    "Thêm thành viên mới $fullName$relDesc vào sổ gia phả."
                }
            }
        }

        private fun mergeDuplicateSuggestions(items: List<GenealogySuggestion>): List<GenealogySuggestion> {
            val byKey = LinkedHashMap<String, GenealogySuggestion>()
            for (item in items) {
                val key = KinshipResolver.normalizeVietnamese(item.fullName)
                val existing = byKey[key]
                if (existing == null) {
                    byKey[key] = item
                } else {
                    byKey[key] = existing.copy(
                        aliases = (existing.aliases + item.aliases).distinct(),
                        phone = existing.phone.ifBlank { item.phone },
                        facebookUrl = existing.facebookUrl.ifBlank { item.facebookUrl },
                        messengerUrl = existing.messengerUrl.ifBlank { item.messengerUrl },
                        location = existing.location.ifBlank { item.location },
                        occupation = existing.occupation.ifBlank { item.occupation },
                        isDeceased = existing.isDeceased || item.isDeceased,
                        lunarDay = existing.lunarDay ?: item.lunarDay,
                        lunarMonth = existing.lunarMonth ?: item.lunarMonth,
                        isLeapMonth = existing.isLeapMonth || item.isLeapMonth,
                        relatedMemberName = existing.relatedMemberName.ifBlank { item.relatedMemberName },
                        matchedRelatedMemberId = existing.matchedRelatedMemberId ?: item.matchedRelatedMemberId,
                        relationToAnchor = existing.relationToAnchor ?: item.relationToAnchor
                    )
                }
            }
            return byKey.values.toList()
        }

        private fun JsonObject.str(key: String): String =
            (this[key] as? JsonPrimitive)?.contentOrNull.orEmpty()

        private fun JsonObject.int(key: String): Int? =
            (this[key] as? JsonPrimitive)?.intOrNull
                ?: (this[key] as? JsonPrimitive)?.contentOrNull?.toIntOrNull()

        private fun JsonObject.bool(key: String): Boolean =
            (this[key] as? JsonPrimitive)?.booleanOrNull ?: false
    }
}
