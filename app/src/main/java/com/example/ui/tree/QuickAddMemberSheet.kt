package com.example.ui.tree

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.domain.util.KinshipResolver

/**
 * Cấu hình khởi tạo nhanh khi bấm thêm trực tiếp từ thẻ 1 thành viên trên sơ đồ cây.
 */
data class AddMemberPreset(
    val anchorMember: Member? = null,
    val relationType: RelationType = RelationType.FATHER
)

internal fun computeAutoGeneration(anchor: Member?, relationType: RelationType): Int {
    if (anchor == null) return 5
    return when (relationType) {
        RelationType.FATHER, RelationType.MOTHER -> (anchor.generation + 1).coerceIn(1, 12)
        RelationType.SPOUSE -> anchor.generation.coerceIn(1, 12)
        RelationType.CHILD -> (anchor.generation - 1).coerceIn(1, 12)
    }
}

internal fun relationActionLabel(relationType: RelationType): String = when (relationType) {
    RelationType.FATHER -> "Con của Cha"
    RelationType.MOTHER -> "Con của Mẹ"
    RelationType.SPOUSE -> "Vợ / Chồng"
    RelationType.CHILD -> "Cha / Mẹ"
}

internal fun buildRelationPreviewText(
    fullName: String,
    anchor: Member?,
    relationType: RelationType,
    generation: Int,
    lineageSide: LineageSide
): String {
    val displayName = fullName.trim().ifBlank { "Người mới" }
    if (anchor == null) {
        return "$displayName • Đời $generation (${lineageSide.shortLabel}, chưa gắn nhánh)"
    }
    val rolePhrase = when (relationType) {
        RelationType.FATHER -> "Con của ${anchor.fullName}"
        RelationType.MOTHER -> "Con của ${anchor.fullName}"
        RelationType.SPOUSE -> "Vợ / Chồng của ${anchor.fullName}"
        RelationType.CHILD -> "Cha / Mẹ của ${anchor.fullName}"
    }
    return "$displayName là $rolePhrase • Tự xếp Đời $generation (${lineageSide.shortLabel})"
}

