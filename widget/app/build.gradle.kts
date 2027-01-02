plugins { id("com.android.application") }
android {
  namespace = "kr.jigeumini.widget"
  compileSdk = 37
  defaultConfig { applicationId = "kr.jigeumini.widget"; minSdk = 31; targetSdk = 37; versionCode = (findProperty("vc") as String? ?: "11").toInt(); versionName = "1.5.0"; buildConfigField("String", "MIRROR", "\"\"") }
  /* 주간 브리핑의 글과 그림 — 아이폰과 같은 파일을 쓴다 */
  sourceSets { getByName("main") { assets.srcDir("../brief") } }
  buildFeatures { buildConfig = true }
  androidResources { localeFilters += listOf("ko") }
  packaging { resources.excludes += setOf("**/*.kotlin_builtins", "META-INF/**", "kotlin/**", "DebugProbesKt.bin") }
  dependenciesInfo { includeInApk = false; includeInBundle = false }
  buildTypes {
    /* 배포용 — 서명하지 않은 채로 나온다. 서명 열쇠는 저장소에 두지 않는다. */
    release { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt")) }
    /* 시험용 — 사이트 대신 시험 서버의 같은 파일을 읽어 자료 변경·수신 실패를 만들어 본다. 배포하지 않는다. */
    create("check") { initWith(getByName("release")); isDebuggable = true; isMinifyEnabled = false; isShrinkResources = false; signingConfig = signingConfigs.getByName("debug"); applicationIdSuffix = ".check"; buildConfigField("String", "MIRROR", "\"http://10.0.2.2:8080/\"") }
  }
}
