package com.example.data.ai

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.net.URI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

enum class AiWireProtocol {
    OPENAI_COMPATIBLE,
    ANTHROPIC_MESSAGES
}

enum class AiProviderPreset(
    val displayName: String,
    val shortName: String,
    val description: String,
    val defaultBaseUrl: String,
    val defaultModel: String,
    val suggestedModels: List<String>,
    val wireProtocol: AiWireProtocol = AiWireProtocol.OPENAI_COMPATIBLE,
    val requiresApiKey: Boolean = true,
    val supportsJsonObjectMode: Boolean = true
) {
    BUILTIN_DEFAULT(
        displayName = "Mặc định của ứng dụng",
        shortName = "Mặc định",
        description = "Dùng Firebase AI Logic (nếu bật) hoặc bộ xử lý gia phả cục bộ miễn phí.",
        defaultBaseUrl = "",
        defaultModel = "",
        suggestedModels = emptyList(),
        requiresApiKey = false,
        supportsJsonObjectMode = false
    ),
    OPENAI(
        displayName = "OpenAI",
        shortName = "OpenAI",
        description = "GPT-4o mini, GPT-4.1 mini, GPT-4.1 qua API chính thức OpenAI.",
        defaultBaseUrl = "https://api.openai.com/v1",
        defaultModel = "gpt-4o-mini",
        suggestedModels = listOf("gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1", "o4-mini")
    ),
    GEMINI_API(
        displayName = "Google Gemini (API Key)",
        shortName = "Gemini Key",
        description = "Kết nối trực tiếp Gemini 2.5 qua API Key riêng (chuẩn OpenAI-compatible của Google).",
        defaultBaseUrl = "https://generativelanguage.googleapis.com/v1beta/openai",
        defaultModel = "gemini-2.5-flash",
        suggestedModels = listOf("gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash")
    ),
    ANTHROPIC(
        displayName = "Anthropic Claude",
        shortName = "Claude",
        description = "Claude Haiku / Sonnet qua Messages API chính thức của Anthropic.",
        defaultBaseUrl = "https://api.anthropic.com/v1",
        defaultModel = "claude-3-5-haiku-latest",
        suggestedModels = listOf("claude-3-5-haiku-latest", "claude-3-5-sonnet-latest", "claude-3-7-sonnet-latest"),
        wireProtocol = AiWireProtocol.ANTHROPIC_MESSAGES,
        supportsJsonObjectMode = false
    ),
    OPENROUTER(
        displayName = "OpenRouter",
        shortName = "OpenRouter",
        description = "1 API Key dùng linh hoạt nhiều model (OpenAI, Gemini, Claude, DeepSeek, Llama...).",
        defaultBaseUrl = "https://openrouter.ai/api/v1",
        defaultModel = "openai/gpt-4o-mini",
        suggestedModels = listOf(
            "openai/gpt-4o-mini",
            "google/gemini-2.5-flash",
            "anthropic/claude-3.5-sonnet",
            "deepseek/deepseek-chat-v3-0324"
        )
    ),
    GROQ(
        displayName = "Groq",
        shortName = "Groq",
        description = "Tốc độ phản hồi cực nhanh với Llama 3.3 / Qwen.",
        defaultBaseUrl = "https://api.groq.com/openai/v1",
        defaultModel = "llama-3.3-70b-versatile",
        suggestedModels = listOf("llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen-qwq-32b")
    ),
    DEEPSEEK(
        displayName = "DeepSeek",
        shortName = "DeepSeek",
        description = "Chi phí thấp, tiếng Việt tốt qua DeepSeek Chat / Reasoner.",
        defaultBaseUrl = "https://api.deepseek.com/v1",
        defaultModel = "deepseek-chat",
        suggestedModels = listOf("deepseek-chat", "deepseek-reasoner")
    ),
    OPENAI_COMPATIBLE(
        displayName = "OpenAI-Compatible tùy chỉnh",
        shortName = "OpenAI-Compat",
        description = "Tự gắn bất kỳ máy chủ chuẩn OpenAI nào: Ollama, LM Studio, vLLM, LiteLLM, SiliconFlow, Together, Proxy nội bộ...",
        defaultBaseUrl = "https://api.openai.com/v1",
        defaultModel = "gpt-4o-mini",
        suggestedModels = listOf("gpt-4o-mini", "llama3.2", "qwen2.5:14b", "deepseek-chat"),
        requiresApiKey = false,
        supportsJsonObjectMode = false
    )
}

