package com.example

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory

/**
 * Khởi tạo Firebase và Firebase App Check an toàn ngay khi ứng dụng khởi chạy.
 * Sử dụng runCatching để không ảnh hưởng tới môi trường test cục bộ hoặc máy chưa nạp google-services.json.
 */
class NgoTocApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        runCatching {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this)
            }
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                val providerFactory = if (BuildConfig.DEBUG) {
                    DebugAppCheckProviderFactory.getInstance()
                } else {
                    PlayIntegrityAppCheckProviderFactory.getInstance()
                }
                Firebase.appCheck.installAppCheckProviderFactory(providerFactory)
            }
        }
    }
}
