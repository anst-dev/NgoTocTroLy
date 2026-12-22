package com.example.data.ai

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

data class HttpRequestSpec(
    val url: String,
    val headers: Map<String, String>,
    val jsonBody: String
)

data class HttpResponseData(
    val statusCode: Int,
    val body: String
)

interface HttpTransport {
    suspend fun postJson(request: HttpRequestSpec): HttpResponseData
}

class OkHttpTransport(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        // Không tự chuyển hướng HTTP để tránh rò rỉ Authorization / API Key sang tên miền khác
        .followRedirects(false)
        .followSslRedirects(false)
        .build()
) : HttpTransport {

    override suspend fun postJson(request: HttpRequestSpec): HttpResponseData = withContext(Dispatchers.IO) {
        val body = request.jsonBody.toRequestBody(JSON_MEDIA_TYPE)
        val builder = Request.Builder()
            .url(request.url)
            .post(body)
        request.headers.forEach { (name, value) ->
            builder.header(name, value)
        }
        client.newCall(builder.build()).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            HttpResponseData(statusCode = response.code, body = raw)
        }
    }

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}

data class AiConnectionTestResult(
    val replyPreview: String,
    val latencyMs: Long
)

/**
 * Khách hàng gọi API AI linh hoạt hỗ trợ:
 * - Chuẩn OpenAI-Compatible (`/chat/completions`): OpenAI, Gemini API Key, OpenRouter, Groq, DeepSeek, Ollama, vLLM, LiteLLM, Proxy...
 * - Chuẩn Anthropic Messages (`/messages`): Anthropic Claude.
 */
