name: Build APK

on:
  push:
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - uses: android-actions/setup-android@v3

      - name: Build
        run: |
          chmod +x gradlew
          ./gradlew :app:assembleRelease --no-daemon
          cp app/build/outputs/apk/release/*.apk MangaThai.apk

      - uses: actions/upload-artifact@v4
        with:
          name: MangaThai-apk
          path: MangaThai.apk

      - name: Publish to Releases
        uses: softprops/action-gh-release@v2
        with:
          tag_name: build-${{ github.run_number }}
          name: MangaThai build ${{ github.run_number }}
          body: "ดาวน์โหลด MangaThai.apk ในมือถือ แล้วแตะเพื่อติดตั้ง"
          files: MangaThai.apk
          make_latest: true
