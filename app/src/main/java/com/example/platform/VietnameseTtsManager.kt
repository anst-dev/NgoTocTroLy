package com.example.platform

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

private const val TAG = "VietnameseTtsManager"

interface SpeechSynthesizer {
    val isSpeaking: StateFlow<Boolean>
    val speakingMessageId: StateFlow<String?>

    fun speak(text: String, messageId: String)
    fun toggleSpeak(text: String, messageId: String)
    fun stop()
    fun shutdown()
}

/**
 * Bộ đọc giọng nói tiếng Việt (Android TextToSpeech) đồng bộ với nút bật/tắt TTS trên Top Bar
 * và nút "Nghe kể chuyện" trên HISTORY_STORY_CARD.
 */
class VietnameseTtsManager(context: Context) : SpeechSynthesizer {

    private var tts: TextToSpeech? = null
    private var isInitialized = false

    private val _isSpeaking = MutableStateFlow(false)
    override val isSpeaking: StateFlow<Boolean> = _isSpeaking.asStateFlow()

    private val _speakingMessageId = MutableStateFlow<String?>(null)
    override val speakingMessageId: StateFlow<String?> = _speakingMessageId.asStateFlow()

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val viLocale = Locale("vi", "VN")
                val result = tts?.setLanguage(viLocale)
                if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                    Log.w(TAG, "Vietnamese TTS locale not installed; falling back to default locale")
                    tts?.setLanguage(Locale.getDefault())
                }
                // Tốc độ hơi chậm nhẹ (0.94f) để người lớn tuổi nghe rõ ràng từng câu
                tts?.setSpeechRate(0.94f)
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        _isSpeaking.value = true
                        _speakingMessageId.value = utteranceId
                    }

                    override fun onDone(utteranceId: String?) {
                        _isSpeaking.value = false
                        if (_speakingMessageId.value == utteranceId) {
                            _speakingMessageId.value = null
                        }
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        _isSpeaking.value = false
                        if (_speakingMessageId.value == utteranceId) {
                            _speakingMessageId.value = null
                        }
                    }

                    override fun onError(utteranceId: String?, errorCode: Int) {
                        _isSpeaking.value = false
                        if (_speakingMessageId.value == utteranceId) {
                            _speakingMessageId.value = null
                        }
                    }
                })
                isInitialized = true
            } else {
                Log.e(TAG, "TextToSpeech initialization failed with status=$status")
            }
        }
    }

    override fun speak(text: String, messageId: String) {
        if (!isInitialized || text.isBlank()) return
        _speakingMessageId.value = messageId
        _isSpeaking.value = true
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, messageId)
    }

    override fun toggleSpeak(text: String, messageId: String) {
        if (_isSpeaking.value && _speakingMessageId.value == messageId) {
            stop()
        } else {
            speak(text, messageId)
        }
    }

    override fun stop() {
        try {
            tts?.stop()
        } catch (_: Exception) {
            // Ignored
        }
        _isSpeaking.value = false
        _speakingMessageId.value = null
    }

    override fun shutdown() {
        stop()
        try {
            tts?.shutdown()
        } catch (_: Exception) {
            // Ignored
        }
        tts = null
        isInitialized = false
    }
}
