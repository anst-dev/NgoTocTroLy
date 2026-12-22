package com.example

import com.example.data.ai.AiConnectionTestState
import com.example.data.ai.AiProviderPreset
import com.example.data.ai.DynamicProviderAiRepository
import com.example.data.ai.ExternalAiConfig
import com.example.data.ai.ExternalAiUrlValidator
import com.example.data.ai.GenealogyActionType
import com.example.data.ai.GenealogyTextAnalyzer
import com.example.data.ai.HttpRequestSpec
import com.example.data.ai.HttpResponseData
import com.example.data.ai.HttpTransport
import com.example.data.ai.InMemoryAiProviderConfigStore
import com.example.data.ai.OpenAiCompatibleClient
import com.example.data.ai.PlaceholderClanAiRepository
import com.example.data.repository.LocalRoomClanRepository
import com.example.domain.model.LineageSide
import com.example.domain.model.RichCardPayload
import com.example.platform.RecordedAudioResult
import com.example.platform.SpeechSynthesizer
import com.example.platform.VoiceRecorder
import com.example.ui.chat.ChatViewModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ExternalAiProviderTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private class FakeTransport(
        private val responder: (HttpRequestSpec) -> HttpResponseData
    ) : HttpTransport {
        val capturedRequests = mutableListOf<HttpRequestSpec>()
        override suspend fun postJson(request: HttpRequestSpec): HttpResponseData {
            capturedRequests.add(request)
            return responder(request)
        }
    }

    private class NoOpVoiceRecorder : VoiceRecorder {
        override val isRecording: StateFlow<Boolean> = MutableStateFlow(false)
        override val amplitude: StateFlow<Float> = MutableStateFlow(0f)
        override val elapsedMillis: StateFlow<Long> = MutableStateFlow(0L)
        override fun startRecording(scope: CoroutineScope): Boolean = false
        override fun stopRecording(): RecordedAudioResult? = null
        override fun cancelRecording() = Unit
    }

    private class NoOpTts : SpeechSynthesizer {
        override val isSpeaking: StateFlow<Boolean> = MutableStateFlow(false)
        override val speakingMessageId: StateFlow<String?> = MutableStateFlow(null)
        override fun speak(text: String, messageId: String) = Unit
        override fun toggleSpeak(text: String, messageId: String) = Unit
        override fun stop() = Unit
        override fun shutdown() = Unit
    }

    @Test
    fun `01 url validator enforces https for remote hosts and blocks unsafe schemes or metadata hosts`() {
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("https://api.openai.com/v1/", allowLocalHttp = false).isSuccess)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("http://192.168.1.50:11434/v1", allowLocalHttp = true).isSuccess)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("http://localhost:1234/v1", allowLocalHttp = true).isSuccess)

        // Chặn HTTP public, giao thức nguy hiểm và địa chỉ metadata đám mây
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("http://api.openai.com/v1", allowLocalHttp = true).isFailure)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("file:///etc/passwd", allowLocalHttp = true).isFailure)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("javascript:alert(1)", allowLocalHttp = true).isFailure)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("https://169.254.169.254/latest/meta-data", allowLocalHttp = true).isFailure)
        assertTrue(ExternalAiUrlValidator.validateBaseUrl("http://metadata.google.internal/v1", allowLocalHttp = true).isFailure)

        // Chặn header injection
        val badHeaderConfig = ExternalAiConfig(
            preset = AiProviderPreset.OPENAI_COMPATIBLE,
            baseUrl = "https://proxy.example.com/v1",
            modelId = "qwen2.5",
            apiKey = "sk-test-123456",
            customHeaderName = "X-Bad\r\nInjected",
            customHeaderValue = "val"
        )
        assertTrue(ExternalAiUrlValidator.validateConfig(badHeaderConfig).isFailure)
    }

    @Test
    fun `02 openai compatible client formats headers body retries without json_object and redacts keys in errors`() = runTest {
        var callCount = 0
        val transport = FakeTransport { req ->
            callCount++
            if (callCount == 1 && req.jsonBody.contains("response_format")) {
                HttpResponseData(400, """{"error":{"message":"response_format not supported"}}""")
            } else {
                HttpResponseData(
                    200,
                    """{"choices":[{"message":{"role":"assistant","content":"{\"summary\":\"OK\",\"suggestions\":[]}"}}]}"""
                )
            }
        }
        val client = OpenAiCompatibleClient(transport)
        val config = ExternalAiConfig(
            preset = AiProviderPreset.OPENROUTER,
            baseUrl = "https://openrouter.ai/api/v1",
            modelId = "openai/gpt-4o-mini",
            apiKey = "sk-or-secret-999999",
            customHeaderName = "X-Org-Id",
            customHeaderValue = "org-secret-777"
        )

        val result = client.completeChat(
            config = config,
            systemPrompt = "System",
            userPrompt = "User",
            expectJsonObject = true
        )

        assertTrue(result.isSuccess)
        assertEquals(2, transport.capturedRequests.size)
        val firstReq = transport.capturedRequests.first()
        assertEquals("https://openrouter.ai/api/v1/chat/completions", firstReq.url)
        assertEquals("Bearer sk-or-secret-999999", firstReq.headers["Authorization"])
        assertEquals("org-secret-777", firstReq.headers["X-Org-Id"])
        assertEquals("https://ngotoc.vn", firstReq.headers["HTTP-Referer"])
        assertFalse(transport.capturedRequests[1].jsonBody.contains("response_format"))

        // Đảm bảo thông báo lỗi không bao giờ làm lộ API Key
        val errTransport = FakeTransport {
            HttpResponseData(401, """{"error":{"message":"Invalid key sk-or-secret-999999 rejected"}}""")
        }
        val errRes = OpenAiCompatibleClient(errTransport).completeChat(config, "Sys", "Hi")
        assertTrue(errRes.isFailure)
        val errMsg = errRes.exceptionOrNull()?.message.orEmpty()
        assertFalse("API key must never appear in error text", errMsg.contains("sk-or-secret-999999"))
        assertTrue(errMsg.contains("[REDACTED_KEY]"))
    }

    @Test
    fun `03 anthropic claude protocol sends x-api-key and parses content text blocks`() = runTest {
        val transport = FakeTransport {
            HttpResponseData(
                200,
                """{"content":[{"type":"text","text":"Kính chào bác, tôi là Claude."}]}"""
            )
        }
        val client = OpenAiCompatibleClient(transport)
        val config = ExternalAiConfig(
            preset = AiProviderPreset.ANTHROPIC,
            baseUrl = "https://api.anthropic.com/v1",
            modelId = "claude-3-5-haiku-latest",
            apiKey = "sk-ant-test-123456"
        )

        val res = client.completeChat(config, "System prompt", "Xin chào")
        assertTrue(res.isSuccess)
        assertEquals("Kính chào bác, tôi là Claude.", res.getOrNull())
        val req = transport.capturedRequests.single()
        assertEquals("https://api.anthropic.com/v1/messages", req.url)
        assertEquals("sk-ant-test-123456", req.headers["x-api-key"])
        assertEquals("2023-06-01", req.headers["anthropic-version"])
    }

    @Test
    fun `04 dynamic provider repository routes to external llm with clan grounding and preserves rich cards`() = runTest {
        val clanRepo = LocalRoomClanRepository(InMemoryNgoTocDao())
        clanRepo.ensureSeeded()
        val store = InMemoryAiProviderConfigStore()
        val transport = FakeTransport {
            HttpResponseData(
                200,
                """{"choices":[{"message":{"content":"Dạ kính thưa bác, sắp tới có ngày giỗ của cụ tổ theo danh sách đính kèm bên dưới ạ."}}]}"""
            )
        }
        val client = OpenAiCompatibleClient(transport)
        val delegate = PlaceholderClanAiRepository(clanRepo)
        val dynamicRepo = DynamicProviderAiRepository(delegate, clanRepo, store, client)

        // Mặc định: dùng delegate nội bộ
        assertFalse(dynamicRepo.isCloudGeminiConnected)
        val defaultReply = dynamicRepo.processTextQuery("Giỗ sắp tới", activeMember = null, isAdminOrElder = true)
        assertTrue(defaultReply.isSampleAiOutput)
        assertEquals(0, transport.capturedRequests.size)

        // Khi bật OpenAI / Gemini API Key: gọi model ngoài kèm ngữ cảnh sổ gia phả + giữ RichCard
        store.saveConfig(
            ExternalAiConfig(
                preset = AiProviderPreset.GEMINI_API,
                baseUrl = AiProviderPreset.GEMINI_API.defaultBaseUrl,
                modelId = "gemini-2.5-flash",
                apiKey = "AIza-user-key-987654"
            )
        )
        assertTrue(dynamicRepo.isCloudGeminiConnected)
        val extReply = dynamicRepo.processTextQuery("Giỗ sắp tới", activeMember = null, isAdminOrElder = true)
        assertEquals(1, transport.capturedRequests.size)
        assertFalse(extReply.isSampleAiOutput)
        assertTrue(extReply.text.contains("kính thưa bác"))
        assertTrue(extReply.payload is RichCardPayload.MemorialList)
        assertTrue(extReply.toolUsed.orEmpty().contains("gemini-2.5-flash"))
    }

    @Test
    fun `05 genealogy text analyzer routes extraction to external provider and parses json suggestions`() = runTest {
        val clanRepo = LocalRoomClanRepository(InMemoryNgoTocDao())
        clanRepo.ensureSeeded()
        val members = clanRepo.membersFlow.first()

        val store = InMemoryAiProviderConfigStore(
            ExternalAiConfig(
                preset = AiProviderPreset.OPENAI_COMPATIBLE,
                baseUrl = "https://llm.myclan.vn/v1",
                modelId = "qwen2.5-14b-instruct",
                apiKey = "tok-custom-123456"
            )
        )
        val transport = FakeTransport {
            HttpResponseData(
                200,
                """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "```json\n{\"summary\":\"Tìm thấy 1 thành viên mới bên ngoại.\",\"suggestions\":[{\"action_type\":\"ADD_MEMBER\",\"full_name\":\"Trần Thị Hà\",\"aliases\":[\"Dì Út\"],\"generation\":4,\"lineage_side\":\"MATERNAL\",\"phone\":\"0914556688\",\"location\":\"Huế\",\"occupation\":\"Giáo viên\",\"related_member_name\":\"Trần Thị Thanh\",\"relation_to_anchor\":\"NONE\",\"note\":\"Thêm Dì Út bên ngoại\"}]}\n```"
                      }
                    }
                  ]
                }
                """.trimIndent()
            )
        }

        val analyzer = GenealogyTextAnalyzer(
            isFirebaseReady = false,
            configStore = store,
            externalClient = OpenAiCompatibleClient(transport)
        )

        val result = analyzer.analyzeText(
            rawInput = "Bên ngoại có thêm Dì Út Trần Thị Hà, sống ở Huế, SĐT 0914556688.",
            existingMembers = members,
            activeMember = members.firstOrNull()
        )

        assertTrue(result.isSuccess)
        val extracted = result.getOrThrow()
        assertFalse(extracted.isLocalFallback)
        assertTrue(extracted.modelUsed.contains("qwen2.5-14b-instruct"))
        assertEquals(1, extracted.suggestions.size)
        assertEquals("Trần Thị Hà", extracted.suggestions.first().fullName)
        assertEquals(LineageSide.MATERNAL, extracted.suggestions.first().lineageSide)
        assertEquals(GenealogyActionType.ADD_MEMBER, extracted.suggestions.first().actionType)
    }

    @Test
    fun `06 chat viewmodel saves tests and resets external ai config`() = runTest {
        val clanRepo = LocalRoomClanRepository(InMemoryNgoTocDao())
        val store = InMemoryAiProviderConfigStore()
        val transport = FakeTransport {
            HttpResponseData(200, """{"choices":[{"message":{"content":"OK"}}]}""")
        }
        val client = OpenAiCompatibleClient(transport)
        val dynamicAi = DynamicProviderAiRepository(
            delegate = PlaceholderClanAiRepository(clanRepo),
            clanRepository = clanRepo,
            configStore = store,
            client = client
        )
        val vm = ChatViewModel(
            clanRepository = clanRepo,
            aiRepository = dynamicAi,
            voiceRecorderManager = NoOpVoiceRecorder(),
            ttsManager = NoOpTts(),
            aiConfigStore = store,
            externalAiClient = client
        )
        advanceUntilIdle()

        val cfg = ExternalAiConfig(
            preset = AiProviderPreset.GROQ,
            baseUrl = AiProviderPreset.GROQ.defaultBaseUrl,
            modelId = "llama-3.3-70b-versatile",
            apiKey = "gsk_test_1234567890"
        )

        vm.testExternalAiConnection(cfg)
        advanceUntilIdle()
        assertTrue(vm.uiState.value.aiConnectionTestState is AiConnectionTestState.Success)

        val saveRes = vm.saveExternalAiConfig(cfg)
        assertTrue(saveRes.isSuccess)
        assertTrue(vm.uiState.value.externalAiConfig.isExternalActive)
        assertTrue(vm.uiState.value.isCloudGeminiConnected)
        assertEquals("Groq • llama-3.3-70b-versatile", vm.uiState.value.externalAiConfig.statusLabel)

        vm.resetExternalAiConfig()
        assertFalse(vm.uiState.value.externalAiConfig.isExternalActive)
        assertFalse(vm.uiState.value.isCloudGeminiConnected)
    }
}
