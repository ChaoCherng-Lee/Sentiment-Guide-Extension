plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.sentimentguide"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.sentimentguide"
        // Android 10: the DayNight theme, and over 90% of phones in use
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.2.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

// Plan 15.4: the app may use only these libraries, and none may give it
// internet access. ML Kit's Prompt API is the way to Gemini Nano; it asks
// for INTERNET, which the manifest removes (the check at the end of this file).
dependencies {
    implementation("com.google.mlkit:genai-prompt:1.0.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.7.3")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}

/**
 * Fails the build if the final manifest of any build lets the app reach the
 * internet, whatever a library adds. Runs with every build, so a debug APK
 * can't be made with it either.
 */
val noNetwork = listOf("android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE")
tasks.matching { it.name.matches(Regex("process\\w+MainManifest")) }.configureEach {
    doLast {
        outputs.files.asFileTree.matching { include("**/AndroidManifest.xml") }.forEach { manifest ->
            val xml = manifest.readText()
            val found = noNetwork.filter { Regex("<uses-permission[^>]*\"$it\"").containsMatchIn(xml) }
            if (found.isNotEmpty()) throw GradleException("${manifest.path} asks for $found: the app must have no internet access (Plan 15.4)")
        }
    }
}
