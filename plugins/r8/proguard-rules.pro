# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated & worklets
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Keep source file names and line numbers for readable Play Console stack traces
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions

# App entry points
-keep class com.picsorter.app.MainActivity { *; }
-keep class com.picsorter.app.MainApplication { *; }

# Custom Expo local native module (PicSorter/modules/pic-sorter-trash)
-keep class expo.modules.picsortertrash.** { *; }

# React Native core, Hermes, JNI, New Architecture (Fabric / TurboModules)
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.hermes.instrumentation.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.bridge.** { *; }
-keep class com.facebook.react.uimanager.** { *; }
-keep class com.facebook.react.fabric.** { *; }
-keep class com.facebook.react.PackageList { *; }
-keep @com.facebook.proguard.annotations.DoNotStrip class * { *; }
-keepclassmembers class * {
  @com.facebook.proguard.annotations.DoNotStrip *;
  @com.facebook.react.bridge.ReactMethod *;
  @com.facebook.react.uimanager.annotations.ReactProp *;
  @com.facebook.react.uimanager.annotations.ReactPropGroup *;
}

# Expo modules & autolinking & Expo SQLite (JNI native bindings)
-keep class expo.modules.** { *; }
-keep class expo.modules.ExpoModulesPackageList { *; }
-keep class expo.modules.sqlite.** { *; }
-keep class expo.modules.medialibrary.** { *; }
-keep class expo.modules.image.** { *; }
-keep class expo.modules.video.** { *; }
-keep class expo.modules.navigationbar.** { *; }
-keep class expo.modules.systemui.** { *; }
-keep class expo.modules.application.** { *; }
-keep class expo.modules.constants.** { *; }
-keep class expo.modules.intentlauncher.** { *; }
-keep class expo.modules.linking.** { *; }
-keep class expo.modules.localization.** { *; }
-keep class * extends expo.modules.kotlin.modules.Module { *; }

# React Native community native UI/gesture libraries
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.swmansion.rnscreens.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
-keep class com.horcrux.svg.** { *; }

# AdMob & react-native-google-mobile-ads
-keep class io.invertase.googlemobileads.** { *; }
-keep class com.facebook.fbreact.specs.NativeGoogleMobileAds** { *; }
-keep class com.facebook.react.viewmanagers.RNGoogleMobileAds** { *; }
-keep public class com.google.android.gms.ads.** {
  public *;
}
-keep public class com.google.ads.** {
  public *;
}
-keep class com.google.android.gms.ads.nativead.** { *; }
-keep class com.google.android.gms.ads.mediation.** { *; }
-keep class com.google.android.gms.common.annotation.KeepName
-keepnames @com.google.android.gms.common.annotation.KeepName class *
-keepclassmembernames class * {
  @com.google.android.gms.common.annotation.KeepName *;
}

# AndroidX Room / WorkManager / Startup (R8 fullMode reflection keep rules for AdMob & WorkManager)
-keep class * extends androidx.room.RoomDatabase { <init>(); *; }
-keep class androidx.room.** { *; }
-keep class androidx.work.** { *; }
-keep class * implements androidx.startup.Initializer { <init>(); *; }
-keep @androidx.annotation.Keep class * { *; }

# Kotlin reflection / metadata
-keep class kotlin.Metadata { *; }

# Suppress harmless optional-dependency warnings from RN / OkHttp / Fresco / JSR305
-dontwarn javax.annotation.**
-dontwarn javax.inject.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn sun.misc.Unsafe
-dontwarn com.facebook.infer.annotation.**
