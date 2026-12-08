package com.example.platform

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract
import com.example.domain.model.LineageSide
import com.example.domain.model.Member
import com.example.domain.model.RelationType
import com.example.domain.util.KinshipResolver

/**
 * Thông tin một liên hệ đọc ra từ Danh bạ điện thoại để nối thẳng vào cây gia phả.
 */
data class PickedPhoneContact(
    val displayName: String,
    val phoneNumber: String
)

/**
 * Gợi ý tự động khi nối 1 liên hệ danh bạ máy vào cây gia phả.
 */
enum class TreeLinkRole(
    val label: String,
    val helperHint: String
) {
    CHILD_OF("Là CON của người được chọn", "Tự động tính đời = Đời người chọn + 1"),
    FATHER_OF("Là BỐ của người được chọn", "Tự động tính đời = Đời người chọn - 1"),
    MOTHER_OF("Là MẸ của người được chọn", "Tự động tính đời = Đời người chọn - 1"),
    SPOUSE_OF("Là VỢ / CHỒNG của người được chọn", "Cùng đời với người được chọn"),
    SIBLING_OF("Là ANH / CHỊ / EM ruột (cùng đời)", "Tự động nối cùng cha/mẹ nếu có")
}

/**
 * Bộ đọc danh bạ điện thoại tuân thủ Google Play Policy:
 * Sử dụng System Contact Picker (`ACTION_PICK` trên `ContactsContract.CommonDataKinds.Phone.CONTENT_URI`)
 * không yêu cầu quyền nhạy cảm `READ_CONTACTS`, được hệ điều hành cấp quyền đọc tạm đúng 1 liên hệ người dùng chọn.
 */
object PhoneContactsHelper {

    fun buildPickPhoneContactIntent(): Intent =
        Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)

    fun readPickedContact(context: Context, contactUri: Uri): PickedPhoneContact? {
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        return runCatching {
            context.contentResolver.query(contactUri, projection, null, null, null)?.use { cursor ->
                if (!cursor.moveToFirst()) return@use null
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val rawName = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else ""
                val rawPhone = if (numIdx >= 0) cursor.getString(numIdx).orEmpty() else ""
                val cleanName = rawName.trim()
                val cleanPhone = normalizeVietnamesePhone(rawPhone)
                if (cleanName.isBlank() && cleanPhone.isBlank()) null
                else PickedPhoneContact(
                    displayName = cleanName.ifBlank { cleanPhone },
                    phoneNumber = cleanPhone
                )
            }
        }.getOrNull()
    }

    /**
     * Đọc danh sách toàn bộ danh bạ điện thoại khi người dùng đã cấp quyền READ_CONTACTS.
     */
    fun readAllDeviceContacts(context: Context, maxCount: Int = 300): List<PickedPhoneContact> {
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        val seenKeys = LinkedHashSet<String>()
        val results = mutableListOf<PickedPhoneContact>()
        runCatching {
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
            )?.use { cursor ->
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext() && results.size < maxCount) {
                    val rawName = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty().trim() else ""
                    val rawPhone = if (numIdx >= 0) cursor.getString(numIdx).orEmpty() else ""
                    val cleanPhone = normalizeVietnamesePhone(rawPhone)
                    if (rawName.isBlank() && cleanPhone.isBlank()) continue
                    val key = "${rawName.lowercase()}|$cleanPhone"
                    if (seenKeys.add(key)) {
                        results.add(
                            PickedPhoneContact(
                                displayName = rawName.ifBlank { cleanPhone },
                                phoneNumber = cleanPhone
                            )
                        )
                    }
                }
            }
        }
        return results
    }

    fun normalizeVietnamesePhone(raw: String): String {
        val digitsOnly = raw.replace(Regex("[^0-9+]"), "")
        return when {
            digitsOnly.startsWith("+84") -> "0" + digitsOnly.removePrefix("+84")
            digitsOnly.startsWith("84") && digitsOnly.length in 10..11 -> "0" + digitsOnly.removePrefix("84")
            else -> digitsOnly
        }
    }

    /**
     * Tìm xem số điện thoại hoặc tên từ danh bạ máy đã có trong gia phả chưa (tránh trùng lặp).
     */
    fun findPotentialDuplicate(contact: PickedPhoneContact, existingMembers: List<Member>): Member? {
        val normPhone = normalizeVietnamesePhone(contact.phoneNumber)
        if (normPhone.length >= 9) {
            existingMembers.firstOrNull {
                normalizeVietnamesePhone(it.phone) == normPhone
            }?.let { return it }
        }
        val normName = KinshipResolver.normalizeVietnamese(contact.displayName)
        if (normName.isBlank()) return null
        return existingMembers.firstOrNull { member ->
            KinshipResolver.normalizeVietnamese(member.fullName) == normName ||
                member.aliases.any { KinshipResolver.normalizeVietnamese(it) == normName }
        }
    }

    /**
     * Tính đời dự kiến & loại quan hệ lưu vào bảng `relationships` khi nối `newMember` với `anchorMember`.
     */
    fun computeLinkSpec(
        anchorMember: Member?,
        role: TreeLinkRole
    ): Pair<Int, Pair<Boolean, RelationType>?> {
        if (anchorMember == null) return 4 to null
        return when (role) {
            // New member is CHILD of anchor => anchor is FATHER (or MOTHER) of newMember: from=new, to=anchor, CHILD? No: from=anchor, to=new, CHILD
            TreeLinkRole.CHILD_OF ->
                (anchorMember.generation + 1).coerceIn(1, 12) to (false to RelationType.CHILD)
            // New member is FATHER of anchor => from=anchor, to=new, FATHER
            TreeLinkRole.FATHER_OF ->
                (anchorMember.generation - 1).coerceIn(1, 12) to (false to RelationType.FATHER)
            // New member is MOTHER of anchor => from=anchor, to=new, MOTHER
            TreeLinkRole.MOTHER_OF ->
                (anchorMember.generation - 1).coerceIn(1, 12) to (false to RelationType.MOTHER)
            // New member is SPOUSE of anchor => from=anchor, to=new, SPOUSE
            TreeLinkRole.SPOUSE_OF ->
                anchorMember.generation.coerceIn(1, 12) to (false to RelationType.SPOUSE)
            // New member is SIBLING of anchor => handled by sharing parent(s) of anchor
            TreeLinkRole.SIBLING_OF ->
                anchorMember.generation.coerceIn(1, 12) to null
        }
    }

    /**
     * Suy luận nhanh nhánh Bên Nội / Bên Ngoại dựa trên người mốc (anchor) và vai trò.
     */
    fun suggestLineageSide(anchorMember: Member?, role: TreeLinkRole): LineageSide {
        if (anchorMember == null) return LineageSide.PATERNAL
        return when (role) {
            TreeLinkRole.SPOUSE_OF -> LineageSide.IN_LAW
            else -> anchorMember.lineageSide
        }
    }
}
