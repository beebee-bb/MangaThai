plugins {
    id 'com.android.application'
}

// เลขรุ่นมาจากลำดับการสร้างบน GitHub (build-1, build-2, ...) ใช้เช็กว่ามีเวอร์ชันใหม่ไหม
def runNo = (System.getenv('GITHUB_RUN_NUMBER') ?: '0') as Integer
def repo = System.getenv('GITHUB_REPOSITORY') ?: ''

android {
    namespace 'com.mangathai.reader'
    compileSdk 35

    defaultConfig {
        applicationId 'com.mangathai.reader'
        minSdk 24
        targetSdk 34
        versionCode(1000 + runNo)
        versionName "2.${runNo}"
        buildConfigField 'String', 'REPO', "\"${repo}\""
        buildConfigField 'int', 'BUILD_NO', "${runNo}"
    }

    buildFeatures {
        buildConfig true
    }

    // ใช้กุญแจเซ็นแอปตัวเดิมทุกครั้ง จะได้ติดตั้งเวอร์ชันใหม่ทับของเดิมได้ (ไม่ต้องลบแอป คีย์ AI และเว็บที่บันทึกไว้ไม่หาย)
    // repository ต้องเป็น Public เพื่อให้ลิงก์ดาวน์โหลดและการเช็กอัปเดตทำงาน (ในโค้ดไม่มีคีย์ AI ของคุณ คีย์อยู่ในมือถือเท่านั้น)
    signingConfigs {
        release {
            storeFile file('mangathai-release.jks')
            storePassword 'mangathai123'
            keyAlias 'mangathai'
            keyPassword 'mangathai123'
        }
    }

    buildTypes {
        release {
            minifyEnabled false
            signingConfig signingConfigs.release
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
