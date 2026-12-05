package com.example.platform

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

private const val TAG = "VoiceRecorderManager"

data class RecordedAudioResult(
    val file: File,
    val durationMillis: Long
)

interface VoiceRecorder {
    val isRecording: StateFlow<Boolean>
    val amplitude: StateFlow<Float>
    val elapsedMillis: StateFlow<Long>

    fun startRecording(scope: CoroutineScope): Boolean
    fun stopRecording(): RecordedAudioResult?
    fun cancelRecording()
}

/**
 * Ghi âm trực tiếp định dạng .m4a (MPEG_4 + AAC) bằng Android MediaRecorder,
 * đồng thời phát biên độ âm thanh thời gian thực (0f..1f) để vẽ hiệu ứng sóng âm Push-to-Talk.
 */
class VoiceRecorderManager(private val context: Context) : VoiceRecorder {

    private var mediaRecorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var startTimestamp: Long = 0L
    private var amplitudeJob: Job? = null

    private val _isRecording = MutableStateFlow(false)
    override val isRecording: StateFlow<Boolean> = _isRecording.asStateFlow()

    private val _amplitude = MutableStateFlow(0f)
    override val amplitude: StateFlow<Float> = _amplitude.asStateFlow()

    private val _elapsedMillis = MutableStateFlow(0L)
    override val elapsedMillis: StateFlow<Long> = _elapsedMillis.asStateFlow()

    override fun startRecording(scope: CoroutineScope): Boolean {
        if (_isRecording.value) return true
        return try {
            val voiceDir = File(context.cacheDir, "voice_queries").apply { mkdirs() }
            val file = File(voiceDir, "ngotoc_voice_${System.currentTimeMillis()}.m4a")
            outputFile = file

            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(44100)
                setAudioEncodingBitRate(128000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }

            mediaRecorder = recorder
            startTimestamp = System.currentTimeMillis()
            _isRecording.value = true
            _elapsedMillis.value = 0L

            amplitudeJob?.cancel()
            amplitudeJob = scope.launch(Dispatchers.Default) {
                while (isActive && _isRecording.value) {
                    val rawAmp = try {
                        mediaRecorder?.maxAmplitude ?: 0
                    } catch (_: Exception) {
                        0
                    }
                    // Chuẩn hóa về [0.12f, 1.0f] để sóng âm luôn mượt ngay cả trong phòng yên tĩnh
                    val normalized = (rawAmp / 22000f).coerceIn(0.12f, 1f)
                    _amplitude.value = normalized
                    _elapsedMillis.value = System.currentTimeMillis() - startTimestamp
                    delay(65L)
                }
            }
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start MediaRecorder", e)
            cleanupRecorder()
            false
        }
    }

    override fun stopRecording(): RecordedAudioResult? {
        if (!_isRecording.value) return null
        val duration = (System.currentTimeMillis() - startTimestamp).coerceAtLeast(100L)
        val file = outputFile
        return try {
            mediaRecorder?.stop()
            cleanupRecorder()
            if (file != null && file.exists() && file.length() > 0L) {
                RecordedAudioResult(file = file, durationMillis = duration)
            } else {
                null
            }
        } catch (e: Exception) {
            Log.w(TAG, "MediaRecorder stop failed (likely very short tap)", e)
            cleanupRecorder()
            file?.delete()
            null
        }
    }

    override fun cancelRecording() {
        val file = outputFile
        try {
            mediaRecorder?.stop()
        } catch (_: Exception) {
            // Ignored on cancel
        }
        cleanupRecorder()
        file?.delete()
    }

    private fun cleanupRecorder() {
        amplitudeJob?.cancel()
        amplitudeJob = null
        try {
            mediaRecorder?.reset()
            mediaRecorder?.release()
        } catch (_: Exception) {
            // Ignored
        }
        mediaRecorder = null
        _isRecording.value = false
        _amplitude.value = 0f
        _elapsedMillis.value = 0L
    }
}
