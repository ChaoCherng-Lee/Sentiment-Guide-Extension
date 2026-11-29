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
        versionName = "0.1.0"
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

// No libraries at all: nothing that could add network access or tracking.
dependencies {
    testImplementation("junit:junit:4.13.2")
}
