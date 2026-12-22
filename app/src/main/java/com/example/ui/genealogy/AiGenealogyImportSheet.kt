package com.example.ui.genealogy

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.TempleBuddhist
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.ai.AiGenealogyUiState
import com.example.data.ai.GenealogyActionType
import com.example.data.ai.GenealogySuggestion
import com.example.domain.model.LineageSide
import com.example.domain.model.RelationType
import com.example.platform.ClanIntentHelper
import com.example.platform.PhoneContactsHelper

private data class SampleGenealogyPrompt(
    val title: String,
    val text: String
)

private val SAMPLE_PROMPTS = listOf(
    SampleGenealogyPrompt(
        title = "Thêm cháu mới & vợ/chồng",
        text = "Cháu Ngô Quang Nam mới cưới vợ tên Phạm Thùy Linh (SĐT 0984123456, Facebook fb.com/phamthuylinh, đang sống ở Đà Nẵng) và vừa sinh con gái đầu lòng tên Ngô Bảo An (tên ở nhà Bé Bông)."
    ),
    SampleGenealogyPrompt(
        title = "Thêm họ hàng Bên Ngoại",
        text = "Bên ngoại có thêm Dì Út Trần Thị Hà, em gái của mẹ Trần Thị Thanh, sống tại Huế, nghề giáo viên, SĐT 0914556688, Facebook fb.com/tranthiha.hue."
    ),
    SampleGenealogyPrompt(
        title = "Cập nhật SĐT & Facebook",
        text = "Chú Ba Ngô Văn An mới đổi số điện thoại sang 0919888999 và dùng Facebook fb.com/chuba.ngovanan."
    ),
    SampleGenealogyPrompt(
        title = "Ghi ngày giỗ cụ bên ngoại",
        text = "Ghi thêm ngày giỗ Cụ Cố ngoại Trần Đình Long (bố của Ông Ngoại Trần Văn Minh), mất ngày 20 tháng 4 âm lịch, an nghỉ tại Hưng Nguyên, Nghệ An."
    )
)