data class ExternalAiConfig(
    val preset: AiProviderPreset = AiProviderPreset.BUILTIN_DEFAULT,
    val baseUrl: String = "",
    val modelId: String = "",
    val apiKey: String = "",
    val customHeaderName: String = "",
    val customHeaderValue: String = ""
) {
    val effectiveBaseUrl: String
        get() = baseUrl.trim().ifBlank { preset.defaultBaseUrl }.trimEnd('/')

    val effectiveModelId: String
        get() = modelId.trim().ifBlank { preset.defaultModel }

    val effectiveProtocol: AiWireProtocol
        get() = preset.wireProtocol

    val isExternalActive: Boolean
        get() = preset != AiProviderPreset.BUILTIN_DEFAULT &&
            effectiveBaseUrl.isNotBlank() &&
            effectiveModelId.isNotBlank() &&
            (!preset.requiresApiKey || apiKey.trim().isNotBlank())

    val maskedApiKey: String
        get() {
            val clean = apiKey.trim()
            if (clean.isBlank()) return if (preset.requiresApiKey) "Chưa nhập API Key" else "Không dùng key"
            if (clean.length <= 8) return "••••" + clean.takeLast(2)
            return "${clean.take(4)}••••${clean.takeLast(4)}"
        }

    val statusLabel: String
        get() = if (isExternalActive) {
            "${preset.shortName} • $effectiveModelId"
        } else {
            preset.displayName
        }

    companion object {
        val DEFAULT = ExternalAiConfig()

        fun forPreset(preset: AiProviderPreset): ExternalAiConfig = ExternalAiConfig(
            preset = preset,
            baseUrl = preset.defaultBaseUrl,
            modelId = preset.defaultModel,
            apiKey = ""
        )
    }
}

sealed interface AiConnectionTestState {
    data object Idle : AiConnectionTestState
    data object Testing : AiConnectionTestState
    data class Success(val message: String, val latencyMs: Long) : AiConnectionTestState
    data class Error(val message: String) : AiConnectionTestState
}

/**
 * Kiểm tra an toàn URL máy chủ AI và tiêu đề HTTP tùy chỉnh trước khi lưu hoặc gọi mạng.
 */
object ExternalAiUrlValidator {

    private val HEADER_NAME_REGEX = Regex("^[A-Za-z0-9\\-]+$")
    private val BLOCKED_METADATA_HOSTS = setOf(
        "169.254.169.254",
        "metadata.google.internal",
        "metadata.goog",
        "100.100.100.200",
        "0.0.0.0"
    )

    fun validateBaseUrl(rawUrl: String, allowLocalHttp: Boolean): Result<String> {
        val trimmed = rawUrl.trim().trimEnd('/')
        if (trimmed.isBlank()) {
            return Result.failure(IllegalArgumentException("Vui lòng nhập đường dẫn máy chủ (Base URL)."))
        }
        val uri = runCatching { URI(trimmed) }.getOrElse {
            return Result.failure(IllegalArgumentException("Đường dẫn Base URL không đúng định dạng."))
        }
        val scheme = uri.scheme?.lowercase().orEmpty()
        val host = uri.host?.lowercase().orEmpty()
        if (host.isBlank()) {
            return Result.failure(IllegalArgumentException("Base URL thiếu tên miền hoặc địa chỉ máy chủ hợp lệ."))
        }
        if (host in BLOCKED_METADATA_HOSTS || host.startsWith("169.254.")) {
            return Result.failure(IllegalArgumentException("Địa chỉ máy chủ này không được phép kết nối vì lý do an toàn."))
        }
        if (scheme == "https") {
            return Result.success(trimmed)
        }
        if (scheme == "http" && allowLocalHttp && isLocalOrLanHost(host)) {
            return Result.success(trimmed)
        }
        val msg = if (scheme == "http") {
            "Chỉ cho phép kết nối bảo mật HTTPS (HTTP chỉ được phép cho máy chủ nội bộ/LAN khi dùng chuẩn OpenAI-Compatible)."
        } else {
            "Đường dẫn phải bắt đầu bằng https:// (không hỗ trợ giao thức \"$scheme\")."
        }
        return Result.failure(IllegalArgumentException(msg))
    }