/**
 * BottomSheet thêm thành viên tối giản (chỉ cần Họ tên + chọn người nối nhánh là lưu ngay,
 * tự tính Đời thứ và kế thừa Bên Nội / Bên Ngoại; các trường phụ thu gọn 1 chạm).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickAddMemberSheet(
    existingMembers: List<Member>,
    activeMember: Member?,
    preset: AddMemberPreset = AddMemberPreset(),
    onDismiss: () -> Unit,
    onConfirmAdd: (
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
        lineageSide: LineageSide,
        facebookUrl: String
    ) -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val defaultAnchor = remember(preset, activeMember, existingMembers) {
        preset.anchorMember
            ?: activeMember
            ?: existingMembers.firstOrNull { !it.isDeceased }
            ?: existingMembers.firstOrNull()
    }

    var fullName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var selectedAnchorId by remember { mutableStateOf<String?>(defaultAnchor?.id) }
    var selectedRelation by remember { mutableStateOf(preset.relationType) }
    var generation by remember {
        mutableIntStateOf(computeAutoGeneration(defaultAnchor, preset.relationType))
    }
    var generationManuallyEdited by remember { mutableStateOf(false) }
    var lineageSide by remember {
        mutableStateOf(defaultAnchor?.lineageSide ?: LineageSide.PATERNAL)
    }

    // Nếu mở trực tiếp từ thẻ 1 thành viên trên cây → thu gọn bộ chọn nhánh để nhập tên là lưu ngay
    var showAnchorPicker by remember { mutableStateOf(preset.anchorMember == null) }
    var anchorSearch by remember { mutableStateOf("") }

    // Các trường bổ sung thu gọn mặc định cho gọn mắt, dễ dùng với người lớn tuổi
    var showMoreFields by remember { mutableStateOf(false) }
    var aliases by remember { mutableStateOf("") }
    var location by remember { mutableStateOf("Nghệ An") }
    var occupation by remember { mutableStateOf("") }
    var facebookUrl by remember { mutableStateOf("") }
    var isDeceased by remember { mutableStateOf(false) }
    var lunarDayText by remember { mutableStateOf("15") }
    var lunarMonthText by remember { mutableStateOf("7") }

    var lastSavedName by remember { mutableStateOf<String?>(null) }

    val selectedAnchor = remember(selectedAnchorId, existingMembers) {
        existingMembers.firstOrNull { it.id == selectedAnchorId }
    }

    val sortedMembers = remember(existingMembers, activeMember, preset.anchorMember, anchorSearch) {
        val base = existingMembers.sortedWith(
            compareByDescending<Member> { it.id == preset.anchorMember?.id }
                .thenByDescending { it.id == activeMember?.id }
                .thenBy { it.isDeceased }
                .thenBy { it.generation }
        )
        val q = anchorSearch.trim()
        if (q.isBlank()) {
            base
        } else {
            val normQ = KinshipResolver.normalizeVietnamese(q)
            base.filter { m ->
                val corpus = KinshipResolver.normalizeVietnamese(
                    (listOf(m.fullName, "doi ${m.generation}") + m.aliases).joinToString(" ")
                )
                corpus.contains(normQ)
            }
        }
    }

    fun applyAnchorOrRelation(nextAnchor: Member?, nextRelation: RelationType) {
        selectedAnchorId = nextAnchor?.id
        selectedRelation = nextRelation
        if (!generationManuallyEdited) {
            generation = computeAutoGeneration(nextAnchor, nextRelation)
        }
        if (nextAnchor != null) {
            lineageSide = nextAnchor.lineageSide
        }
    }

    fun submit(keepOpenForNext: Boolean) {
        val cleanName = fullName.trim()
        if (cleanName.length < 2) return
        onConfirmAdd(
            cleanName,
            aliases,
            generation,
            phone,
            location,
            occupation,
            isDeceased,
            if (isDeceased) lunarDayText.toIntOrNull() else null,
            if (isDeceased) lunarMonthText.toIntOrNull() else null,
            selectedAnchorId,
            if (selectedAnchorId != null) selectedRelation else null,
            lineageSide,
            facebookUrl
        )
        if (keepOpenForNext) {
            lastSavedName = cleanName
            fullName = ""
            phone = ""
            aliases = ""
            facebookUrl = ""
            isDeceased = false
        } else {
            onDismiss()
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp, vertical = 6.dp)
                .testTag("tree_add_member_dialog"),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Tiêu đề rõ ràng
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Filled.PersonAdd,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(26.dp)
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = if (preset.anchorMember != null) {
                            "Thêm ${relationActionLabel(selectedRelation)}"
                        } else {
                            "Thêm thành viên nhanh"
                        },
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Filled.Close, contentDescription = "Đóng")
                }
            }

            // Thông báo đã lưu khi dùng "Lưu & thêm tiếp"
            AnimatedVisibility(visible = lastSavedName != null) {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.CheckCircle,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Đã lưu ${lastSavedName.orEmpty()}! Nhập người tiếp theo bên dưới.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
            }

            // Thẻ xem trước vị trí trên sơ đồ cây (tự cập nhật theo thời gian thực)
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("tree_add_preview_banner")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.AccountTree,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(22.dp)
                    )
                    Text(
                        text = buildRelationPreviewText(
                            fullName = fullName,
                            anchor = selectedAnchor,
                            relationType = selectedRelation,
                            generation = generation,
                            lineageSide = lineageSide
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Bước 1: Chỉ 2 trường chính (Họ tên + SĐT tùy chọn)
            OutlinedTextField(
                value = fullName,
                onValueChange = { fullName = it },
                label = { Text("Họ và tên *") },
                placeholder = { Text("Ví dụ: Ngô Minh Khang") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("tree_add_name_input")
            )

            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Số điện thoại (không bắt buộc)") },
                placeholder = { Text("Để gọi điện / nhắn Zalo nhanh") },
                leadingIcon = { Icon(Icons.Filled.Phone, contentDescription = null) },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("tree_add_phone_input")
            )

            // Bước 2: Gắn vào sơ đồ cây (thu gọn 1 dòng khi mở từ thẻ thành viên)
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Gắn vào sơ đồ cây",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        if (!showAnchorPicker) {
                            TextButton(
                                onClick = { showAnchorPicker = true },
                                modifier = Modifier
                                    .heightIn(min = 48.dp)
                                    .testTag("tree_add_change_anchor_btn")
                            ) {
                                Text("Đổi người / quan hệ")
                            }
                        }
                    }

                    if (!showAnchorPicker && selectedAnchor != null) {
                        Text(
                            text = "${relationActionLabel(selectedRelation)}: ${selectedAnchor.fullName} (Đời ${selectedAnchor.generation})",
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }

                    AnimatedVisibility(visible = showAnchorPicker) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            // 4 lựa chọn quan hệ dạng 2x2 rộng rãi, dễ bấm (>=48dp)
                            val relationRows = listOf(
                                listOf(
                                    RelationType.FATHER to "Con của Cha",
                                    RelationType.MOTHER to "Con của Mẹ"
                                ),
                                listOf(
                                    RelationType.SPOUSE to "Vợ / Chồng",
                                    RelationType.CHILD to "Cha / Mẹ"
                                )
                            )
                            relationRows.forEach { pair ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    pair.forEach { (type, label) ->
                                        FilterChip(
                                            selected = selectedRelation == type && selectedAnchorId != null,
                                            onClick = {
                                                val anchor = selectedAnchor ?: defaultAnchor
                                                applyAnchorOrRelation(anchor, type)
                                            },
                                            label = {
                                                Text(
                                                    text = label,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            },
                                            colors = FilterChipDefaults.filterChipColors(
                                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer
                                            ),
                                            modifier = Modifier
                                                .weight(1f)
                                                .heightIn(min = 48.dp)
                                        )
                                    }
                                }
                            }

                            if (existingMembers.size > 5) {
                                OutlinedTextField(
                                    value = anchorSearch,
                                    onValueChange = { anchorSearch = it },
                                    placeholder = { Text("Tìm nhanh người để nối nhánh…") },
                                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                                    trailingIcon = {
                                        if (anchorSearch.isNotBlank()) {
                                            IconButton(onClick = { anchorSearch = "" }) {
                                                Icon(Icons.Filled.Close, contentDescription = "Xóa tìm kiếm")
                                            }
                                        }
                                    },
                                    singleLine = true,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }

                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                item(key = "no_anchor") {
                                    FilterChip(
                                        selected = selectedAnchorId == null,
                                        onClick = {
                                            selectedAnchorId = null
                                        },
                                        label = { Text("Chưa gắn nhánh") },
                                        modifier = Modifier.heightIn(min = 48.dp)
                                    )
                                }
                                items(sortedMembers, key = { it.id }) { candidate ->
                                    FilterChip(
                                        selected = selectedAnchorId == candidate.id,
                                        onClick = {
                                            applyAnchorOrRelation(candidate, selectedRelation)
                                        },
                                        label = {
                                            Text("${candidate.fullName} (Đ${candidate.generation})")
                                        },
                                        modifier = Modifier.heightIn(min = 48.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bước 3: Thông tin bổ sung thu gọn (Biệt danh, Đời thứ, Nhánh Nội/Ngoại, Quê quán, Ngày giỗ)
            OutlinedButton(
                onClick = { showMoreFields = !showMoreFields },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 50.dp)
                    .testTag("tree_add_more_toggle")
            ) {
                Icon(
                    imageVector = if (showMoreFields) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (showMoreFields) {
                        "Thu gọn thông tin bổ sung"
                    } else {
                        "Thêm chi tiết (Đời $generation, ${lineageSide.shortLabel}, ngày giỗ…)"
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            AnimatedVisibility(visible = showMoreFields) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    // Bộ chỉnh Đời thứ bằng nút - / + to rõ dễ bấm
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text(
                                    text = "Đời thứ $generation",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (generationManuallyEdited) "Đã chỉnh tay" else "Tự tính theo người nối nhánh",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = {
                                        generation = (generation - 1).coerceAtLeast(1)
                                        generationManuallyEdited = true
                                    },
                                    enabled = generation > 1
                                ) {
                                    Icon(Icons.Filled.Remove, contentDescription = "Giảm đời thứ")
                                }
                                Text(
                                    text = "$generation",
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp)
                                )
                                IconButton(
                                    onClick = {
                                        generation = (generation + 1).coerceAtMost(12)
                                        generationManuallyEdited = true
                                    },
                                    enabled = generation < 12
                                ) {
                                    Icon(Icons.Filled.Add, contentDescription = "Tăng đời thứ")
                                }
                            }
                        }
                    }

                    // Nhánh gia đình (Bên Nội / Bên Ngoại)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        LineageSide.entries.forEach { side ->
                            FilterChip(
                                selected = lineageSide == side,
                                onClick = { lineageSide = side },
                                label = { Text(side.shortLabel) },
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 48.dp)
                            )
                        }
                    }

                    OutlinedTextField(
                        value = aliases,
                        onValueChange = { aliases = it },
                        label = { Text("Tên thường gọi / Biệt danh") },
                        placeholder = { Text("Ví dụ: Chú Ba, Cô Út (cách nhau dấu phẩy)") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = location,
                        onValueChange = { location = it },
                        label = { Text("Nơi sinh sống / Quê quán") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = occupation,
                        onValueChange = { occupation = it },
                        label = { Text("Nghề nghiệp") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = facebookUrl,
                        onValueChange = { facebookUrl = it },
                        label = { Text("Facebook (ví dụ: fb.com/ten)") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Người đã khuất (nhập ngày giỗ Âm lịch)",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        Switch(
                            checked = isDeceased,
                            onCheckedChange = { isDeceased = it },
                            modifier = Modifier.testTag("tree_add_deceased_switch")
                        )
                    }

                    AnimatedVisibility(visible = isDeceased) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = lunarDayText,
                                onValueChange = { lunarDayText = it.filter(Char::isDigit) },
                                label = { Text("Ngày ÂL") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = lunarMonthText,
                                onValueChange = { lunarMonthText = it.filter(Char::isDigit) },
                                label = { Text("Tháng ÂL") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            // Nút lưu chính + Lưu & thêm tiếp
            val canSave = fullName.trim().length >= 2
            Button(
                onClick = { submit(keepOpenForNext = false) },
                enabled = canSave,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 52.dp)
                    .testTag("tree_add_save_btn")
            ) {
                Text(
                    text = "Lưu vào gia phả",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
            }

            OutlinedButton(
                onClick = { submit(keepOpenForNext = true) },
                enabled = canSave,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .testTag("tree_add_save_and_next_btn")
            ) {
                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Lưu & thêm người tiếp theo")
            }

            Spacer(modifier = Modifier.height(6.dp))
        }
    }
}