/**
 * Màn hình 1 cột tối giản cho người cao tuổi:
 * Bước 1: Nhập hoặc dán đoạn văn bản bất kỳ (nhiều người / nhiều cập nhật cùng lúc).
 * Bước 2: AI phân tích cấu trúc & đề xuất từng thẻ rõ ràng (có thể chọn/bỏ chọn, chỉnh Bên Nội/Ngoại).
 * Bước 3: Bấm 1 nút để lưu tất cả vào gia phả.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AiGenealogyImportSheet(
    state: AiGenealogyUiState,
    activeModelLabel: String = "Mặc định của ứng dụng",
    onOpenAiProviderSettings: (() -> Unit)? = null,
    onAnalyzeText: (String) -> Unit,
    onToggleSuggestion: (String) -> Unit,
    onChangeSuggestionSide: (String, LineageSide) -> Unit,
    onEditSuggestion: (GenealogySuggestion) -> Unit = {},
    onCommitSelected: () -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var inputText by remember { mutableStateOf("") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Filled.AutoAwesome,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(28.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Cập nhật gia phả bằng AI",
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Chỉ cần gõ hoặc dán thông tin như kể chuyện, AI sẽ tự tách thành từng hồ sơ để bác kiểm tra và lưu.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Hiển thị model AI đang dùng & lối tắt gắn API Key ngoài
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Filled.Key,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Model: $activeModelLabel",
                        style = MaterialTheme.typography.labelLarge,
                        modifier = Modifier.weight(1f)
                    )
                    if (onOpenAiProviderSettings != null) {
                        TextButton(
                            onClick = onOpenAiProviderSettings,
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("genealogy_open_ai_provider_btn")
                        ) {
                            Text("Đổi API Key")
                        }
                    }
                }
            }

            // Ô nhập văn bản lớn, rõ ràng cho người cao tuổi
            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                label = { Text("Nhập thông tin người thân / ngày giỗ / đổi SĐT") },
                placeholder = {
                    Text("Ví dụ: Cháu Nam mới sinh con gái Ngô Bảo An; Dì Út Trần Thị Hà bên ngoại SĐT 0914...")
                },
                minLines = 4,
                maxLines = 8,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("ai_genealogy_text_input")
            )

            // Gợi ý tình huống mẫu dạng 1 cột dễ bấm
            Text(
                text = "Hoặc bấm thử 1 tình huống mẫu:",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SAMPLE_PROMPTS.forEachIndexed { index, sample ->
                    Surface(
                        onClick = { inputText = sample.text },
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("ai_genealogy_sample_$index")
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                            Text(
                                text = sample.title,
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = sample.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2
                            )
                        }
                    }
                }
            }

            Button(
                onClick = { onAnalyzeText(inputText) },
                enabled = inputText.trim().length >= 4 && state !is AiGenealogyUiState.Analyzing,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .testTag("ai_genealogy_analyze_button")
            ) {
                if (state is AiGenealogyUiState.Analyzing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(22.dp),
                        strokeWidth = 2.5.dp,
                        color = MaterialTheme.colorScheme.onPrimary
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text("AI đang đọc và phân tích…", style = MaterialTheme.typography.titleSmall)
                } else {
                    Icon(Icons.Filled.AutoAwesome, contentDescription = null, modifier = Modifier.size(22.dp))
                    Spacer(modifier = Modifier.width(10.dp))
                    Text("Phân tích bằng AI", style = MaterialTheme.typography.titleSmall)
                }
            }

            when (state) {
                is AiGenealogyUiState.Idle,
                is AiGenealogyUiState.Analyzing -> Unit

                is AiGenealogyUiState.Error -> {
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("ai_genealogy_error_banner")
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Icon(
                                imageVector = Icons.Filled.ErrorOutline,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(22.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = state.message,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onErrorContainer
                            )
                        }
                    }
                }

                is AiGenealogyUiState.Ready -> {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(
                                text = "AI đề xuất ${state.result.suggestions.size} cập nhật",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = state.result.summary,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            if (state.result.isLocalFallback) {
                                Text(
                                    text = "Đang dùng bộ tách câu tiếng Việt cục bộ — khi kết nối Firebase AI Logic, ứng dụng tự động dùng Gemini trực tuyến.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.testTag("ai_genealogy_local_fallback_badge")
                                )
                            }
                        }
                    }

                    if (state.result.suggestions.isEmpty()) {
                        Text(
                            text = "AI chưa tìm thấy tên thành viên hoặc cập nhật cụ thể nào trong đoạn văn. Mời bác ghi rõ họ tên hoặc mối quan hệ rồi bấm phân tích lại.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            state.result.suggestions.forEach { item ->
                                GenealogySuggestionCard(
                                    suggestion = item,
                                    onToggleSelected = { onToggleSuggestion(item.id) },
                                    onChangeSide = { side -> onChangeSuggestionSide(item.id, side) },
                                    onEditSuggestion = onEditSuggestion
                                )
                            }
                        }

                        val selectedCount = state.result.suggestions.count { it.isSelected }
                        Button(
                            onClick = onCommitSelected,
                            enabled = selectedCount > 0,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 56.dp)
                                .testTag("ai_genealogy_commit_button")
                        ) {
                            Icon(Icons.Filled.Save, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = "Lưu $selectedCount mục đã chọn vào gia phả",
                                style = MaterialTheme.typography.titleSmall
                            )
                        }

                        OutlinedButton(
                            onClick = onReset,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                        ) {
                            Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Xóa kết quả để nhập lại")
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun GenealogySuggestionCard(
    suggestion: GenealogySuggestion,
    onToggleSelected: () -> Unit,
    onChangeSide: (LineageSide) -> Unit,
    onEditSuggestion: (GenealogySuggestion) -> Unit
) {
    var isEditing by remember(suggestion.id) { mutableStateOf(false) }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("ai_suggestion_card_${suggestion.id}"),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (suggestion.isSelected) {
                MaterialTheme.colorScheme.surface
            } else {
                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
            }
        ),
        border = BorderStroke(
            width = if (suggestion.isSelected) 1.5.dp else 1.dp,
            color = if (suggestion.isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
        )
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onToggleSelected() },
                verticalAlignment = Alignment.CenterVertically
            ) {
                Checkbox(
                    checked = suggestion.isSelected,
                    onCheckedChange = { onToggleSelected() }
                )
                Spacer(modifier = Modifier.width(6.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = suggestion.actionType.displayLabel,
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = suggestion.fullName,
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
                Icon(
                    imageVector = if (suggestion.isDeceased || suggestion.actionType == GenealogyActionType.ADD_MEMORIAL) {
                        Icons.Filled.TempleBuddhist
                    } else if (suggestion.matchedExistingMemberId != null) {
                        Icons.Filled.CheckCircle
                    } else {
                        Icons.Filled.PersonAdd
                    },
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.secondary
                )
            }

            if (suggestion.note.isNotBlank()) {
                Text(
                    text = suggestion.note,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Chi tiết đã trích xuất dạng 1 cột rõ ràng
            val details = buildList {
                suggestion.generation?.let { add("Đời thứ: $it") }
                if (suggestion.aliases.isNotEmpty()) add("Tên thường gọi: ${suggestion.aliases.joinToString(", ")}")
                if (suggestion.relatedMemberName.isNotBlank()) {
                    val relText = when (suggestion.relationToAnchor) {
                        RelationType.CHILD -> "Là CON của ${suggestion.relatedMemberName}"
                        RelationType.FATHER -> "Là BỐ của ${suggestion.relatedMemberName}"
                        RelationType.MOTHER -> "Là MẸ của ${suggestion.relatedMemberName}"
                        RelationType.SPOUSE -> "Là VỢ/CHỒNG của ${suggestion.relatedMemberName}"
                        null -> "Liên quan tới ${suggestion.relatedMemberName}"
                    }
                    add("Quan hệ: $relText")
                }
                if (suggestion.phone.isNotBlank()) add("Số điện thoại: ${suggestion.phone}")
                if (suggestion.facebookUrl.isNotBlank()) add("Facebook: ${suggestion.facebookUrl}")
                if (suggestion.messengerUrl.isNotBlank()) add("Messenger: ${suggestion.messengerUrl}")
                if (suggestion.location.isNotBlank()) add("Nơi ở / Quê: ${suggestion.location}")
                if (suggestion.occupation.isNotBlank()) add("Nghề nghiệp: ${suggestion.occupation}")
                if (suggestion.lunarDay != null && suggestion.lunarMonth != null) {
                    val leap = if (suggestion.isLeapMonth) " (nhuận)" else ""
                    add("Ngày giỗ Âm lịch: ${suggestion.lunarDay}/${suggestion.lunarMonth}$leap")
                }
                if (suggestion.matchedExistingMemberId != null) {
                    add("Đã khớp người có sẵn trong sổ → sẽ gộp cập nhật (không tạo trùng)")
                }
            }
            details.forEach { line ->
                Text(
                    text = "• $line",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }

            // Nút mở/đóng chỉnh sửa trực tiếp từng trường trước khi lưu
            OutlinedButton(
                onClick = { isEditing = !isEditing },
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .testTag("ai_suggestion_edit_toggle_${suggestion.id}")
            ) {
                Icon(
                    imageVector = if (isEditing) Icons.Filled.ExpandLess else Icons.Filled.Edit,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(if (isEditing) "Xong chỉnh sửa" else "Chỉnh sửa thông tin mục này")
            }

            if (isEditing) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = suggestion.fullName,
                        onValueChange = { onEditSuggestion(suggestion.copy(fullName = it)) },
                        label = { Text("Họ và tên") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = suggestion.phone,
                        onValueChange = {
                            onEditSuggestion(
                                suggestion.copy(phone = PhoneContactsHelper.normalizeVietnamesePhone(it))
                            )
                        },
                        label = { Text("Số điện thoại (dùng cho Gọi & Zalo)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = suggestion.facebookUrl,
                        onValueChange = { rawFb ->
                            val normFb = ClanIntentHelper.normalizeFacebookUrl(rawFb)
                            val normMsg = suggestion.messengerUrl.ifBlank {
                                ClanIntentHelper.normalizeMessengerUrl("", normFb)
                            }
                            onEditSuggestion(suggestion.copy(facebookUrl = rawFb, messengerUrl = normMsg))
                        },
                        label = { Text("Facebook (ví dụ: fb.com/ten)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = suggestion.location,
                        onValueChange = { onEditSuggestion(suggestion.copy(location = it)) },
                        label = { Text("Nơi ở / Quê quán") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = suggestion.generation?.toString().orEmpty(),
                        onValueChange = { raw ->
                            val digits = raw.filter(Char::isDigit).take(2)
                            onEditSuggestion(suggestion.copy(generation = digits.toIntOrNull()?.coerceIn(1, 12)))
                        },
                        label = { Text("Đời thứ (1 - 12)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (suggestion.isDeceased || suggestion.actionType == GenealogyActionType.ADD_MEMORIAL) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = suggestion.lunarDay?.toString().orEmpty(),
                                onValueChange = { raw ->
                                    val v = raw.filter(Char::isDigit).take(2).toIntOrNull()?.coerceIn(1, 30)
                                    onEditSuggestion(suggestion.copy(lunarDay = v))
                                },
                                label = { Text("Ngày giỗ ÂL") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = suggestion.lunarMonth?.toString().orEmpty(),
                                onValueChange = { raw ->
                                    val v = raw.filter(Char::isDigit).take(2).toIntOrNull()?.coerceIn(1, 12)
                                    onEditSuggestion(suggestion.copy(lunarMonth = v))
                                },
                                label = { Text("Tháng giỗ ÂL") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }

            // Nút chọn nhanh Bên Nội / Bên Ngoại / Thông gia
            Text(
                text = "Thuộc nhánh gia đình:",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LineageSide.entries.forEach { side ->
                    FilterChip(
                        selected = suggestion.lineageSide == side,
                        onClick = { onChangeSide(side) },
                        label = {
                            Text(
                                text = side.displayLabel,
                                style = MaterialTheme.typography.bodyMedium
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                    )
                }
            }
        }
    }
}
