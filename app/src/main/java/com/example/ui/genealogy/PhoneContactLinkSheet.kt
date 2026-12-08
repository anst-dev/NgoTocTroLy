package com.example.ui.genealogy

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.ImportContacts
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Button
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
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.util.KinshipResolver
import com.example.platform.PhoneContactsHelper
import com.example.platform.PickedPhoneContact
import com.example.platform.TreeLinkRole

/**
 * Luồng 1 cột: Đọc danh bạ điện thoại (chọn nhanh 1 người KHÔNG cần quyền, hoặc đọc toàn bộ danh bạ máy)
 * và nối thẳng vào bất kỳ thành viên nào trên cây gia phả (tự tính đời & Bên Nội / Bên Ngoại).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PhoneContactLinkSheet(
    allMembers: List<Member>,
    activeMember: Member?,
    initialPickedContact: PickedPhoneContact? = null,
    onConfirmLinkContact: (
        fullName: String,
        phone: String,
        alias: String,
        facebookUrl: String,
        location: String,
        lineageSide: LineageSide,
        anchorMemberId: String?,
        role: TreeLinkRole,
        mergeIntoExistingId: String?
    ) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var fullName by remember(initialPickedContact) { mutableStateOf(initialPickedContact?.displayName.orEmpty()) }
    var phone by remember(initialPickedContact) { mutableStateOf(initialPickedContact?.phoneNumber.orEmpty()) }
    var alias by remember { mutableStateOf("") }
    var facebookUrl by remember { mutableStateOf("") }
    var location by remember { mutableStateOf("") }
    var anchorSearch by remember { mutableStateOf("") }
    var deviceContacts by remember { mutableStateOf<List<PickedPhoneContact>>(emptyList()) }
    var deviceContactQuery by remember { mutableStateOf("") }
    var showDeviceContactsList by remember { mutableStateOf(false) }

    var selectedAnchor by remember(activeMember, allMembers) {
        mutableStateOf(activeMember ?: allMembers.firstOrNull { !it.isDeceased })
    }
    var selectedRole by remember { mutableStateOf(TreeLinkRole.CHILD_OF) }
    var selectedSide by remember(selectedAnchor, selectedRole) {
        mutableStateOf(PhoneContactsHelper.suggestLineageSide(selectedAnchor, selectedRole))
    }
    var pickerHint by remember { mutableStateOf<String?>(null) }

    val contactPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uri = result.data?.data
        if (uri != null) {
            val picked = PhoneContactsHelper.readPickedContact(context, uri)
            if (picked != null) {
                fullName = picked.displayName
                phone = picked.phoneNumber
                pickerHint = "Đã lấy từ danh bạ máy: ${picked.displayName} (${picked.phoneNumber})"
            } else {
                pickerHint = "Không đọc được số điện thoại từ liên hệ vừa chọn. Bác có thể nhập trực tiếp bên dưới."
            }
        }
    }

    val readContactsPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            val loaded = PhoneContactsHelper.readAllDeviceContacts(context)
            deviceContacts = loaded
            showDeviceContactsList = true
            pickerHint = if (loaded.isEmpty()) {
                "Danh bạ máy hiện chưa có số điện thoại nào. Bác có thể nhập trực tiếp bên dưới."
            } else {
                "Đã đọc ${loaded.size} liên hệ từ danh bạ điện thoại. Bấm chọn 1 người để nối vào cây."
            }
        } else {
            pickerHint = "Chưa cấp quyền đọc toàn bộ danh bạ. Bác vẫn có thể dùng nút Chọn nhanh 1 người ở trên."
        }
    }

    val duplicateMatch = remember(fullName, phone, allMembers) {
        if (fullName.isBlank() && phone.isBlank()) null
        else PhoneContactsHelper.findPotentialDuplicate(
            PickedPhoneContact(fullName, phone),
            allMembers
        )
    }

    val filteredAnchors = remember(allMembers, anchorSearch) {
        val q = anchorSearch.trim()
        if (q.isBlank()) allMembers
        else {
            val normQ = KinshipResolver.normalizeVietnamese(q)
            allMembers.filter { m ->
                KinshipResolver.normalizeVietnamese(
                    "${m.fullName} ${m.aliases.joinToString(" ")} ${m.lineageSide.displayLabel}"
                ).contains(normQ)
            }
        }
    }

    val filteredDeviceContacts = remember(deviceContacts, deviceContactQuery) {
        val q = deviceContactQuery.trim()
        val list = if (q.isBlank()) deviceContacts else {
            val normQ = KinshipResolver.normalizeVietnamese(q)
            deviceContacts.filter { c ->
                KinshipResolver.normalizeVietnamese("${c.displayName} ${c.phoneNumber}").contains(normQ)
            }
        }
        list.take(15)
    }

    val (inferredGen, _) = remember(selectedAnchor, selectedRole) {
        PhoneContactsHelper.computeLinkSpec(selectedAnchor, selectedRole)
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
                .navigationBarsPadding()
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Filled.Contacts,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(28.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Đọc danh bạ & Nối cây gia phả",
                        style = MaterialTheme.typography.headlineSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "Lấy người thân từ danh bạ điện thoại rồi nối trực tiếp vào cây gia phả Bên Nội hoặc Bên Ngoại.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Button(
                onClick = {
                    runCatching {
                        contactPickerLauncher.launch(PhoneContactsHelper.buildPickPhoneContactIntent())
                    }.onFailure {
                        pickerHint = "Máy chưa có ứng dụng Danh bạ hỗ trợ. Bác nhập trực tiếp tên và SĐT ở dưới nhé."
                    }
                },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 54.dp)
                    .testTag("pick_phone_contact_button")
            ) {
                Icon(Icons.Filled.Contacts, contentDescription = null, modifier = Modifier.size(22.dp))
                Spacer(modifier = Modifier.width(10.dp))
                Text("Chọn nhanh 1 người từ Danh bạ máy", style = MaterialTheme.typography.titleSmall)
            }

            OutlinedButton(
                onClick = {
                    val granted = ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.READ_CONTACTS
                    ) == PackageManager.PERMISSION_GRANTED
                    if (granted) {
                        val loaded = PhoneContactsHelper.readAllDeviceContacts(context)
                        deviceContacts = loaded
                        showDeviceContactsList = true
                        pickerHint = if (loaded.isEmpty()) {
                            "Danh bạ máy hiện chưa có số điện thoại nào."
                        } else {
                            "Đã đọc ${loaded.size} liên hệ từ danh bạ điện thoại."
                        }
                    } else {
                        readContactsPermissionLauncher.launch(Manifest.permission.READ_CONTACTS)
                    }
                },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 52.dp)
                    .testTag("read_all_phone_contacts_button")
            ) {
                Icon(Icons.Filled.ImportContacts, contentDescription = null, modifier = Modifier.size(22.dp))
                Spacer(modifier = Modifier.width(10.dp))
                Text("Đọc toàn bộ danh bạ điện thoại", style = MaterialTheme.typography.titleSmall)
            }

            if (showDeviceContactsList && deviceContacts.isNotEmpty()) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = deviceContactQuery,
                            onValueChange = { deviceContactQuery = it },
                            placeholder = { Text("Tìm tên hoặc SĐT trong danh bạ máy…") },
                            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        filteredDeviceContacts.forEach { contact ->
                            Surface(
                                onClick = {
                                    fullName = contact.displayName
                                    phone = contact.phoneNumber
                                    showDeviceContactsList = false
                                    pickerHint = "Đã chọn ${contact.displayName} (${contact.phoneNumber}) để nối vào cây gia phả."
                                },
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 50.dp)
                            ) {
                                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                                    Text(contact.displayName, style = MaterialTheme.typography.titleSmall)
                                    if (contact.phoneNumber.isNotBlank()) {
                                        Text(
                                            contact.phoneNumber,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            pickerHint?.let { hint ->
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = hint,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            OutlinedTextField(
                value = fullName,
                onValueChange = { fullName = it },
                label = { Text("Họ và tên người thân *") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("contact_link_name_input")
            )

            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Số điện thoại (tự nối Zalo)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("contact_link_phone_input")
            )

            OutlinedTextField(
                value = alias,
                onValueChange = { alias = it },
                label = { Text("Tên thường gọi ở nhà (ví dụ: Dì Út, Bé Bông)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = facebookUrl,
                onValueChange = { facebookUrl = it },
                label = { Text("Facebook / Messenger (không bắt buộc)") },
                placeholder = { Text("Ví dụ: fb.com/tennguoinha") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = location,
                onValueChange = { location = it },
                label = { Text("Đang sống ở đâu (không bắt buộc)") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            if (duplicateMatch != null) {
                Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.secondary),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.WarningAmber, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Đã có người tương tự: ${duplicateMatch.fullName}",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        OutlinedButton(
                            onClick = {
                                onConfirmLinkContact(
                                    fullName.trim(),
                                    phone.trim(),
                                    alias.trim(),
                                    facebookUrl.trim(),
                                    location.trim(),
                                    selectedSide,
                                    selectedAnchor?.id,
                                    selectedRole,
                                    duplicateMatch.id
                                )
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                        ) {
                            Text("Cập nhật SĐT / Facebook vào hồ sơ ${duplicateMatch.fullName}")
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            // Bước nối vào cây gia phả (tìm và chọn BẤT KỲ thành viên nào cả Nội lẫn Ngoại)
            Text(
                text = "Nối với ai trên cây gia phả? (${filteredAnchors.size} người)",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )
            OutlinedTextField(
                value = anchorSearch,
                onValueChange = { anchorSearch = it },
                placeholder = { Text("Lọc nhanh tên người thân (Nội / Ngoại)…") },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                filteredAnchors.forEach { candidate ->
                    FilterChip(
                        selected = selectedAnchor?.id == candidate.id,
                        onClick = {
                            selectedAnchor = candidate
                            selectedSide = PhoneContactsHelper.suggestLineageSide(candidate, selectedRole)
                        },
                        label = {
                            Text(
                                text = "${candidate.fullName} (Đời ${candidate.generation} • ${candidate.lineageSide.shortLabel})",
                                style = MaterialTheme.typography.bodyMedium
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                    )
                }
            }

            Text(
                text = "Quan hệ với ${selectedAnchor?.fullName ?: "người được chọn"}:",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                TreeLinkRole.entries.forEach { role ->
                    FilterChip(
                        selected = selectedRole == role,
                        onClick = {
                            selectedRole = role
                            selectedSide = PhoneContactsHelper.suggestLineageSide(selectedAnchor, role)
                        },
                        label = {
                            Column(modifier = Modifier.padding(vertical = 4.dp)) {
                                Text(role.label, style = MaterialTheme.typography.titleSmall)
                                Text(
                                    role.helperHint,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 54.dp)
                    )
                }
            }

            Text(
                text = "Thuộc nhánh (Bên Nội / Bên Ngoại):",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LineageSide.entries.forEach { side ->
                    FilterChip(
                        selected = selectedSide == side,
                        onClick = { selectedSide = side },
                        label = { Text(side.displayLabel, style = MaterialTheme.typography.bodyMedium) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                    )
                }
            }

            Button(
                onClick = {
                    onConfirmLinkContact(
                        fullName.trim(),
                        phone.trim(),
                        alias.trim(),
                        facebookUrl.trim(),
                        location.trim(),
                        selectedSide,
                        selectedAnchor?.id,
                        selectedRole,
                        null
                    )
                },
                enabled = fullName.isNotBlank(),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .testTag("contact_link_save_button")
            ) {
                Icon(Icons.Filled.AccountTree, contentDescription = null, modifier = Modifier.size(22.dp))
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    text = "Lưu & Nối vào Cây (Đời $inferredGen • ${selectedSide.shortLabel})",
                    style = MaterialTheme.typography.titleSmall
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}
