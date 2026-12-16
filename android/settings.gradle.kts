// Google's mirror of Maven Central comes before Maven Central: CI runners
// share addresses, and Maven Central turns them away when too many download
// at once (HTTP 429). Written out twice: pluginManagement can't see the rest
// of this file.
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "SentimentGuide"
include(":app")