    fun validateConfig(config: ExternalAiConfig): Result<ExternalAiConfig> {
        if (config.preset == AiProviderPreset.BUILTIN_DEFAULT) {
            return Result.success(ExternalAiConfig.DEFAULT)
        }
        val allowLocalHttp = config.preset == AiProviderPreset.OPENAI_COMPATIBLE
        val validatedUrl = validateBaseUrl(config.effectiveBaseUrl, allowLocalHttp).getOrElse {
            return Result.failure(it)
        }
        val cleanModel = config.effectiveModelId.trim()
        if (cleanModel.isBlank()) {
            return Result.failure(IllegalArgumentException("Vui lòng nhập tên Model (ví dụ: gpt-4o-mini hoặc gemini-2.5-flash)."))
        }
        val cleanKey = config.apiKey.trim()
        if (config.preset.requiresApiKey && cleanKey.isBlank()) {
            return Result.failure(IllegalArgumentException("Nhà cung cấp ${config.preset.displayName} yêu cầu nhập API Key."))
        }
        if (cleanKey.contains('\n') || cleanKey.contains('\r')) {
            return Result.failure(IllegalArgumentException("API Key chứa ký tự xuống dòng không hợp lệ."))
        }
        val headerName = config.customHeaderName.trim()
        val headerValue = config.customHeaderValue.trim()
        if (headerName.isNotBlank()) {
            if (!HEADER_NAME_REGEX.matches(headerName)) {
                return Result.failure(IllegalArgumentException("Tên Header tùy chỉnh chỉ được chứa chữ cái, số và dấu gạch ngang (-)."))
            }
            if (headerValue.contains('\n') || headerValue.contains('\r')) {
                return Result.failure(IllegalArgumentException("Giá trị Header tùy chỉnh không hợp lệ."))
            }
        }
        return Result.success(
            config.copy(
                baseUrl = validatedUrl,
                modelId = cleanModel,
                apiKey = cleanKey,
                customHeaderName = headerName,
                customHeaderValue = if (headerName.isNotBlank()) headerValue else ""
            )
        )
    }

    private fun isLocalOrLanHost(host: String): Boolean {
        if (host == "localhost" || host == "127.0.0.1" || host == "10.0.2.2" || host.endsWith(".local")) {
            return true
        }
        if (host.startsWith("192.168.") || host.startsWith("10.")) {
            return true
        }
        val parts = host.split(".")
        if (parts.size == 4 && parts[0] == "172") {
            val second = parts[1].toIntOrNull()
            if (second != null && second in 16..31) return true
        }
        return false
    }
}

interface AiProviderConfigStore {
    val configFlow: StateFlow<ExternalAiConfig>
    fun getConfig(): ExternalAiConfig
    fun saveConfig(config: ExternalAiConfig)
    fun clearConfig()
}

class InMemoryAiProviderConfigStore(
    initial: ExternalAiConfig = ExternalAiConfig.DEFAULT
) : AiProviderConfigStore {
    private val _configFlow = MutableStateFlow(initial)
    override val configFlow: StateFlow<ExternalAiConfig> = _configFlow.asStateFlow()

    override fun getConfig(): ExternalAiConfig = _configFlow.value

    override fun saveConfig(config: ExternalAiConfig) {
        _configFlow.value = config
    }

    override fun clearConfig() {
        _configFlow.value = ExternalAiConfig.DEFAULT
    }
}

/**
 * Lưu cấu hình AI trên thiết bị và mã hóa API Key bằng Android Keystore (AES-256-GCM).
 * Tuyệt đối không ghi API Key dạng rõ ra log hay tệp mã nguồn.
 */
class SecurePrefsAiProviderConfigStore(context: Context) : AiProviderConfigStore {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val _configFlow = MutableStateFlow(readFromDisk())
    override val configFlow: StateFlow<ExternalAiConfig> = _configFlow.asStateFlow()

