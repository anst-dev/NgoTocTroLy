package com.example.ui.senior

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material.icons.filled.TempleBuddhist
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.Relationship
import com.example.domain.model.UpcomingMemorial
import com.example.domain.util.KinshipResolver
import com.example.platform.ClanIntentHelper

/**
 * Phiên bản Người Cao Tuổi — Tab 1: Danh bạ liên lạc hằng ngày (1 cột chuẩn mực).
 * - Chữ to, tương phản cao, nút bấm cao >= 52dp xếp theo 1 cột không chen chúc.
 * - Hỗ trợ lọc Bên Nội / Bên Ngoại cá nhân hóa.
 * - Tự động ẩn người đã khuất theo tùy chọn Cài đặt (có thể bật hiện lại).
 * - Gọi điện, nhắn Zalo, Messenger, Facebook chỉ với 1 chạm.
 */
@Composable
fun SeniorContactsScreen(
    allMembers: List<Member>,
    relationships: List<Relationship>,
    activeMember: Member?,
    hideDeceased: Boolean,
    selectedLineageFilter: LineageSide?,
    onSelectLineageFilter: (LineageSide?) -> Unit,
    onOpenAiGenealogyImport: () -> Unit,
    onOpenPhoneContactLinker: () -> Unit,
    onOpenSettings: () -> Unit,
    onUpdateMemberContact: (
        memberId: String,
        phone: String,
        facebookUrl: String,
        messengerUrl: String,
        location: String,
        lineageSide: LineageSide,
        aliasesText: String
    ) -> Unit = { _, _, _, _, _, _, _ -> },
    modifier: Modifier = Modifier
) {
    var searchQuery by remember { mutableStateOf("") }
    var editingMember by remember { mutableStateOf<Member?>(null) }

    val filteredMembers = remember(allMembers, hideDeceased, selectedLineageFilter, searchQuery) {
        val visibleBase = allMembers.filter { member ->
            (!hideDeceased || !member.isDeceased) &&
                (selectedLineageFilter == null || member.lineageSide == selectedLineageFilter)
        }
        val query = searchQuery.trim()
        val matched = if (query.isBlank()) {
            visibleBase
        } else {
            val normQ = KinshipResolver.normalizeVietnamese(query)
            visibleBase.filter { m ->
                val corpus = KinshipResolver.normalizeVietnamese(
                    listOf(m.fullName, m.phone, m.location, m.occupation, m.lineageSide.displayLabel)
                        .plus(m.aliases)
                        .joinToString(" ")
                )
                corpus.contains(normQ)
            }
        }
        matched.sortedWith(compareBy<Member> { it.isDeceased }.thenBy { it.generation }.thenBy { it.fullName })
    }

    val deceasedCount = remember(allMembers) { allMembers.count { it.isDeceased } }

    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.TopCenter
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 640.dp)
                .testTag("senior_contacts_list"),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Ô tìm kiếm lớn 1 cột
            item(key = "senior_search") {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("Tìm tên, tên gọi ở nhà hoặc SĐT…") },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                    trailingIcon = {
                        if (searchQuery.isNotBlank()) {
                            IconButton(onClick = { searchQuery = "" }) {
                                Icon(Icons.Filled.Close, contentDescription = "Xóa tìm kiếm")
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("senior_contacts_search_input")
                )
            }

            // 2 thẻ thao tác nhanh nổi bật xếp dọc 1 cột (dễ đọc, dễ bấm cho người cao tuổi)
            item(key = "senior_quick_actions") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        onClick = onOpenAiGenealogyImport,
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 64.dp)
                            .testTag("senior_open_ai_genealogy_btn")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Filled.AutoAwesome,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onPrimary,
                                modifier = Modifier.size(28.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Cập nhật gia phả bằng AI",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onPrimary,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "Gõ hoặc dán thông tin, AI tự tách để lưu nhanh",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f)
                                )
                            }
                        }
                    }

                    Surface(
                        onClick = onOpenPhoneContactLinker,
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        border = BorderStroke(1.2.dp, MaterialTheme.colorScheme.secondary),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 64.dp)
                            .testTag("senior_open_phone_contacts_btn")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Contacts,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.size(28.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Lấy từ danh bạ máy nối vào cây",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "Chọn 1 người trong danh bạ điện thoại rồi gắn quan hệ",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.85f)
                                )
                            }
                        }
                    }
                }
            }

            // Bộ lọc cá nhân hóa Bên Nội / Bên Ngoại dạng 1 cột rõ ràng
            item(key = "senior_lineage_filter") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Xem danh bạ theo nhánh gia đình:",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    val filterOptions: List<Pair<LineageSide?, String>> = listOf(
                        null to "Tất cả người thân (${allMembers.count { !hideDeceased || !it.isDeceased }})",
                        LineageSide.PATERNAL to "Bên Nội (${allMembers.count { it.lineageSide == LineageSide.PATERNAL && (!hideDeceased || !it.isDeceased) }})",
                        LineageSide.MATERNAL to "Bên Ngoại (${allMembers.count { it.lineageSide == LineageSide.MATERNAL && (!hideDeceased || !it.isDeceased) }})"
                    )
                    filterOptions.forEach { (side, label) ->
                        val isSelected = selectedLineageFilter == side
                        FilterChip(
                            selected = isSelected,
                            onClick = { onSelectLineageFilter(side) },
                            label = {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.titleSmall,
                                    modifier = Modifier.padding(vertical = 4.dp)
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                                .testTag("senior_filter_${side?.name?.lowercase() ?: "all"}")
                        )
                    }
                }
            }

            // Thông báo trạng thái Ẩn/Hiện người đã khuất + 1 chạm vào Cài đặt
            if (deceasedCount > 0) {
                item(key = "deceased_visibility_note") {
                    Surface(
                        onClick = onOpenSettings,
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("senior_deceased_setting_hint")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Settings,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(22.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = if (hideDeceased) {
                                    "Đang ẩn $deceasedCount người đã khuất để danh bạ gọn nhẹ. Bấm vào đây để bật hiện trong Cài đặt."
                                } else {
                                    "Đang hiển thị cả $deceasedCount người đã khuất. Bấm vào đây để ẩn bớt trong Cài đặt."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            if (filteredMembers.isEmpty()) {
                item(key = "empty_contacts") {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "Không tìm thấy người thân phù hợp. Bác thử xóa từ khóa hoặc đổi bộ lọc Bên Nội / Bên Ngoại nhé.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(18.dp)
                        )
                    }
                }
            } else {
                items(filteredMembers, key = { it.id }) { member ->
                    val relation = remember(activeMember?.id, member.id, allMembers.size, relationships.size) {
                        KinshipResolver.resolveRelation(
                            requester = activeMember,
                            target = member,
                            allMembers = allMembers,
                            relationships = relationships
                        )
                    }
                    SeniorContactCard(
                        member = member,
                        addressingLabel = relation.suggestedAddressing,
                        onEditContact = { editingMember = member }
                    )
                }
            }

            item { Spacer(modifier = Modifier.height(16.dp)) }
        }
    }

    editingMember?.let { target ->
        EditContactSocialSheet(
            member = target,
            onSave = { phone, fb, msg, loc, side, aliases ->
                onUpdateMemberContact(target.id, phone, fb, msg, loc, side, aliases)
                editingMember = null
            },
            onDismiss = { editingMember = null }
        )
    }
}

