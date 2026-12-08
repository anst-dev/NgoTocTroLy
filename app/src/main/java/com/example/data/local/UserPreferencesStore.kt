package com.example.data.local

import android.content.Context
import com.example.domain.model.AppUiMode

/**
 * Lưu bền vững các tùy chọn cá nhân của người dùng (Phiên bản Người Cao Tuổi / Đầy đủ,
 * Ẩn/Hiện người đã khuất trong danh bạ hằng ngày, Cỡ chữ lớn).
 */
interface UserPreferencesStore {
    fun getUiMode(): AppUiMode
    fun setUiMode(mode: AppUiMode)
    fun getHideDeceasedInContacts(): Boolean
    fun setHideDeceasedInContacts(hide: Boolean)
    fun getLargeTextMode(): Boolean
    fun setLargeTextMode(enabled: Boolean)
}

class InMemoryUserPreferencesStore(
    private var uiMode: AppUiMode = AppUiMode.SENIOR,
    private var hideDeceased: Boolean = true,
    private var largeText: Boolean = false
) : UserPreferencesStore {
    override fun getUiMode(): AppUiMode = uiMode
    override fun setUiMode(mode: AppUiMode) { uiMode = mode }
    override fun getHideDeceasedInContacts(): Boolean = hideDeceased
    override fun setHideDeceasedInContacts(hide: Boolean) { hideDeceased = hide }
    override fun getLargeTextMode(): Boolean = largeText
    override fun setLargeTextMode(enabled: Boolean) { largeText = enabled }
}

class SharedPrefsUserPreferencesStore(context: Context) : UserPreferencesStore {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun getUiMode(): AppUiMode {
        val raw = prefs.getString(KEY_UI_MODE, AppUiMode.SENIOR.name)
        return AppUiMode.entries.firstOrNull { it.name == raw } ?: AppUiMode.SENIOR
    }

    override fun setUiMode(mode: AppUiMode) {
        prefs.edit().putString(KEY_UI_MODE, mode.name).apply()
    }

    override fun getHideDeceasedInContacts(): Boolean =
        prefs.getBoolean(KEY_HIDE_DECEASED, true)

    override fun setHideDeceasedInContacts(hide: Boolean) {
        prefs.edit().putBoolean(KEY_HIDE_DECEASED, hide).apply()
    }

    override fun getLargeTextMode(): Boolean =
        prefs.getBoolean(KEY_LARGE_TEXT, false)

    override fun setLargeTextMode(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_LARGE_TEXT, enabled).apply()
    }

    companion object {
        private const val PREFS_NAME = "ngotoc_user_prefs"
        private const val KEY_UI_MODE = "ui_mode"
        private const val KEY_HIDE_DECEASED = "hide_deceased_in_contacts"
        private const val KEY_LARGE_TEXT = "large_text_mode"
    }
}
