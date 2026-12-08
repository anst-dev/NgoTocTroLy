package com.example.platform

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast

/**
 * Các Android Implicit Intents phục vụ 1 chạm trên Rich Cards:
 * - Chỉ đường Google Maps tới mộ phần / Từ đường
 * - Gọi điện (ACTION_DIAL — không cần quyền nguy hiểm CALL_PHONE)
 * - Mở Zalo trực tiếp hoặc chia sẻ lịch chúc Tết sang Zalo
 * - Mở bài gốc trên ngotoc.vn
 */
object ClanIntentHelper {

    fun openGoogleMaps(context: Context, lat: Double, lng: Double, label: String) {
        val encodedLabel = Uri.encode(label)
        val geoUri = Uri.parse("geo:$lat,$lng?q=$lat,$lng($encodedLabel)")
        val mapIntent = Intent(Intent.ACTION_VIEW, geoUri)
        if (mapIntent.resolveActivity(context.packageManager) != null) {
            context.startActivity(mapIntent)
        } else {
            val webUri = Uri.parse("https://www.google.com/maps/search/?api=1&query=$lat,$lng")
            openUrl(context, webUri.toString())
        }
    }

    fun dialPhone(context: Context, phone: String) {
        val cleanPhone = phone.replace(Regex("[^0-9+]"), "")
        if (cleanPhone.isBlank()) {
            Toast.makeText(context, "Chưa có số điện thoại trong hồ sơ", Toast.LENGTH_SHORT).show()
            return
        }
        val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$cleanPhone"))
        safeStartActivity(context, intent, "Không tìm thấy ứng dụng gọi điện")
    }

    fun openZalo(context: Context, zaloLink: String, fallbackPhone: String) {
        val targetUrl = when {
            zaloLink.startsWith("http://") || zaloLink.startsWith("https://") -> zaloLink
            fallbackPhone.isNotBlank() -> "https://zalo.me/${fallbackPhone.replace(Regex("[^0-9]"), "")}"
            else -> ""
        }
        if (targetUrl.isBlank()) {
            Toast.makeText(context, "Chưa có liên kết Zalo trong hồ sơ", Toast.LENGTH_SHORT).show()
            return
        }
        openUrl(context, targetUrl)
    }

    fun openMessenger(context: Context, messengerUrl: String, fallbackFacebookUrl: String = "") {
        val normalized = normalizeMessengerUrl(messengerUrl, fallbackFacebookUrl)
        if (normalized.isBlank()) {
            Toast.makeText(context, "Chưa có liên kết Messenger trong hồ sơ", Toast.LENGTH_SHORT).show()
            return
        }
        openUrl(context, normalized)
    }

    fun openFacebook(context: Context, facebookUrl: String) {
        val normalized = normalizeFacebookUrl(facebookUrl)
        if (normalized.isBlank()) {
            Toast.makeText(context, "Chưa có liên kết Facebook trong hồ sơ", Toast.LENGTH_SHORT).show()
            return
        }
        openUrl(context, normalized)
    }

    fun normalizeFacebookUrl(raw: String): String {
        val clean = raw.trim()
        if (clean.isBlank()) return ""
        return when {
            clean.startsWith("http://") || clean.startsWith("https://") -> clean
            clean.contains("facebook.com", ignoreCase = true) || clean.contains("fb.com", ignoreCase = true) ->
                "https://$clean"
            else -> "https://www.facebook.com/${clean.removePrefix("@").removePrefix("/")}"
        }
    }

    fun normalizeMessengerUrl(rawMessenger: String, fallbackFacebookUrl: String = ""): String {
        val clean = rawMessenger.trim()
        if (clean.isNotBlank()) {
            return when {
                clean.startsWith("http://") || clean.startsWith("https://") -> clean
                clean.contains("m.me/", ignoreCase = true) -> "https://$clean"
                else -> "https://m.me/${clean.removePrefix("@").removePrefix("/")}"
            }
        }
        val fb = fallbackFacebookUrl.trim()
        if (fb.isNotBlank()) {
            val handle = fb
                .removePrefix("https://")
                .removePrefix("http://")
                .removePrefix("www.")
                .removePrefix("m.")
                .removePrefix("facebook.com/")
                .removePrefix("fb.com/")
                .substringBefore("?")
                .trim('/')
            if (handle.isNotBlank() && !handle.startsWith("profile.php")) {
                return "https://m.me/$handle"
            }
        }
        return ""
    }

    fun shareToZaloOrChooser(context: Context, content: String, chooserTitle: String = "Chia sẻ sang Zalo") {
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, content)
        }
        // Thử ưu tiên gói Zalo nếu máy đã cài, nếu không thì mở trình chia sẻ hệ thống
        val zaloPackage = "com.zing.zalo"
        val zaloIntent = Intent(shareIntent).setPackage(zaloPackage)
        if (zaloIntent.resolveActivity(context.packageManager) != null) {
            context.startActivity(zaloIntent)
        } else {
            val chooser = Intent.createChooser(shareIntent, chooserTitle)
            safeStartActivity(context, chooser, "Không tìm thấy ứng dụng chia sẻ")
        }
    }

    fun openUrl(context: Context, url: String) {
        if (url.isBlank()) return
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        safeStartActivity(context, intent, "Không thể mở liên kết trình duyệt")
    }

    private fun safeStartActivity(context: Context, intent: Intent, fallbackToast: String) {
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(context, fallbackToast, Toast.LENGTH_SHORT).show()
        }
    }
}
