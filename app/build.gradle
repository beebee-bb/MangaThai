plugins {
    id 'com.android.application'
}

android {
    namespace 'com.mangathai.reader'
    compileSdk 35

    defaultConfig {
        applicationId 'com.mangathai.reader'
        minSdk 24
        targetSdk 34
        versionCode 1
        versionName '1.0'
    }

    buildTypes {
        release {
            minifyEnabled false
            // ใช้คีย์ debug เซ็นไว้ก่อน จะได้ติดตั้งในเครื่องตัวเองได้เลย
            signingConfig signingConfigs.debug
        }
    }

    lint {
        abortOnError false
        checkReleaseBuilds false
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    // ตัวอ่านตัวอักษรในภาพ (ทำงานในเครื่อง ไม่ต้องใช้เน็ต)
    implementation 'com.google.mlkit:text-recognition:16.0.1'
    implementation 'com.google.mlkit:text-recognition-japanese:16.0.1'
    implementation 'com.google.mlkit:text-recognition-korean:16.0.1'
    implementation 'com.google.mlkit:text-recognition-chinese:16.0.1'
}