class OpenAiCompatibleClient(
    private val transport: HttpTransport = OkHttpTransport()
) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    suspend fun completeChat(
        config: ExternalAiConfig,
        systemPrompt: String,
        userPrompt: String,
        expectJsonObject: Boolean = false,
        temperature: Double = 0.25,
        maxTokens: Int = 2048
    ): Result<String> {
        val validated = ExternalAiUrlValidator.validateConfig(config).getOrElse {
            return Result.failure(it)
        }
        if (!validated.isExternalActive) {
            return Result.failure(IllegalStateException("Chưa cấu hình nhà cung cấp AI bên ngoài."))
        }

        return try {
            when (validated.effectiveProtocol) {
                AiWireProtocol.OPENAI_COMPATIBLE -> executeOpenAiCompatible(
                    config = validated,
                    systemPrompt = systemPrompt,
                    userPrompt = userPrompt,
                    expectJsonObject = expectJsonObject,
                    temperature = temperature,
                    maxTokens = maxTokens
                )

                AiWireProtocol.ANTHROPIC_MESSAGES -> executeAnthropicMessages(
                    config = validated,
                    systemPrompt = systemPrompt,
                    userPrompt = userPrompt,
                    temperature = temperature,
                    maxTokens = maxTokens
                )
            }
        } catch (e: IOException) {
            Result.failure(
                IllegalStateException(
                    sanitizeError("Không thể kết nối tới máy chủ ${validated.preset.shortName}: ${e.localizedMessage ?: "Lỗi mạng"}", validated)
                )
            )
        } catch (e: Exception) {
            Result.failure(
                IllegalStateException(
                    sanitizeError(e.localizedMessage ?: "Lỗi khi gọi model AI bên ngoài.", validated)
                )
            )
        }
    }

    suspend fun testConnection(config: ExternalAiConfig): Result<AiConnectionTestResult> {
        val start = System.currentTimeMillis()
        val res = completeChat(
            config = config,
            systemPrompt = "Bạn là trợ lý kiểm tra kết nối. Chỉ trả lời ngắn gọn đúng 1 từ: OK",
            userPrompt = "Kiểm tra kết nối",
            expectJsonObject = false,
            temperature = 0.0,
            maxTokens = 32
        )
        val elapsed = (System.currentTimeMillis() - start).coerceAtLeast(1L)
        return res.map { reply ->
            AiConnectionTestResult(
                replyPreview = reply.trim().take(80).ifBlank { "OK" },
                latencyMs = elapsed
            )
        }
    }

    private suspend fun executeOpenAiCompatible(
        config: ExternalAiConfig,
        systemPrompt: String,
        userPrompt: String,
        expectJsonObject: Boolean,
        temperature: Double,
        maxTokens: Int
    ): Result<String> {
        val endpoint = resolveOpenAiEndpoint(config.effectiveBaseUrl)
        val headers = buildOpenAiHeaders(config)
        val useJsonFormat = expectJsonObject && config.preset.supportsJsonObjectMode

        var response = transport.postJson(
            HttpRequestSpec(
                url = endpoint,
                headers = headers,
                jsonBody = buildOpenAiRequestBody(
                    model = config.effectiveModelId,
                    systemPrompt = systemPrompt,
                    userPrompt = userPrompt,
                    temperature = temperature,
                    maxTokens = maxTokens,
                    useJsonObjectFormat = useJsonFormat
                )
            )
        )

        // Một số gateway OpenAI-compatible không hỗ trợ `response_format` → tự động thử lại không kèm trường này
        if (useJsonFormat && response.statusCode == 400) {
            response = transport.postJson(
                HttpRequestSpec(
                    url = endpoint,
                    headers = headers,
                    jsonBody = buildOpenAiRequestBody(
                        model = config.effectiveModelId,
                        systemPrompt = systemPrompt,
                        userPrompt = userPrompt,
                        temperature = temperature,
                        maxTokens = maxTokens,
                        useJsonObjectFormat = false
                    )
                )
            )
        }

        if (response.statusCode !in 200..299) {
            return Result.failure(IllegalStateException(formatHttpError(response, config)))
        }

        val text = parseOpenAiText(response.body)
            ?: return Result.failure(IllegalStateException("Máy chủ AI trả về phản hồi rỗng hoặc không đúng định dạng OpenAI."))
        return Result.success(text)
    }

    private suspend fun executeAnthropicMessages(
        config: ExternalAiConfig,
        systemPrompt: String,
        userPrompt: String,
        temperature: Double,
        maxTokens: Int
    ): Result<String> {
        val endpoint = resolveAnthropicEndpoint(config.effectiveBaseUrl)
        val headers = linkedMapOf(
            "Content-Type" to "application/json",
            "Accept" to "application/json",
            "x-api-key" to config.apiKey,
            "anthropic-version" to ANTHROPIC_API_VERSION
        )
        if (config.customHeaderName.isNotBlank() && config.customHeaderValue.isNotBlank()) {
            headers[config.customHeaderName] = config.customHeaderValue
        }

        val bodyObj = buildJsonObject {
            put("model", config.effectiveModelId)
            put("max_tokens", maxTokens)
            put("temperature", temperature)
            if (systemPrompt.isNotBlank()) {
                put("system", systemPrompt)
            }
            put("messages", buildJsonArray {
                add(buildJsonObject {
                    put("role", "user")
                    put("content", userPrompt)
                })
            })
        }

        val response = transport.postJson(
            HttpRequestSpec(
                url = endpoint,
                headers = headers,
                jsonBody = bodyObj.toString()
            )
        )
        if (response.statusCode !in 200..299) {
            return Result.failure(IllegalStateException(formatHttpError(response, config)))
        }

        val text = parseAnthropicText(response.body)
            ?: return Result.failure(IllegalStateException("Máy chủ Claude trả về phản hồi rỗng hoặc sai cấu trúc."))
        return Result.success(text)
    }

    private fun buildOpenAiHeaders(config: ExternalAiConfig): Map<String, String> {
        val headers = linkedMapOf(
            "Content-Type" to "application/json",
            "Accept" to "application/json"
        )
        if (config.apiKey.isNotBlank()) {
            headers["Authorization"] = "Bearer ${config.apiKey}"
        }
        if (config.preset == AiProviderPreset.OPENROUTER) {
            headers["HTTP-Referer"] = "https://ngotoc.vn"
            headers["X-Title"] = "Ngo Toc AI"
        }
        if (config.customHeaderName.isNotBlank() && config.customHeaderValue.isNotBlank()) {
            headers[config.customHeaderName] = config.customHeaderValue
        }
        return headers
    }

    private fun buildOpenAiRequestBody(
        model: String,
        systemPrompt: String,
        userPrompt: String,
        temperature: Double,
        maxTokens: Int,
        useJsonObjectFormat: Boolean
    ): String {
        val payload = buildJsonObject {
            put("model", model)
            put("temperature", temperature)
            put("max_tokens", maxTokens)
            if (useJsonObjectFormat) {
                put("response_format", buildJsonObject {
                    put("type", "json_object")
                })
            }
            put("messages", buildJsonArray {
                if (systemPrompt.isNotBlank()) {
                    add(buildJsonObject {
                        put("role", "system")
                        put("content", systemPrompt)
                    })
                }
                add(buildJsonObject {
                    put("role", "user")
                    put("content", userPrompt)
                })
            })
        }
        return payload.toString()
    }

    private fun parseOpenAiText(rawBody: String): String? {
        val root = runCatching { json.parseToJsonElement(rawBody).jsonObject }.getOrNull() ?: return null
        val choices = (root["choices"] as? JsonArray) ?: return null
        val first = choices.firstOrNull()?.jsonObject ?: return null
        val message = first["message"]?.jsonObject ?: return null
        val contentEl = message["content"] ?: return null
        val extracted = when (contentEl) {
            is JsonPrimitive -> contentEl.contentOrNull
            is JsonArray -> contentEl.mapNotNull { part ->
                val obj = part as? JsonObject ?: return@mapNotNull null
                obj["text"]?.jsonPrimitive?.contentOrNull
            }.joinToString("\n")
            else -> null
        }
        return extracted?.trim()?.takeIf { it.isNotBlank() }
    }

    private fun parseAnthropicText(rawBody: String): String? {
        val root = runCatching { json.parseToJsonElement(rawBody).jsonObject }.getOrNull() ?: return null
        val contentArr = (root["content"] as? JsonArray) ?: return null
        val combined = contentArr.mapNotNull { part ->
            val obj = part as? JsonObject ?: return@mapNotNull null
            if (obj["type"]?.jsonPrimitive?.contentOrNull == "text") {
                obj["text"]?.jsonPrimitive?.contentOrNull
            } else {
                null
            }
        }.joinToString("\n").trim()
        return combined.takeIf { it.isNotBlank() }
    }

    private fun formatHttpError(response: HttpResponseData, config: ExternalAiConfig): String {
        val providerMsg = runCatching {
            val root = json.parseToJsonElement(response.body).jsonObject
            val errObj = root["error"] as? JsonObject
            errObj?.get("message")?.jsonPrimitive?.contentOrNull
                ?: root["message"]?.jsonPrimitive?.contentOrNull
        }.getOrNull().orEmpty()

        val friendly = when (response.statusCode) {
            401 -> "API Key không hợp lệ hoặc đã hết hạn (HTTP 401)."
            403 -> "Tài khoản không có quyền truy cập model \"${config.effectiveModelId}\" (HTTP 403)."
            404 -> "Không tìm thấy endpoint hoặc model \"${config.effectiveModelId}\" (HTTP 404). Hãy kiểm tra Base URL và tên Model."
            429 -> "Vượt giới hạn tốc độ hoặc hết hạn mức (HTTP 429)."
            in 500..599 -> "Máy chủ AI đang quá tải (HTTP ${response.statusCode})."
            else -> "Máy chủ AI báo lỗi HTTP ${response.statusCode}."
        }
        val combined = if (providerMsg.isNotBlank()) "$friendly (${providerMsg.take(140)})" else friendly
        return sanitizeError(combined, config)
    }

    private fun sanitizeError(message: String, config: ExternalAiConfig): String {
        var safe = message
        val key = config.apiKey.trim()
        if (key.length >= 4) {
            safe = safe.replace(key, "[REDACTED_KEY]")
        }
        val headerVal = config.customHeaderValue.trim()
        if (headerVal.length >= 4) {
            safe = safe.replace(headerVal, "[REDACTED_SECRET]")
        }
        return safe
    }

    companion object {
        private const val ANTHROPIC_API_VERSION = "2023-06-01"

        fun resolveOpenAiEndpoint(baseUrl: String): String {
            val clean = baseUrl.trim().trimEnd('/')
            return if (clean.endsWith("/chat/completions", ignoreCase = true)) {
                clean
            } else {
                "$clean/chat/completions"
            }
        }

        fun resolveAnthropicEndpoint(baseUrl: String): String {
            val clean = baseUrl.trim().trimEnd('/')
            return if (clean.endsWith("/messages", ignoreCase = true)) {
                clean
            } else {
                "$clean/messages"
            }
        }
    }
}