@Composable
private fun SeniorContactCard(
    member: Member,
    addressingLabel: String,
    onEditContact: () -> Unit
) {
    val context = LocalContext.current
    val hasMessenger = member.messengerUrl.isNotBlank() || member.facebookUrl.isNotBlank()
    val hasFacebook = member.facebookUrl.isNotBlank()

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("senior_contact_card_${member.id}"),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(
            width = 1.4.dp,
            color = if (member.lineageSide == LineageSide.MATERNAL) {
                MaterialTheme.colorScheme.tertiary.copy(alpha = 0.65f)
            } else {
                MaterialTheme.colorScheme.outline
            }
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(
                            if (member.lineageSide == LineageSide.MATERNAL) {
                                MaterialTheme.colorScheme.tertiaryContainer
                            } else {
                                MaterialTheme.colorScheme.primaryContainer
                            }
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (member.isDeceased) Icons.Filled.TempleBuddhist else Icons.Filled.Person,
                        contentDescription = member.fullName,
                        tint = if (member.lineageSide == LineageSide.MATERNAL) {
                            MaterialTheme.colorScheme.tertiary
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                        modifier = Modifier.size(30.dp)
                    )
                }
                Spacer(modifier = Modifier.width(14.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = member.fullName,
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${member.lineageSide.displayLabel} • Đời thứ ${member.generation}" +
                            if (member.isDeceased) " • Đã khuất" else "",
                        style = MaterialTheme.typography.titleSmall,
                        color = if (member.lineageSide == LineageSide.MATERNAL) {
                            MaterialTheme.colorScheme.tertiary
                        } else {
                            MaterialTheme.colorScheme.primary
                        }
                    )
                }
            }

            // Gợi ý vai vế & tên gọi thân mật
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                    Text(
                        text = addressingLabel,
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontWeight = FontWeight.Bold
                    )
                    if (member.aliases.isNotEmpty()) {
                        Text(
                            text = "Thường gọi: ${member.aliases.joinToString(", ")}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.85f)
                        )
                    }
                }
            }

            if (member.phone.isNotBlank()) {
                Text(
                    text = "Điện thoại: ${member.phone}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            if (member.location.isNotBlank()) {
                Text(
                    text = "Nơi ở: ${member.location}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (member.occupation.isNotBlank()) {
                Text(
                    text = "Công việc: ${member.occupation}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Các nút liên lạc 1 cột cỡ lớn (Gọi điện, Zalo, Messenger, Facebook)
            if (!member.isDeceased) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (member.phone.isNotBlank()) {
                        Button(
                            onClick = { ClanIntentHelper.dialPhone(context, member.phone) },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 54.dp)
                                .testTag("senior_call_${member.id}")
                        ) {
                            Icon(Icons.Filled.Call, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Gọi điện ngay", style = MaterialTheme.typography.titleSmall)
                        }
                    }

                    if (member.zaloLink.isNotBlank() || member.phone.isNotBlank()) {
                        OutlinedButton(
                            onClick = { ClanIntentHelper.openZalo(context, member.zaloLink, member.phone) },
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 52.dp)
                                .testTag("senior_zalo_${member.id}")
                        ) {
                            Icon(Icons.Filled.Forum, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Nhắn / Gọi Zalo", style = MaterialTheme.typography.titleSmall)
                        }
                    }

                    if (hasMessenger) {
                        OutlinedButton(
                            onClick = {
                                ClanIntentHelper.openMessenger(
                                    context = context,
                                    messengerUrl = member.messengerUrl,
                                    fallbackFacebookUrl = member.facebookUrl
                                )
                            },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 52.dp)
                                .testTag("senior_messenger_${member.id}")
                        ) {
                            Icon(Icons.Filled.Chat, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Nhắn Messenger", style = MaterialTheme.typography.titleSmall)
                        }
                    }

                    if (hasFacebook) {
                        OutlinedButton(
                            onClick = { ClanIntentHelper.openFacebook(context, member.facebookUrl) },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 52.dp)
                                .testTag("senior_facebook_${member.id}")
                        ) {
                            Icon(Icons.Filled.Public, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Xem trang Facebook", style = MaterialTheme.typography.titleSmall)
                        }
                    }

                    OutlinedButton(
                        onClick = onEditContact,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("senior_edit_contact_${member.id}")
                    ) {
                        Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Sửa SĐT / Zalo / Facebook / Nhánh", style = MaterialTheme.typography.labelLarge)
                    }
                }
            } else {
                val info = member.memorialInfo
                if (info != null) {
                    val leap = if (info.isLeapMonth) " (nhuận)" else ""
                    Text(
                        text = "Ngày giỗ Âm lịch: ${info.lunarDay}/${info.lunarMonth}$leap",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    if (info.graveLat != null && info.graveLng != null) {
                        Button(
                            onClick = {
                                ClanIntentHelper.openGoogleMaps(
                                    context = context,
                                    lat = info.graveLat,
                                    lng = info.graveLng,
                                    label = "Phần mộ ${member.fullName}"
                                )
                            },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 54.dp)
                        ) {
                            Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.size(22.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("Chỉ đường tới phần mộ", style = MaterialTheme.typography.titleSmall)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EditContactSocialSheet(
    member: Member,
    onSave: (
        phone: String,
        facebookUrl: String,
        messengerUrl: String,
        location: String,
        lineageSide: LineageSide,
        aliasesText: String
    ) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var phone by remember(member.id) { mutableStateOf(member.phone) }
    var facebookUrl by remember(member.id) { mutableStateOf(member.facebookUrl) }
    var messengerUrl by remember(member.id) { mutableStateOf(member.messengerUrl) }
    var location by remember(member.id) { mutableStateOf(member.location) }
    var aliasesText by remember(member.id) { mutableStateOf(member.aliases.joinToString(", ")) }
    var lineageSide by remember(member.id) { mutableStateOf(member.lineageSide) }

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
                .padding(horizontal = 18.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Cập nhật liên hệ: ${member.fullName}",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.primary
            )
            Text(
                text = "Thêm hoặc sửa SĐT (tự liên kết Zalo), Facebook, Messenger và phân nhánh Bên Nội / Bên Ngoại.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Số điện thoại (dùng cho Gọi & Zalo)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("edit_contact_phone_input")
            )

            OutlinedTextField(
                value = facebookUrl,
                onValueChange = { facebookUrl = it },
                label = { Text("Link hoặc tên Facebook (ví dụ: fb.com/ten)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("edit_contact_facebook_input")
            )

            OutlinedTextField(
                value = messengerUrl,
                onValueChange = { messengerUrl = it },
                label = { Text("Link Messenger (để trống sẽ tự lấy theo Facebook)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("edit_contact_messenger_input")
            )

            OutlinedTextField(
                value = aliasesText,
                onValueChange = { aliasesText = it },
                label = { Text("Tên thường gọi (cách nhau dấu phẩy)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = location,
                onValueChange = { location = it },
                label = { Text("Nơi ở / Quê quán") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Text(
                text = "Nhánh gia đình:",
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                LineageSide.entries.forEach { side ->
                    FilterChip(
                        selected = lineageSide == side,
                        onClick = { lineageSide = side },
                        label = {
                            Text(
                                text = side.displayLabel,
                                style = MaterialTheme.typography.titleSmall
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp)
                    )
                }
            }

            Button(
                onClick = { onSave(phone, facebookUrl, messengerUrl, location, lineageSide, aliasesText) },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .testTag("edit_contact_save_button")
            ) {
                Icon(Icons.Filled.Save, contentDescription = null, modifier = Modifier.size(22.dp))
                Spacer(modifier = Modifier.width(10.dp))
                Text("Lưu thông tin liên hệ", style = MaterialTheme.typography.titleSmall)
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

/**
 * Phiên bản Người Cao Tuổi — Tab 2: Lịch Ngày Giỗ (1 cột, chữ to, hỗ trợ cả Bên Nội & Bên Ngoại + Đọc to).
 */
@Composable
fun SeniorMemorialsScreen(
    upcomingMemorials: List<UpcomingMemorial>,
    selectedLineageFilter: LineageSide?,
    speakingMessageId: String?,
    onSelectLineageFilter: (LineageSide?) -> Unit,
    onToggleSpeak: (id: String, textToRead: String) -> Unit,
    onOpenAiGenealogyImport: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val filtered = remember(upcomingMemorials, selectedLineageFilter) {
        if (selectedLineageFilter == null) upcomingMemorials
        else upcomingMemorials.filter { it.member.lineageSide == selectedLineageFilter }
    }

    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.TopCenter
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 640.dp)
                .testTag("senior_memorials_list"),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item(key = "senior_memorial_intro") {
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = "Lịch Ngày Giỗ Tổ Tiên (${filtered.size})",
                            style = MaterialTheme.typography.headlineSmall,
                            color = MaterialTheme.colorScheme.onSecondaryContainer
                        )
                        Text(
                            text = "Tự động quy đổi ngày giỗ Âm lịch sang Dương lịch năm nay cho cả hai bên Nội – Ngoại.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.85f)
                        )
                    }
                }
            }

            item(key = "senior_memorial_filters") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val options = listOf(
                        null to "Tất cả ngày giỗ (${upcomingMemorials.size})",
                        LineageSide.PATERNAL to "Ngày giỗ Bên Nội (${upcomingMemorials.count { it.member.lineageSide == LineageSide.PATERNAL }})",
                        LineageSide.MATERNAL to "Ngày giỗ Bên Ngoại (${upcomingMemorials.count { it.member.lineageSide == LineageSide.MATERNAL }})"
                    )
                    options.forEach { (side, label) ->
                        FilterChip(
                            selected = selectedLineageFilter == side,
                            onClick = { onSelectLineageFilter(side) },
                            label = {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.titleSmall,
                                    modifier = Modifier.padding(vertical = 4.dp)
                                )
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                        )
                    }
                }
            }

            if (filtered.isEmpty()) {
                item(key = "senior_memorial_empty") {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(18.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = "Chưa có ngày giỗ nào trong mục này.",
                                style = MaterialTheme.typography.bodyLarge
                            )
                            Button(
                                onClick = onOpenAiGenealogyImport,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 54.dp)
                            ) {
                                Icon(Icons.Filled.AutoAwesome, contentDescription = null)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Ghi thêm ngày giỗ bằng AI")
                            }
                        }
                    }
                }
            } else {
                items(filtered, key = { it.member.id }) { item ->
                    val info = item.member.memorialInfo
                    val speakId = "senior_memorial_${item.member.id}"
                    val isSpeaking = speakingMessageId == speakId
                    val speechText = buildString {
                        append("Ngày giỗ ${item.member.fullName}, ${item.relationLabel}, thuộc ${item.member.lineageSide.displayLabel}. ")
                        append("Nhằm ngày ${item.lunarDateText}, tức ${item.solarDateText} dương lịch, ")
                        append(if (item.daysRemaining == 0) "đúng vào hôm nay. " else "còn ${item.daysRemaining} ngày nữa. ")
                        if (!info?.biography.isNullOrBlank()) append(info!!.biography)
                    }

                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("senior_memorial_card_${item.member.id}"),
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.secondary.copy(alpha = 0.75f)),
                        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(18.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Surface(
                                color = MaterialTheme.colorScheme.primaryContainer,
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Text(
                                    text = if (item.daysRemaining == 0) {
                                        "HÔM NAY LÀ NGÀY GIỖ • ${item.member.lineageSide.displayLabel}"
                                    } else {
                                        "Còn ${item.daysRemaining} ngày nữa • ${item.member.lineageSide.displayLabel}"
                                    },
                                    style = MaterialTheme.typography.titleSmall,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                )
                            }

                            Text(
                                text = item.member.fullName,
                                style = MaterialTheme.typography.headlineSmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "${item.relationLabel} • Đời thứ ${item.member.generation}",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.primary
                            )

                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Filled.CalendarMonth,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = "Âm lịch: ${item.lunarDateText}",
                                            style = MaterialTheme.typography.titleMedium,
                                            color = MaterialTheme.colorScheme.onSurface
                                        )
                                    }
                                    Text(
                                        text = "Dương lịch gần nhất: ${item.solarDateText}",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    if (item.member.location.isNotBlank()) {
                                        Text(
                                            text = "An nghỉ tại: ${item.member.location}",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }

                            if (!info?.biography.isNullOrBlank()) {
                                Text(
                                    text = info!!.biography,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }

                            // Nút Đọc to + Chỉ đường Google Maps dạng 1 cột cỡ lớn
                            OutlinedButton(
                                onClick = { onToggleSpeak(speakId, speechText) },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 52.dp)
                            ) {
                                Icon(
                                    imageVector = if (isSpeaking) Icons.Filled.StopCircle else Icons.Filled.VolumeUp,
                                    contentDescription = null,
                                    modifier = Modifier.size(22.dp)
                                )
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(
                                    text = if (isSpeaking) "Dừng đọc" else "Đọc to thông tin ngày giỗ",
                                    style = MaterialTheme.typography.titleSmall
                                )
                            }

                            if (info?.graveLat != null && info.graveLng != null) {
                                Button(
                                    onClick = {
                                        ClanIntentHelper.openGoogleMaps(
                                            context = context,
                                            lat = info.graveLat,
                                            lng = info.graveLng,
                                            label = "Phần mộ ${item.member.fullName}"
                                        )
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = MaterialTheme.colorScheme.primary
                                    ),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 54.dp)
                                ) {
                                    Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.size(22.dp))
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Text("Chỉ đường Google Maps tới mộ phần", style = MaterialTheme.typography.titleSmall)
                                }
                            }
                        }
                    }
                }
            }

            item { Spacer(modifier = Modifier.height(16.dp)) }
        }
    }
}