    override fun getConfig(): ExternalAiConfig = _configFlow.value

    override fun saveConfig(config: ExternalAiConfig) {
        val encKey = if (config.apiKey.isNotBlank()) encryptSecret(config.apiKey) else ""
        val encHeaderVal = if (config.customHeaderValue.isNotBlank()) encryptSecret(config.customHeaderValue) else ""
        prefs.edit()
            .putString(KEY_PRESET, config.preset.name)
            .putString(KEY_BASE_URL, config.baseUrl)
            .putString(KEY_MODEL_ID, config.modelId)
            .putString(KEY_API_KEY_ENC, encKey)
            .putString(KEY_HEADER_NAME, config.customHeaderName)
            .putString(KEY_HEADER_VALUE_ENC, encHeaderVal)
            .apply()
        _configFlow.value = config
    }

    override fun clearConfig() {
        prefs.edit().clear().apply()
        _configFlow.value = ExternalAiConfig.DEFAULT
    }

    private fun readFromDisk(): ExternalAiConfig {
        val presetName = prefs.getString(KEY_PRESET, AiProviderPreset.BUILTIN_DEFAULT.name)
            ?: AiProviderPreset.BUILTIN_DEFAULT.name
        val preset = AiProviderPreset.entries.firstOrNull { it.name == presetName }
            ?: AiProviderPreset.BUILTIN_DEFAULT
        if (preset == AiProviderPreset.BUILTIN_DEFAULT) return ExternalAiConfig.DEFAULT

        val baseUrl = prefs.getString(KEY_BASE_URL, preset.defaultBaseUrl).orEmpty()
        val modelId = prefs.getString(KEY_MODEL_ID, preset.defaultModel).orEmpty()
        val apiKey = decryptSecret(prefs.getString(KEY_API_KEY_ENC, "").orEmpty())
        val headerName = prefs.getString(KEY_HEADER_NAME, "").orEmpty()
        val headerValue = decryptSecret(prefs.getString(KEY_HEADER_VALUE_ENC, "").orEmpty())
        return ExternalAiConfig(
            preset = preset,
            baseUrl = baseUrl,
            modelId = modelId,
            apiKey = apiKey,
            customHeaderName = headerName,
            customHeaderValue = headerValue
        )
    }

    private fun getOrCreateAesKey(): SecretKey? = runCatching {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(KEYSTORE_ALIAS, null) as? SecretKey
        if (existing != null) return@runCatching existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        generator.generateKey()
    }.getOrNull()

    private fun encryptSecret(plain: String): String {
        val key = getOrCreateAesKey() ?: return ""
        return runCatching {
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
            val combined = ByteArray(1 + iv.size + ciphertext.size)
            combined[0] = iv.size.toByte()
            System.arraycopy(iv, 0, combined, 1, iv.size)
            System.arraycopy(ciphertext, 0, combined, 1 + iv.size, ciphertext.size)
            ENC_PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP)
        }.getOrDefault("")
    }

    private fun decryptSecret(stored: String): String {
        if (!stored.startsWith(ENC_PREFIX)) return ""
        val key = getOrCreateAesKey() ?: return ""
        return runCatching {
            val combined = Base64.decode(stored.removePrefix(ENC_PREFIX), Base64.NO_WRAP)
            if (combined.size < 2) return@runCatching ""
            val ivLen = combined[0].toInt() and 0xFF
            if (combined.size <= 1 + ivLen) return@runCatching ""
            val iv = combined.copyOfRange(1, 1 + ivLen)
            val ciphertext = combined.copyOfRange(1 + ivLen, combined.size)
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        }.getOrDefault("")
    }

    companion object {
        private const val PREFS_NAME = "ngotoc_external_ai_secure_prefs"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEYSTORE_ALIAS = "ngotoc_byok_aes_gcm_key_v1"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val ENC_PREFIX = "enc_v1:"

        private const val KEY_PRESET = "preset"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_MODEL_ID = "model_id"
        private const val KEY_API_KEY_ENC = "api_key_enc"
        private const val KEY_HEADER_NAME = "custom_header_name"
        private const val KEY_HEADER_VALUE_ENC = "custom_header_value_enc"
    }
}
